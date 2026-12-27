import type { BodyAnalysis, Pt } from "./types";
import { inModuleWorker } from "@/lib/videoEditor/v2/fx/ml/mediapipe";
import { detectBodyParts, warmBodyParts, type PartBox } from "./bodyParts";
import { newCanvas } from "./canvas";

const MP_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.1.0";
const POSE_MODEL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";
const SEG_MODEL =
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite";

type MpPoseRes = {
  landmarks?: Array<Array<{ x: number; y: number; z?: number; visibility?: number }>>;
  segmentationMasks?: Array<{ width: number; height: number; getAsFloat32Array: () => Float32Array; close?: () => void }>;
};

type MpSegRes = {
  confidenceMasks?: Array<{ width: number; height: number; getAsFloat32Array: () => Float32Array; close?: () => void }>;
  categoryMask?: { width: number; height: number; getAsUint8Array: () => Uint8Array; close?: () => void };
  close?: () => void;
};

type MpBundle = {
  pose: { detect: (img: HTMLCanvasElement) => MpPoseRes; close?: () => void };
  seg: { segment: (img: HTMLCanvasElement) => MpSegRes; close?: () => void } | null;
};

type MpModule = {
  FilesetResolver: { forVisionTasks: (basePath: string, useModule?: boolean) => Promise<unknown> };
  PoseLandmarker: { createFromOptions: (fileset: unknown, opts: Record<string, unknown>) => Promise<MpBundle["pose"]> };
  ImageSegmenter: { createFromOptions: (fileset: unknown, opts: Record<string, unknown>) => Promise<NonNullable<MpBundle["seg"]>> };
};

let mpPromise: Promise<MpBundle> | null = null;

async function loadMediaPipe(): Promise<MpBundle> {
  if (!mpPromise) {
    mpPromise = (async () => {
      let mod: MpModule;
      try {
        mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${MP_CDN}/vision_bundle.mjs`)) as MpModule;
      } catch {
        mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${MP_CDN}/+esm`)) as MpModule;
      }
      const fileset = await mod.FilesetResolver.forVisionTasks(`${MP_CDN}/wasm`, inModuleWorker());
      const createPose = async (delegate: "GPU" | "CPU") =>
        mod.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: POSE_MODEL, delegate },
          runningMode: "IMAGE",
          numPoses: 1,
          outputSegmentationMasks: true,
        });
      const createSeg = async (delegate: "GPU" | "CPU") =>
        mod.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: SEG_MODEL, delegate },
          runningMode: "IMAGE",
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });

      const pose = await createPose("GPU").catch(() => createPose("CPU"));
      const seg = await createSeg("GPU")
        .catch(() => createSeg("CPU"))
        .catch((e) => {
          console.warn("[v2] Multiclass segmenter unavailable, falling back to pose mask:", e);
          return null;
        });
      return { pose, seg };
    })().catch((e) => {
      console.warn("[v2] MediaPipe load error:", e);
      mpPromise = null;
      throw e;
    });
  }
  return mpPromise;
}

/** Frees the finders (VB1: the video editor's worker, before the background models need the room). */
export async function closePhotoAnalysis(): Promise<void> {
  const open = mpPromise;
  mpPromise = null;
  const mp = await open?.catch(() => null);
  mp?.pose.close?.();
  mp?.seg?.close?.();
}

/** Gets the finders ready while the picture still loads (SP1): nothing here waits for the other. */
export function warmPhotoAnalysis(): void {
  loadMediaPipe().catch(() => {});
  warmBodyParts();
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function resampleBilinear(src: Float32Array, sw: number, sh: number, dw: number, dh: number): Float32Array<ArrayBuffer> {
  if (sw === dw && sh === dh) return new Float32Array(src);
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const sy = ((y + 0.5) * sh) / dh - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(sy)));
    const y1 = Math.min(sh - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < dw; x++) {
      const sx = ((x + 0.5) * sw) / dw - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(sx)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const fx = sx - x0;
      const v00 = src[y0 * sw + x0];
      const v10 = src[y0 * sw + x1];
      const v01 = src[y1 * sw + x0];
      const v11 = src[y1 * sw + x1];
      out[y * dw + x] = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
    }
  }
  return out;
}

