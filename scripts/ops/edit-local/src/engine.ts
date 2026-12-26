// The local editor's engine, for a script: THE app's picture editor (Edit v2 — components/lightbox/retouch/v2: the
// MediaPipe subject + pose read, her body-part map, the two-layer clean plate, the AI background, the displacement field
// and the WebGL2 compositor) driven by a recipe instead of by the panel. It is the hook's own pipeline
// (usePhotoRetouch.tsx: load → analyze → buildTwoLayers → segmentBodyParts → [buildAiCleanPlate → sharpen] →
// buildDisplacementField → exportFullRes) without React. cli/edit.mjs loads this bundle into a headless Chrome; nothing here is uploaded anywhere.

import { analyzePhotoSubject } from "@/components/lightbox/retouch/v2/detectSubject";
import { buildTwoLayers, type TwoLayerTextures } from "@/components/lightbox/retouch/v2/cleanPlate";
import { buildAiCleanPlate, type AiPlate } from "@/components/lightbox/retouch/v2/aiInpaint";
import { mapOnMatte, segmentBodyParts, type PartMap } from "@/components/lightbox/retouch/v2/partMap";
import { zonesFromPartMap, type PartFit } from "@/components/lightbox/retouch/v2/partZones";
import { heightMap } from "@/components/lightbox/retouch/v2/heightMap";
import { V2GLCompositor } from "@/components/lightbox/retouch/v2/glCompositor";
import { buildDisplacementField } from "@/components/lightbox/retouch/v2/warpEngine";
import type { BodyAnalysis } from "@/components/lightbox/retouch/v2/types";
import { parseRecipe, warps } from "./recipe";
import { guidesOnto, zonesOf } from "./guides";

export type Job = {
  /** where the page GETs the picture */
  inUrl: string;
  /** where it PUTs the result (omit = no result file, only the read) */
  outUrl?: string;
  /** the settings (see recipe.ts); omit = untouched */
  settings?: unknown;
  /** png (default, lossless) or jpeg (q 0.96 — the app's own) */
  format?: "png" | "jpeg";
  /** "auto" (the app's rule: the AI background when something moves with Lock background on, sharpened where it shows) |
   *  "on" | "quick" (the AI background without the sharpening: for trying amounts out) | "off" (the plain fill) */
  aiBackground?: "auto" | "on" | "quick" | "off";
  /** a before | after picture to LOOK at (long side ≤ previewMax), PUT here */
  previewUrl?: string;
  previewMax?: number;
  /** the picture with a 10 % grid, the detected zones and the mesh drawn on it, PUT here */
  guidesUrl?: string;
  guidesMax?: number;
};

export type JobResult = {
  width: number;
  height: number;
  /** the exported size (smaller than the picture only when the GPU's texture limit forced it) */
  exportWidth: number | null;
  exportHeight: number | null;
  scaled: boolean;
  hasPose: boolean;
  view: BodyAnalysis["view"];
  zones: ReturnType<typeof zonesOf>;
  /** her body-part map was read: head, breasts, waist, hips, thighs and arms are fitted to her outline */
  partMap: boolean;
  aiBackground: { used: boolean; backend?: string; ms?: number; sharpened?: number; error?: string };
  ms: { load: number; analyze: number; parts: number; sharpen: number; render: number };
  warnings: string[];
};

type Loaded = {
  img: HTMLImageElement;
  analysis: BodyAnalysis;
  layers: TwoLayerTextures;
  parts: PartMap | null;
  partFit: PartFit | null;
  ai: AiPlate | { error: string } | null;
  msLoad: number;
  msAnalyze: number;
  msParts: number;
};

const loaded = new Map<string, Promise<Loaded>>();

/** One renderer for every picture of a batch (a browser keeps about 16 WebGL contexts and silently drops the oldest):
 *  `shown` = the picture in it, `plate` = the background it stands on. */
let comp: V2GLCompositor | null = null;
let shown: Loaded | null = null;
let plateShown: HTMLCanvasElement | null = null;

