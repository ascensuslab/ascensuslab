// The local editor's engine, for a script: THE app's picture editor (Edit v2 — components/lightbox/retouch/v2: the
// MediaPipe subject + pose read, the two-layer clean plate, the MI-GAN background, the displacement field and the
// WebGL2 compositor) driven by a recipe instead of by the panel. It is the hook's own pipeline
// (usePhotoRetouch.tsx: load → analyze → buildTwoLayers → [buildAiCleanPlate] → buildDisplacementField → exportFullRes)
// without React. cli/edit.mjs loads this bundle into a headless Chrome; nothing here is uploaded anywhere.

import { analyzePhotoSubject } from "@/components/lightbox/retouch/v2/detectSubject";
import { buildTwoLayers, type TwoLayerTextures } from "@/components/lightbox/retouch/v2/cleanPlate";
import { buildAiCleanPlate } from "@/components/lightbox/retouch/v2/aiInpaint";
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
  /** "auto" (the app's rule: the AI background when something moves with Lock background on) | "on" | "off" (fast fill) */
  aiBackground?: "auto" | "on" | "off";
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
  aiBackground: { used: boolean; backend?: string; ms?: number; error?: string };
  ms: { load: number; analyze: number; render: number };
  warnings: string[];
};

type Loaded = {
  img: HTMLImageElement;
  analysis: BodyAnalysis;
  layers: TwoLayerTextures;
  comp: V2GLCompositor;
  canvas: HTMLCanvasElement;
  ai: { canvas: HTMLCanvasElement; backend: string; ms: number } | { error: string } | null;
  aiShown: boolean;
  msLoad: number;
  msAnalyze: number;
};

const loaded = new Map<string, Promise<Loaded>>();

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
      const canvas = document.createElement("canvas");
      const comp = new V2GLCompositor(canvas);
      comp.uploadOriginal(img);
      const t1 = performance.now();
      const det = await analyzePhotoSubject(img);
      const layers = buildTwoLayers(img, det.alpha, det.skin, det.maskW, det.maskH);
      comp.uploadLayers(layers);
      const t2 = performance.now();
      return {
        img,
        analysis: det,
        layers,
        comp,
        canvas,
        ai: null,
        aiShown: false,
        msLoad: Math.round(t1 - t0),
        msAnalyze: Math.round(t2 - t1),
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
  const analysis: BodyAnalysis = { ...L.analysis, ...zones };
  if (!analysis.hasPose && Object.values(recipe.body).some((v) => v !== 0)) {
    warnings.push("no body was found in this picture, so the body sliders have nothing to move (the mesh, pins and strokes still work)");
  }

  // the background plate: the app builds the AI one lazily, once something moves with Lock background on
  const wantAi = job.aiBackground === "on" || (job.aiBackground !== "off" && recipe.lockBackground && warps(recipe));
  const out: JobResult["aiBackground"] = { used: false };
  if (wantAi) {
    if (!L.ai) {
      try {
        const r = await buildAiCleanPlate(L.img, L.analysis.alpha, L.analysis.maskW, L.analysis.maskH);
        L.ai = r;
      } catch (e) {
        L.ai = { error: e instanceof Error ? e.message : String(e) };
      }
    }
    if ("canvas" in L.ai) {
      if (!L.aiShown) {
        L.comp.uploadBgClean(L.ai.canvas);
        L.aiShown = true;
      }
      Object.assign(out, { used: true, backend: L.ai.backend, ms: L.ai.ms });
    } else {
      out.error = L.ai.error;
      warnings.push(`the AI background was not available (${L.ai.error}); the fast fill was used`);
      if (L.aiShown) {
        L.comp.uploadBgClean(L.layers.bgCleanCanvas);
        L.aiShown = false;
      }
    }
  } else if (L.aiShown) {
    L.comp.uploadBgClean(L.layers.bgCleanCanvas);
    L.aiShown = false;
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
  L.comp.uploadField(buildDisplacementField(recipe, analysis, W, H, 180));
  const mime = job.format === "jpeg" ? "image/jpeg" : "image/png";
  const exp = await L.comp.exportFullRes(params, mime);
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
    g.drawImage(after, pw.w + 12, 0, pw.w, pw.h);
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
    aiBackground: out,
    ms: { load: L.msLoad, analyze: L.msAnalyze, render: msRender },
    warnings,
  };
}

declare global {
  interface Window {
    AscEdit?: { run: typeof run; ready: true };
  }
}
window.AscEdit = { run, ready: true };