/** Fast separable box blur for RGB guided filter */
export function boxFilter(src: Float32Array, w: number, h: number, r: number, tmp: Float32Array, dst: Float32Array): void {
  const inv = 1 / (2 * r + 1);
  // horizontal
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = src[row] * (r + 1);
    for (let x = 1; x <= r; x++) sum += src[row + Math.min(w - 1, x)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum * inv;
      const addX = Math.min(w - 1, x + r + 1);
      const subX = Math.max(0, x - r);
      sum += src[row + addX] - src[row + subX];
    }
  }
  // vertical
  for (let x = 0; x < w; x++) {
    let sum = tmp[x] * (r + 1);
    for (let y = 1; y <= r; y++) sum += tmp[Math.min(h - 1, y) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * inv;
      const addY = Math.min(h - 1, y + r + 1);
      const subY = Math.max(0, y - r);
      sum += tmp[addY * w + x] - tmp[subY * w + x];
    }
  }
}

/** Fast Luminance-Guided Filter (He & Sun) to snap the 256px MediaPipe mask cleanly to real image edges */
function guidedRefineMask(mask: Float32Array, rgba: Uint8ClampedArray, w: number, h: number, radius = 6, eps = 0.0025): Float32Array<ArrayBuffer> {
  const n = w * h;
  const I = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    I[i] = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255;
  }
  const tmp = new Float32Array(n);
  const meanI = new Float32Array(n);
  const meanP = new Float32Array(n);
  const corrI = new Float32Array(n);
  const corrIP = new Float32Array(n);
  const II = new Float32Array(n);
  const IP = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    II[i] = I[i] * I[i];
    IP[i] = I[i] * mask[i];
  }
  boxFilter(I, w, h, radius, tmp, meanI);
  boxFilter(mask, w, h, radius, tmp, meanP);
  boxFilter(II, w, h, radius, tmp, corrI);
  boxFilter(IP, w, h, radius, tmp, corrIP);

  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const varI = Math.max(0, corrI[i] - meanI[i] * meanI[i]);
    const covIP = corrIP[i] - meanI[i] * meanP[i];
    const ai = covIP / (varI + eps);
    a[i] = ai;
    b[i] = meanP[i] - ai * meanI[i];
  }
  const meanA = new Float32Array(n);
  const meanB = new Float32Array(n);
  boxFilter(a, w, h, radius, tmp, meanA);
  boxFilter(b, w, h, radius, tmp, meanB);

  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // Gentle S-curve to sharpen confident foreground/background while preserving soft hair transitions
    const q = clamp01(meanA[i] * I[i] + meanB[i]);
    const sharp = clamp01((q - 0.14) / 0.72);
    out[i] = sharp * sharp * (3 - 2 * sharp);
  }
  return out;
}

/** Measure horizontal extent of the person matte near a normalized y coordinate */
function measureSpanAtY(alpha: Float32Array, w: number, h: number, yn: number, cxHint: number): { left: number; right: number; cx: number; rx: number } | null {
  const yc = Math.max(0, Math.min(h - 1, Math.round(yn * (h - 1))));
  const y0 = Math.max(0, yc - 3);
  const y1 = Math.min(h - 1, yc + 3);
  const rowAvg = new Float32Array(w);
  for (let y = y0; y <= y1; y++) {
    for (let x = 0; x < w; x++) rowAvg[x] += alpha[y * w + x];
  }
  const inv = 1 / (y1 - y0 + 1);
  for (let x = 0; x < w; x++) rowAvg[x] *= inv;

  const startX = Math.max(0, Math.min(w - 1, Math.round(cxHint * (w - 1))));
  // Walk outward from cxHint to find the connected foreground span
  let seed = startX;
  if (rowAvg[seed] < 0.35) {
    let bestD = 9999;
    for (let x = 0; x < w; x++) {
      if (rowAvg[x] >= 0.45 && Math.abs(x - startX) < bestD) {
        bestD = Math.abs(x - startX);
        seed = x;
      }
    }
    if (bestD > w * 0.25) return null;
  }
  let lx = seed;
  while (lx > 0 && rowAvg[lx - 1] >= 0.3) lx--;
  let rx = seed;
  while (rx < w - 1 && rowAvg[rx + 1] >= 0.3) rx++;
  const left = lx / (w - 1);
  const right = rx / (w - 1);
  return { left, right, cx: (left + right) * 0.5, rx: Math.max(0.03, (right - left) * 0.5) };
}