function stage(L: Loaded): V2GLCompositor {
  comp ??= new V2GLCompositor(document.createElement("canvas"));
  if (shown !== L) {
    comp.uploadOriginal(L.img);
    comp.uploadLayers(L.layers);
    shown = L;
    plateShown = L.layers.bgCleanCanvas;
  }
  return comp;
}

async function putBlob(url: string, blob: Blob): Promise<void> {
  const res = await fetch(url, { method: "PUT", body: blob });
  if (!res.ok) throw new Error(`could not write ${url} (HTTP ${res.status})`);
}

async function load(inUrl: string): Promise<Loaded> {
  let p = loaded.get(inUrl);
  if (!p) {
    p = (async () => {
      const t0 = performance.now();
      const res = await fetch(inUrl);
      if (!res.ok) throw new Error(`could not read the picture (HTTP ${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.decoding = "async";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("the picture could not be decoded (a JPEG, PNG, WebP or HEIC-free file is needed)"));
        img.src = url;
      });
      URL.revokeObjectURL(url);
      const t1 = performance.now();
      const det = await analyzePhotoSubject(img);
      const layers = buildTwoLayers(img, det.alpha, det.skin, det.maskW, det.maskH);
      const t2 = performance.now();
      // her part map fits the zones to her outline and shapes the hole behind her
      const parts = det.hasPose ? await segmentBodyParts(img, (m) => mapOnMatte(m, det.alpha, det.maskW, det.maskH) > 0.4) : null;
      const t3 = performance.now();
      return {
        img,
        analysis: det,
        layers,
        parts,
        partFit: parts ? zonesFromPartMap(det, parts) : null,
        ai: null,
        msLoad: Math.round(t1 - t0),
        msAnalyze: Math.round(t2 - t1),
        msParts: Math.round(t3 - t2),
      };
    })();
    loaded.set(inUrl, p);
    p.catch(() => loaded.delete(inUrl));
  }
  return p;
}

async function canvasBlob(c: HTMLCanvasElement | OffscreenCanvas, type: string, q?: number): Promise<Blob> {
  if (c instanceof HTMLCanvasElement) {
    return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("could not write the picture"))), type, q));
  }
  return c.convertToBlob({ type, quality: q });
}

function fitSize(w: number, h: number, max: number): { w: number; h: number } {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

/** one picture, one settings object → the files asked for + what was read */
export async function run(job: Job): Promise<JobResult> {
  const { recipe, zones } = parseRecipe(job.settings);
  const L = await load(job.inUrl);
  const W = L.img.naturalWidth;
  const H = L.img.naturalHeight;
  const warnings: string[] = [];
  const analysis: BodyAnalysis = { ...L.analysis, ...L.partFit, ...zones };
  if (L.analysis.hasPose && !L.parts) warnings.push("the body-part detection was not available, so the zones come from the pose alone");
  if (!analysis.hasPose && Object.values(recipe.body).some((v) => v !== 0)) {
    warnings.push("no body was found in this picture, so the body sliders have nothing to move (the mesh, pins and strokes still work)");
  }

  // the background plate: the app builds the AI one lazily, once something moves with Lock background on
  const wantAi = job.aiBackground === "on" || job.aiBackground === "quick" || (job.aiBackground !== "off" && recipe.lockBackground && warps(recipe));
  const out: JobResult["aiBackground"] = { used: false };
  const field = buildDisplacementField(recipe, analysis, W, H, 180);
  let msSharpen = 0;
  const gl = stage(L);
  if (wantAi) {
    if (!L.ai) {
      try {
        L.ai = await buildAiCleanPlate(L.img, L.analysis.alpha, L.analysis.maskW, L.analysis.maskH, undefined, L.parts);
      } catch (e) {
        L.ai = { error: e instanceof Error ? e.message : String(e) };
      }
    }
    if ("canvas" in L.ai) {
      const plate = L.ai;
      Object.assign(out, { used: true, backend: plate.backend, ms: plate.ms });
      // the sharp fill, square by square, where her new shape uncovers the background (the app does this before it saves)
      if (plate.sharpen && recipe.lockBackground && job.aiBackground !== "quick") {
        const t = performance.now();
        let n = 0;
        try {
          for (let next = plate.sharpen.wanted(field); next.length; next = plate.sharpen.wanted(field)) {
            await plate.sharpen.fill(next[0]);
            n++;
            plate.whole = true;
            plateShown = null;
          }
        } catch (e) {
          warnings.push(`the sharp background was not available (${e instanceof Error ? e.message : String(e)}); the quick one was used`);
        }
        out.sharpened = n;
        msSharpen = Math.round(performance.now() - t);
      }
      if (plateShown !== plate.canvas) gl.uploadBgClean(plate.canvas, plate.whole);
      plateShown = plate.canvas;
    } else {
      out.error = L.ai.error;
      warnings.push(`the AI background was not available (${L.ai.error}); the fast fill was used`);
    }
  }
  if (!out.used && plateShown !== L.layers.bgCleanCanvas) {
    gl.uploadBgClean(L.layers.bgCleanCanvas);
    plateShown = L.layers.bgCleanCanvas;
  }

  const t0 = performance.now();
  const params = {
    bgLock: recipe.lockBackground ? recipe.bgLockStrength / 100 : 0,
    compare: false,
    inspect: 0 as const,
    fast: false,
    skin: recipe.skin,
    heals: recipe.heals,
  };
  gl.uploadField(field);
  // Height changes the picture's own height
  const tall = heightMap(recipe, analysis, H);
  gl.uploadRows(tall);
  const mime = job.format === "jpeg" ? "image/jpeg" : "image/png";
  const exp = await gl.exportFullRes(params, mime, tall?.size);
  if (exp.scaled) warnings.push(`the picture was exported at ${exp.width} × ${exp.height}, not ${W} × ${H}: that is this computer's graphics-card limit`);
  if (job.outUrl) await putBlob(job.outUrl, exp.blob);

  if (job.previewUrl) {
    // before | after, one picture, small enough to look at
    const pw = fitSize(W, H, Math.round((job.previewMax ?? 2400) / 2));
    const c = document.createElement("canvas");
    c.width = pw.w * 2 + 12;
    c.height = pw.h;
    const g = c.getContext("2d")!;
    g.fillStyle = "#111";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(L.img, 0, 0, pw.w, pw.h);
    const after = await createImageBitmap(exp.blob);
    g.drawImage(after, pw.w + 12, 0, pw.w, Math.round(pw.h * (exp.height / H)));
    after.close();
    await putBlob(job.previewUrl, await canvasBlob(c, "image/jpeg", 0.92));
  }
  const msRender = Math.round(performance.now() - t0);

  if (job.guidesUrl) {
    const gw = fitSize(W, H, job.guidesMax ?? 1600);
    const c = document.createElement("canvas");
    c.width = gw.w;
    c.height = gw.h;
    const g = c.getContext("2d")!;
    g.drawImage(L.img, 0, 0, gw.w, gw.h);
    guidesOnto(g, gw.w, gw.h, analysis, recipe);
    await putBlob(job.guidesUrl, await canvasBlob(c, "image/jpeg", 0.9));
  }

  return {
    width: W,
    height: H,
    exportWidth: exp.width,
    exportHeight: exp.height,
    scaled: exp.scaled,
    hasPose: analysis.hasPose,
    view: analysis.view,
    zones: zonesOf(analysis),
    partMap: Boolean(L.parts),
    aiBackground: out,
    ms: { load: L.msLoad, analyze: L.msAnalyze, parts: L.msParts, sharpen: msSharpen, render: msRender },
    warnings,
  };
}

declare global {
  interface Window {
    AscEdit?: { run: typeof run; ready: true };
  }
}
window.AscEdit = { run, ready: true };
