/**
 * Body-part detector for the photo editor (BP1, 2026-12-21): NudeNet 320n, a small YOLOv8 detector (MIT) that boxes
 * each breast, the face, the belly, the butt, the armpits, the feet and the crotch, covered or not.
 *
 * Bartolic, 12-21: "did we improve the breasts detection? even when shes like on the side" → the pose-only guess put the
 * two breast circles between the shoulders as if she faced the camera, so on a 3/4 turn they sat toward her back. On 12
 * of Elena's pictures this model boxed each breast on target, turned or not (edit-tool-ed1/nudenet-vs-today-12-pictures.jpg).
 *
 * Model on our own storage (`${storageBase()}/vendor/edit-v2/nudenet-320n.onnx`, 12,150,158 B, sha256 c15d8273…, the
 * same file as the `nudenet` 3.4.2 package's 320n.onnx), run once per picture by the editor's onnxruntime-web (WASM),
 * in parallel with MediaPipe. Any failure → null, and the editor keeps its pose-only zones.
 *
 * Tensor contract: images float32 [1, 3, 320, 320] (RGB 0..1, the picture top-left on black, long side 320);
 * output0 float32 [1, 22, N]: per anchor cx, cy, w, h (input pixels) then 18 class scores.
 */

import { storageBase } from "@/lib/brand";
import { getOrt, type OrtSession } from "./aiInpaint";

const MODEL_PATH = "vendor/edit-v2/nudenet-320n.onnx";
const SIZE = 320;

/** NudeNet 3.4's classes, in its output order */
const LABELS = [
  "FEMALE_GENITALIA_COVERED",
  "FACE_FEMALE",
  "BUTTOCKS_EXPOSED",
  "FEMALE_BREAST_EXPOSED",
  "FEMALE_GENITALIA_EXPOSED",
  "MALE_BREAST_EXPOSED",
  "ANUS_EXPOSED",
  "FEET_EXPOSED",
  "BELLY_COVERED",
  "FEET_COVERED",
  "ARMPITS_COVERED",
  "ARMPITS_EXPOSED",
  "FACE_MALE",
  "BELLY_EXPOSED",
  "MALE_GENITALIA_EXPOSED",
  "ANUS_COVERED",
  "FEMALE_BREAST_COVERED",
  "BUTTOCKS_COVERED",
] as const;

/** The editor's names: covered and exposed are one part (a breast is a breast in a bikini or a sweater). */
export type BodyPartKind = "breast" | "face" | "belly" | "butt" | "armpit" | "feet" | "crotch";
const KIND: Readonly<Record<(typeof LABELS)[number], BodyPartKind | null>> = {
  FEMALE_GENITALIA_COVERED: "crotch",
  FEMALE_GENITALIA_EXPOSED: "crotch",
  MALE_GENITALIA_EXPOSED: "crotch",
  FACE_FEMALE: "face",
  FACE_MALE: "face",
  BUTTOCKS_EXPOSED: "butt",
  BUTTOCKS_COVERED: "butt",
  FEMALE_BREAST_EXPOSED: "breast",
  FEMALE_BREAST_COVERED: "breast",
  MALE_BREAST_EXPOSED: null,
  ANUS_EXPOSED: null,
  ANUS_COVERED: null,
  FEET_EXPOSED: "feet",
  FEET_COVERED: "feet",
  BELLY_COVERED: "belly",
  BELLY_EXPOSED: "belly",
  ARMPITS_COVERED: "armpit",
  ARMPITS_EXPOSED: "armpit",
};

/** One detected part; the box in 0..1 of the picture's width / height. */
export type PartBox = { kind: BodyPartKind; score: number; x0: number; y0: number; x1: number; y1: number };

const MIN_SCORE = 0.25;
const NMS_IOU = 0.45;

let sessionPromise: Promise<OrtSession> | null = null;

function getSession(): Promise<OrtSession> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const [ort, bytes] = await Promise.all([
        getOrt(),
        fetch(`${storageBase()}/${MODEL_PATH}`, { mode: "cors", credentials: "omit" }).then(async (r) => {
          if (!r.ok) throw new Error(`Could not fetch the body-part detector (HTTP ${r.status}).`);
          return new Uint8Array(await r.arrayBuffer());
        }),
      ]);
      // WASM: the model is small (≈ 10 ms of work), so a WebGPU session's set-up would cost more than it saves
      return ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
    })().catch((e) => {
      sessionPromise = null;
      throw e;
    });
  }
  return sessionPromise;
}

const iou = (a: PartBox, b: PartBox): number => {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const i = w * h;
  return i / ((a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - i);
};

/** Boxes the body parts on a picture (any size; the detector sees it at 320 px on its long side). null = no detector. */
export async function detectBodyParts(img: HTMLCanvasElement | HTMLImageElement): Promise<PartBox[] | null> {
  try {
    const session = await getSession();
    const ort = await getOrt();
    const W = "naturalWidth" in img ? img.naturalWidth : img.width;
    const H = "naturalHeight" in img ? img.naturalHeight : img.height;
    if (!W || !H) return null;
    const s = SIZE / Math.max(W, H);
    const cw = Math.max(1, Math.round(W * s));
    const ch = Math.max(1, Math.round(H * s));
    const c = document.createElement("canvas");
    c.width = SIZE;
    c.height = SIZE;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(img, 0, 0, cw, ch);
    const rgba = ctx.getImageData(0, 0, SIZE, SIZE).data;
    const plane = SIZE * SIZE;
    const input = new Float32Array(3 * plane);
    for (let i = 0; i < plane; i++) {
      input[i] = rgba[i * 4] / 255;
      input[plane + i] = rgba[i * 4 + 1] / 255;
      input[2 * plane + i] = rgba[i * 4 + 2] / 255;
    }
    const feeds = { [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, SIZE, SIZE]) };
    const out = (await session.run(feeds))[session.outputNames[0]];
    const data = out.data as Float32Array;
    const [, rows, n] = out.dims;
    const found: PartBox[] = [];
    for (let i = 0; i < n; i++) {
      let best = -1;
      let score = 0;
      for (let k = 4; k < rows; k++) {
        const v = data[k * n + i];
        if (v > score) {
          score = v;
          best = k - 4;
        }
      }
      if (score < MIN_SCORE || best < 0) continue;
      const kind = KIND[LABELS[best]];
      if (!kind) continue;
      const cx = data[i];
      const cy = data[n + i];
      const bw = data[2 * n + i];
      const bh = data[3 * n + i];
      found.push({
        kind,
        score,
        x0: Math.max(0, (cx - bw / 2) / cw),
        y0: Math.max(0, (cy - bh / 2) / ch),
        x1: Math.min(1, (cx + bw / 2) / cw),
        y1: Math.min(1, (cy + bh / 2) / ch),
      });
    }
    out.dispose();
    // one box per part: highest score first, a box that overlaps a kept one of the same kind is the same part
    found.sort((a, b) => b.score - a.score);
    const kept: PartBox[] = [];
    for (const b of found) {
      if (!kept.some((k) => k.kind === b.kind && iou(k, b) > NMS_IOU)) kept.push(b);
    }
    return kept;
  } catch (e) {
    console.warn("[retouch] body-part detector unavailable, keeping the pose zones:", e);
    return null;
  }
}