/** BP1 (2026-12-21): the breast circles from the detector's breast boxes, when it found them where a chest can be (inside
 *  her outline, below the shoulders, above the hips). Each circle sits on its breast; the size is the boxes' × 1.5, the
 *  pose zones' own size on front-facing pictures (median of 12 of Elena's), so a slider moves as much as it did. One box
 *  (a turned or covered side): the other circle one box-width toward her shoulders' middle. null → the pose guess. */
export function chestFromParts(
  parts: readonly PartBox[] | null,
  alpha: Float32Array,
  maskW: number,
  maskH: number,
  shCx: number,
  shCy: number,
  hipCy: number | null,
  facingSide: number,
): BodyAnalysis["chest"] {
  if (!parts) return null;
  const inside = (b: PartBox): boolean => {
    const x = Math.min(maskW - 1, Math.max(0, Math.round(((b.x0 + b.x1) / 2) * (maskW - 1))));
    const y = Math.min(maskH - 1, Math.max(0, Math.round(((b.y0 + b.y1) / 2) * (maskH - 1))));
    return alpha[y * maskW + x] > 0.3;
  };
  const breasts = parts
    .filter((b) => b.kind === "breast" && b.score >= 0.3 && inside(b))
    .filter((b) => (b.y0 + b.y1) / 2 > shCy - 0.02 && (hipCy === null || (b.y0 + b.y1) / 2 < hipCy));
  if (!breasts.length) return null;
  const [a] = breasts;
  const ah = a.y1 - a.y0;
  const b = breasts.find((o) => o !== a && Math.abs((o.y0 + o.y1) / 2 - (a.y0 + a.y1) / 2) < Math.max(ah, o.y1 - o.y0) * 0.8);
  const pair = b ? ([a, b].sort((p, q) => p.x0 + p.x1 - (q.x0 + q.x1)) as [PartBox, PartBox]) : null;
  const K = 1.5;
  if (pair) {
    const [l, r] = pair;
    const halfW = (l.x1 - l.x0 + r.x1 - r.x0) / 4;
    const halfH = (l.y1 - l.y0 + r.y1 - r.y0) / 4;
    const leftCx = (l.x0 + l.x1) / 2;
    const rightCx = (r.x0 + r.x1) / 2;
    return {
      cx: (leftCx + rightCx) / 2,
      cy: (l.y0 + l.y1 + r.y0 + r.y1) / 4,
      // warpEngine: a circle's radius = rx * 0.72 wide, ry * 0.92 high
      rx: (halfW * K) / 0.72,
      ry: (halfH * K) / 0.92,
      leftCx,
      rightCx,
      facingSide,
    };
  }
  const acx = (a.x0 + a.x1) / 2;
  const w = a.x1 - a.x0;
  const other = acx + (shCx >= acx ? w : -w);
  const leftCx = Math.min(acx, other);
  const rightCx = Math.max(acx, other);
  return {
    cx: (leftCx + rightCx) / 2,
    cy: (a.y0 + a.y1) / 2,
    rx: ((w / 2) * K) / 0.72,
    ry: ((ah / 2) * K) / 0.92,
    leftCx,
    rightCx,
    facingSide,
  };
}

/** what a caller can do without (VB1: a video asks for the body-part detector on every third frame, and never for skin) */
export type AnalysisWish = { parts?: boolean; /** false = `skin` and `hair` stay empty */ skin?: boolean };

export async function analyzePhotoSubject(img: HTMLImageElement | HTMLCanvasElement, how: AnalysisWish = {}): Promise<BodyAnalysis> {
  const { parts: withParts = true, skin: withSkin = true } = how;
  const width = "naturalWidth" in img ? img.naturalWidth : img.width;
  const height = "naturalHeight" in img ? img.naturalHeight : img.height;

  // Fast 512px working matte (2x MediaPipe's native 256px mask — keeps guided-filter edges razor sharp while 3.5x faster on CPU!)
  const MAX_SIDE = 512;
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const maskW = Math.max(64, Math.round(width * scale));
  const maskH = Math.max(64, Math.round(height * scale));

  const work = newCanvas();
  work.width = maskW;
  work.height = maskH;
  const ctx = work.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, maskW, maskH);
  const rgba = ctx.getImageData(0, 0, maskW, maskH).data;

  // Feed a compact 512px copy to MediaPipe inference (fast), then guided-filter refine at full 960px!
  const mpScale = Math.min(1, 512 / Math.max(maskW, maskH));
  const mpCanvas = newCanvas();
  mpCanvas.width = Math.max(64, Math.round(maskW * mpScale));
  mpCanvas.height = Math.max(64, Math.round(maskH * mpScale));
  mpCanvas.getContext("2d")!.drawImage(work, 0, 0, mpCanvas.width, mpCanvas.height);

  // BP1: the body-part detector runs beside MediaPipe (its own runtime); null when it can't load
  const partsPromise = withParts ? detectBodyParts(work) : Promise.resolve(null);
  const { pose, seg } = await loadMediaPipe();
  const poseRes = pose.detect(mpCanvas);
  const segRes = seg ? seg.segment(mpCanvas) : null;

  let rawAlpha = new Float32Array(maskW * maskH);
  let skin = new Float32Array(maskW * maskH);
  let hair = new Float32Array(maskW * maskH);

  try {
    // Multiclass segmenter: 0=bg, 1=hair, 2=body-skin, 3=face-skin, 4=clothes, 5=others
    const conf = segRes?.confidenceMasks;
    if (conf && conf.length >= 4) {
      const sw = conf[0].width;
      const sh = conf[0].height;
      const bgArr = conf[0].getAsFloat32Array();
      const fgLow = new Float32Array(sw * sh);
      for (let i = 0; i < sw * sh; i++) fgLow[i] = clamp01(1 - bgArr[i]);
      rawAlpha = resampleBilinear(fgLow, sw, sh, maskW, maskH);
      if (withSkin) {
        const hairArr = conf[1].getAsFloat32Array();
        const bodySkinArr = conf[2].getAsFloat32Array();
        const faceSkinArr = conf[3].getAsFloat32Array();
        const skinLow = new Float32Array(sw * sh);
        for (let i = 0; i < sw * sh; i++) skinLow[i] = clamp01(bodySkinArr[i] + faceSkinArr[i]);
        skin = resampleBilinear(skinLow, sw, sh, maskW, maskH);
        hair = resampleBilinear(hairArr, sw, sh, maskW, maskH);
      }
    }

    // Blend pose segmentation mask slightly when available (helps catch limbs/boots multiclass misses)
    const poseMasks = poseRes.segmentationMasks;
    if (poseMasks && poseMasks.length > 0) {
      const pm = poseMasks[0];
      const pmHigh = resampleBilinear(pm.getAsFloat32Array(), pm.width, pm.height, maskW, maskH);
      for (let i = 0; i < rawAlpha.length; i++) {
        rawAlpha[i] = Math.max(rawAlpha[i], pmHigh[i] * 0.92);
      }
    }
  } finally {
    try {
      if (segRes?.close) segRes.close();
      else segRes?.confidenceMasks?.forEach((m) => m.close?.());
    } catch {
      // ignore double-close
    }
    try {
      poseRes.segmentationMasks?.forEach((m) => m.close?.());
    } catch {
      // ignore double-close
    }
  }

  // Refine person alpha and skin mask to exact image edges using guided filter
  const alpha = guidedRefineMask(rawAlpha, rgba, maskW, maskH, 5, 0.0022);
  if (withSkin) {
    const refinedSkin = guidedRefineMask(skin, rgba, maskW, maskH, 4, 0.0025);
    // Keep skin strictly inside the refined person foreground matte
    for (let i = 0; i < refinedSkin.length; i++) {
      refinedSkin[i] = Math.min(refinedSkin[i], alpha[i]);
    }
    skin = refinedSkin;
  }

  const lms = poseRes.landmarks?.[0] ?? null;
  const hasPose = Boolean(lms && lms.length >= 25);
  const parts = await partsPromise;

  const pt = (i: number): Pt => {
    const p = lms?.[i];
    if (!p) return { x: 0.5, y: 0.5, vis: 0 };
    const inBounds = p.x >= -0.05 && p.x <= 1.05 && p.y >= -0.05 && p.y <= 1.05;
    return { x: p.x, y: p.y, vis: inBounds ? (p.visibility ?? 0.8) : 0 };
  };

  if (!hasPose) {
    return {
      width,
      height,
      maskW,
      maskH,
      alpha,
      skin,
      hair,
      view: "closeup",
      hasPose: false,
      head: null,
      chest: null,
      waist: null,
      hips: null,
      thighs: { left: null, right: null },
      arms: { left: null, right: null },
      shoulders: null,
      legsBand: null,
      neckBand: null,
    };
  }

  const nose = pt(0);
  const lEar = pt(7);
  const rEar = pt(8);
  const lMouth = pt(9);
  const rMouth = pt(10);
  const lSh = pt(11);
  const rSh = pt(12);
  const lElb = pt(13);
  const rElb = pt(14);
  const lWri = pt(15);
  const rWri = pt(16);
  const lHip = pt(23);
  const rHip = pt(24);
  const lKnee = pt(25);
  const rKnee = pt(26);
  const lAnk = pt(27);
  const rAnk = pt(28);

  const shValid = lSh.vis > 0.35 && rSh.vis > 0.35;
  const hipValid = lHip.vis > 0.35 && rHip.vis > 0.35 && lHip.y < 1.02 && rHip.y < 1.02;
  const kneeValid = lKnee.vis > 0.35 && rKnee.vis > 0.35 && lKnee.y < 1.05 && rKnee.y < 1.05;

  const shCx = (lSh.x + rSh.x) * 0.5;
  const shCy = (lSh.y + rSh.y) * 0.5;
  const shW = Math.hypot(lSh.x - rSh.x, lSh.y - rSh.y);
  const aspect = width / height;

  // Determine front / back / side / closeup view
  // In standard front view, subject's left shoulder (11) has LARGER x than right shoulder (12).
  // In back view, subject's left shoulder (11) has SMALLER x than right shoulder (12).
  const dxSh = lSh.x - rSh.x;
  const view: BodyAnalysis["view"] = !hipValid
    ? "closeup"
    : dxSh < -0.04
      ? "back"
      : Math.abs(dxSh) < 0.07
        ? "side"
        : "front";

  // ── Head region (works for every angle + close-up) ──
  let head: BodyAnalysis["head"] = null;
  if (nose.vis > 0.2 || lEar.vis > 0.2 || rEar.vis > 0.2) {
    const hasBothEars = lEar.vis > 0.2 && rEar.vis > 0.2;
    const earMidX = hasBothEars ? (lEar.x + rEar.x) * 0.5 : nose.x;
    const earMidY = hasBothEars ? (lEar.y + rEar.y) * 0.5 : nose.y;
    const cx = nose.vis > 0.3 ? nose.x * 0.45 + earMidX * 0.55 : earMidX;
    const cy = nose.vis > 0.3 ? nose.y * 0.55 + earMidY * 0.45 : earMidY;
    const earSpan = hasBothEars ? Math.hypot(lEar.x - rEar.x, lEar.y - rEar.y) : shW * 0.42;
    const mouthY = lMouth.vis > 0.2 && rMouth.vis > 0.2 ? (lMouth.y + rMouth.y) * 0.5 : cy + earSpan * 0.32;
    // When both ears are visible, trust earSpan rather than letting wide close-up shoulders inflate the head box!
    const rawRx = hasBothEars
      ? Math.max(0.045, Math.min(earSpan * 0.78, shValid ? Math.max(earSpan * 0.92, shW * 0.36) : 0.32))
      : Math.max(0.05, shW * 0.28);
    const rx = Math.min(0.28, rawRx);
    const ry = Math.max(0.055, Math.min(0.28, rx * aspect * 1.12));
    // Chin is just below mouth, capped above shoulders
    const faceHalfH = Math.max(ry * 0.32, Math.abs(mouthY - earMidY) * 0.85 + 0.015);
    const chinY = clamp01(Math.min(shValid ? shCy - 0.01 : cy + ry, mouthY + Math.min(ry * 0.42, faceHalfH * 0.55)));

    // Measure actual hair bounding box tightly around the head (high threshold 0.48 + tight search
    // avoids misclassifying nearby dark hands/props or brown car headrests as hair!)
    let hairMinX = clamp01(cx - rx * 1.15);
    let hairMaxX = clamp01(cx + rx * 1.15);
    let hairMinY = clamp01(cy - ry * 1.15);
    let hairMaxY = clamp01(chinY + ry * 0.42);
    const searchX0 = Math.max(0, Math.floor((cx - rx * 1.48) * (maskW - 1)));
    const searchX1 = Math.min(maskW - 1, Math.ceil((cx + rx * 1.48) * (maskW - 1)));
    const searchY0 = Math.max(0, Math.floor((cy - ry * 1.55) * (maskH - 1)));
    const searchY1 = Math.min(maskH - 1, Math.ceil(Math.min(1, (shValid ? shCy + ry * 0.65 : chinY + ry * 1.05)) * (maskH - 1)));
    let foundHair = false;
    let hMinX = 1, hMaxX = 0, hMinY = 1, hMaxY = 0;
    for (let y = searchY0; y <= searchY1; y++) {
      for (let x = searchX0; x <= searchX1; x++) {
        if (hair[y * maskW + x] > 0.48 && alpha[y * maskW + x] > 0.35) {
          const nx = x / (maskW - 1);
          const ny = y / (maskH - 1);
          if (nx < hMinX) hMinX = nx;
          if (nx > hMaxX) hMaxX = nx;
          if (ny < hMinY) hMinY = ny;
          if (ny > hMaxY) hMaxY = ny;
          foundHair = true;
        }
      }
    }
    if (foundHair) {
      hairMinX = Math.max(clamp01(cx - rx * 1.45), Math.min(hairMinX, hMinX));
      hairMaxX = Math.min(clamp01(cx + rx * 1.45), Math.max(hairMaxX, hMaxX));
      hairMinY = Math.max(clamp01(cy - ry * 1.55), Math.min(hairMinY, hMinY));
      hairMaxY = Math.min(clamp01(chinY + ry * 1.15), Math.max(hairMaxY, hMaxY));
    }

    const headRx = rx * 1.14;
    const headRy = ry * 1.16;
    const headCy = cy - ry * 0.06;
    const boxLeft = clamp01(Math.min(cx - headRx * 1.06, hairMinX - 0.008));
    const boxRight = clamp01(Math.max(cx + headRx * 1.06, hairMaxX + 0.008));
    const boxTop = clamp01(Math.min(headCy - headRy * 1.12, hairMinY - 0.01));
    const neckEnd = clamp01(Math.min(0.98, Math.max(chinY + headRy * 0.62, Math.min(hairMaxY + 0.03, chinY + headRy * 1.18))));

    head = {
      cx,
      cy: headCy,
      rx: headRx,
      ry: headRy,
      chinY,
      boxLeft,
      boxRight,
      boxTop,
      neckEnd,
      hairMinX,
      hairMaxX,
      hairMinY,
      hairMaxY,
    };
  }

  // ── Torso scale: works even when hips are cropped out (close-up fix!) ──
  const hipCx = hipValid ? (lHip.x + rHip.x) * 0.5 : shCx;
  const hipCy = hipValid ? (lHip.y + rHip.y) * 0.5 : shCy + shW * 1.35 * aspect;
  const torsoH = Math.max(0.12, hipCy - shCy);

  // ── Chest / Breasts (works on close-ups like test-1-room.jpg AND full-body!) ──
  let chest: BodyAnalysis["chest"] = null;
  if (shValid) {
    // On close-ups (hips off-screen), chest sits ~0.46 * shoulderWidth * aspect below shoulders
    const chestY = hipValid ? shCy + torsoH * 0.33 : Math.min(0.88, shCy + shW * 0.56 * aspect);
    const chestCx = shCx * 0.78 + hipCx * 0.22;
    const span = measureSpanAtY(alpha, maskW, maskH, chestY, chestCx);
    const rx = Math.max(shW * 0.48, span ? span.rx * 0.88 : shW * 0.52);
    const ry = Math.max(0.07, rx * aspect * 0.82);
    const spread = Math.max(0.035, shW * 0.24);
    const facingSide = view === "side" ? (nose.x >= shCx ? 1 : -1) : 0;
    chest = chestFromParts(parts, alpha, maskW, maskH, shCx, shCy, hipValid ? hipCy : null, facingSide) ?? {
      cx: chestCx,
      cy: chestY,
      rx,
      ry,
      leftCx: chestCx - spread,
      rightCx: chestCx + spread,
      facingSide,
    };
  }

  // ── Waist ──
  let waist: BodyAnalysis["waist"] = null;
  if (shValid && (hipValid || shCy + shW * 0.9 * aspect < 0.95)) {
    const wy = hipValid ? shCy + torsoH * 0.67 : Math.min(0.92, shCy + shW * 0.95 * aspect);
    const wCx = shCx * 0.35 + hipCx * 0.65;
    const span = measureSpanAtY(alpha, maskW, maskH, wy, wCx);
    waist = {
      cx: span ? span.cx : wCx,
      cy: wy,
      rx: Math.max(0.06, span ? span.rx * 1.15 : shW * 0.45),
      ry: Math.max(0.06, torsoH * 0.26),
    };
  }

  // ── Butt / Hips (pose-aware for 3/4 back views like test-2-cornfield.jpg!) ──
  let hips: BodyAnalysis["hips"] = null;
  if (hipValid) {
    const hy = hipCy + torsoH * 0.14;
    const span = measureSpanAtY(alpha, maskW, maskH, Math.min(0.95, hy), hipCx);
    // In 3/4 back view, figure out which side of hipCx has more glute silhouette mass
    let backBias = 0;
    if (view === "back" || view === "side") {
      if (span) {
        const leftReach = hipCx - span.left;
        const rightReach = span.right - hipCx;
        const diff = rightReach - leftReach;
        if (Math.abs(diff) > 0.01) backBias = Math.max(-1, Math.min(1, diff / Math.max(0.04, span.rx)));
      }
    }
    hips = {
      cx: span ? span.cx : hipCx,
      cy: Math.min(0.92, hy),
      rx: Math.max(0.08, span ? span.rx * 1.18 : shW * 0.62),
      ry: Math.max(0.08, torsoH * 0.38),
      backBias,
    };
  }

  // ── Thighs ──
  const thighs: BodyAnalysis["thighs"] = { left: null, right: null };
  if (hipValid && kneeValid) {
    const ltx = lHip.x * 0.58 + lKnee.x * 0.42;
    const lty = lHip.y * 0.58 + lKnee.y * 0.42;
    const rtx = rHip.x * 0.58 + rKnee.x * 0.42;
    const rty = rHip.y * 0.58 + rKnee.y * 0.42;
    const tLen = Math.max(0.08, Math.hypot(lKnee.x - lHip.x, lKnee.y - lHip.y));
    const trx = Math.max(0.045, shW * 0.34);
    thighs.left = { cx: ltx, cy: lty, rx: trx, ry: tLen * 0.55 };
    thighs.right = { cx: rtx, cy: rty, rx: trx, ry: tLen * 0.55 };
  }

  // ── Arms ──
  const arms: BodyAnalysis["arms"] = { left: null, right: null };
  if (lSh.vis > 0.35 && lElb.vis > 0.35) {
    arms.left = {
      x0: lSh.x,
      y0: lSh.y,
      x1: lWri.vis > 0.35 ? lElb.x * 0.65 + lWri.x * 0.35 : lElb.x,
      y1: lWri.vis > 0.35 ? lElb.y * 0.65 + lWri.y * 0.35 : lElb.y,
      r: Math.max(0.04, shW * 0.24),
    };
  }
  if (rSh.vis > 0.35 && rElb.vis > 0.35) {
    arms.right = {
      x0: rSh.x,
      y0: rSh.y,
      x1: rWri.vis > 0.35 ? rElb.x * 0.65 + rWri.x * 0.35 : rElb.x,
      y1: rWri.vis > 0.35 ? rElb.y * 0.65 + rWri.y * 0.35 : rElb.y,
      r: Math.max(0.04, shW * 0.24),
    };
  }

  // ── Shoulders ──
  const shoulders = shValid
    ? { y: shCy, leftX: Math.min(lSh.x, rSh.x), rightX: Math.max(lSh.x, rSh.x), width: shW }
    : null;

  // ── Legs vertical band (for foreground-only leg lengthening) ──
  let legsBand: BodyAnalysis["legsBand"] = null;
  if (hipValid && kneeValid) {
    const footY =
      lAnk.vis > 0.3 && rAnk.vis > 0.3
        ? Math.min(0.98, Math.max(lAnk.y, rAnk.y) + 0.04)
        : Math.min(0.98, Math.max(lKnee.y, rKnee.y) + torsoH * 0.55);
    legsBand = { hipY: hipCy, footY };
  }

  // ── Neck band ──
  const neckBand =
    head && shValid
      ? { chinY: head.chinY, shoulderY: shCy, cx: (head.cx + shCx) * 0.5, rx: Math.max(0.045, shW * 0.28) }
      : null;

  return {
    width,
    height,
    maskW,
    maskH,
    alpha,
    skin,
    hair,
    view,
    parts: parts ?? undefined,
    hasPose,
    head,
    chest,
    waist,
    hips,
    thighs,
    arms,
    shoulders,
    legsBand,
    neckBand,
  };
}
