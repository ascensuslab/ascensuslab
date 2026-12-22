/**
 * Her body-part map for the photo editor (BP2, 2026-12-21): two human parsers, each in its own worker, merged.
 *
 * - FASHN Human Parser (SegFormer-B4, fashn-ai/fashn-human-parser; INT8 ONNX from faisal-shohag/fashn-human-parser-onnx):
 *   the sharpest outlines of her face, hair, arms, hands, legs, feet and bare torso, but it labels CLOTHES (top, dress,
 *   skirt, pants…), not the body under them. Its licence is NVIDIA's SegFormer one ("non-commercially … research or
 *   evaluation purposes only"); Bartolic chose it knowing that, 2026-12-21 16:35Z: "no i want fashn".
 * - SCHP, "Self-Correction for Human Parsing" (ResNet-101, MIT, PeikeLi/Self-Correction-Human-Parsing), the
 *   Pascal-Person-Part model (INT8 ONNX from pirocheto/schp-pascal-7): head, torso, upper arms, forearms, thighs, lower
 *   legs — her body THROUGH her clothes, softer edges.
 *
 * Merged (`mergePartMaps`): FASHN's outline wherever her skin shows, SCHP's part under her clothes and for the upper /
 * lower split of arms and legs; the result in SCHP's ids. Either alone still works; both failing → null and the zones
 * stay the pose ones.
 *
 * Bartolic, 12-21: "everything needs to be super precise", "we need detctors like this on everything", "dont we have like
 * segmentation models on hugging face that are like super accurate??", "i think fash parser is the most accurate".
 * Compared on Elena's pictures: project files edit-tool-ed1/body-parsers-compared.jpg (BodyPix coarser, Sapiens' licence
 * bars adult content).
 *
 * Both models on our own storage: `vendor/edit-v2/schp-pascal-7-int8.onnx` (69,148,800 B, sha256 66b12766…) and
 * `vendor/edit-v2/fashn-human-parser-int8.onnx` (66,817,583 B, sha256 83838094…), = HF's files. Each takes ~4–5 s on one
 * CPU thread, so they run in two workers at once (the sliders stay smooth), once per picture, the first time Head, Breasts,
 * Arms, Waist, Butt / Hips or Thighs moves.
 *
 * Tensor contracts: SCHP pixel_values float32 [1, 3, 512, 512], RGB 0..1 normalised with its BGR-trained constants (mean
 * 0.406 0.456 0.485, std 0.225 0.224 0.229 for R G B), the whole picture fitted in and padded with the mean colour (the
 * original repo's whole-image transform), logits [1, 7, 512, 512]. FASHN pixel_values float32 [1, 3, 576, 384] (H × W),
 * the picture resized to it, ImageNet mean / std, logits [1, 18, 144, 96].
 */

import { storageBase } from "@/lib/brand";
import { ORT_CDN } from "./aiInpaint";

/** SCHP Pascal-Person-Part's ids, in its order — the merged map's ids */
export const PART = { background: 0, head: 1, torso: 2, upperArm: 3, lowerArm: 4, upperLeg: 5, lowerLeg: 6 } as const;

/** FASHN's ids, in its order */
export const FASHN = {
  background: 0,
  face: 1,
  hair: 2,
  top: 3,
  dress: 4,
  skirt: 5,
  pants: 6,
  belt: 7,
  bag: 8,
  hat: 9,
  scarf: 10,
  glasses: 11,
  arms: 12,
  hands: 13,
  legs: 14,
  feet: 15,
  torso: 16,
  jewelry: 17,
} as const;

/** a part id per pixel, row by row, covering the whole picture (SCHP's ids, or FASHN's for its raw map) */
export type PartMap = { w: number; h: number; data: Uint8Array };

const MAP_SIDE = 512;

type ModelSpec = {
  path: string;
  classes: number;
  /** the model's input [H, W] */
  inH: number;
  inW: number;
  mean: readonly [number, number, number];
  std: readonly [number, number, number];
  /** pad (whole picture fitted in, SCHP) or stretch (resized to the input, FASHN) */
  fit: "pad" | "stretch";
};

const SCHP: ModelSpec = {
  path: "vendor/edit-v2/schp-pascal-7-int8.onnx",
  classes: 7,
  inH: 512,
  inW: 512,
  mean: [0.406, 0.456, 0.485],
  std: [0.225, 0.224, 0.229],
  fit: "pad",
};
const FASHN_SPEC: ModelSpec = {
  path: "vendor/edit-v2/fashn-human-parser-int8.onnx",
  classes: 18,
  inH: 576,
  inW: 384,
  mean: [0.485, 0.456, 0.406],
  std: [0.229, 0.224, 0.225],
  fit: "stretch",
};

/**
 * The worker: onnxruntime-web (WASM) + one model, kept for the next picture. It takes the normalised input, runs it,
 * reads the logits over `roi` (in the logits' own pixels) bilinearly at the map's size and keeps the best class.
 */
const WORKER_SRC = `
importScripts(${JSON.stringify(`${ORT_CDN}/ort.wasm.min.js`)});
ort.env.wasm.wasmPaths = ${JSON.stringify(`${ORT_CDN}/`)};
ort.env.wasm.numThreads = 1;
let session = null;
self.onmessage = async (e) => {
  const { id, modelUrl, input, dims, roi, outW, outH } = e.data;
  try {
    if (!session) {
      const res = await fetch(modelUrl, { mode: "cors", credentials: "omit" });
      if (!res.ok) throw new Error("model HTTP " + res.status);
      session = await ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()), { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
    }
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input, dims) });
    const t = out[session.outputNames[0]];
    const C = t.dims[1], LH = t.dims[2], LW = t.dims[3], L = t.data, plane = LH * LW;
    const labels = new Uint8Array(outW * outH);
    const sx = (roi[2] - roi[0]) / outW, sy = (roi[3] - roi[1]) / outH;
    for (let y = 0; y < outH; y++) {
      const fy = Math.min(LH - 1, Math.max(0, roi[1] + (y + 0.5) * sy - 0.5));
      const y0 = Math.floor(fy), y1 = Math.min(LH - 1, y0 + 1), wy = fy - y0;
      for (let x = 0; x < outW; x++) {
        const fx = Math.min(LW - 1, Math.max(0, roi[0] + (x + 0.5) * sx - 0.5));
        const x0 = Math.floor(fx), x1 = Math.min(LW - 1, x0 + 1), wx = fx - x0;
        const a = y0 * LW + x0, b = y0 * LW + x1, c = y1 * LW + x0, d = y1 * LW + x1;
        const wa = (1 - wx) * (1 - wy), wb = wx * (1 - wy), wc = (1 - wx) * wy, wd = wx * wy;
        let best = 0, bv = -Infinity;
        for (let k = 0; k < C; k++) {
          const o = k * plane;
          const v = L[o + a] * wa + L[o + b] * wb + L[o + c] * wc + L[o + d] * wd;
          if (v > bv) { bv = v; best = k; }
        }
        labels[y * outW + x] = best;
      }
    }
    self.postMessage({ id, labels }, [labels.buffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};
`;

const workers = new Map<string, Worker>();
let nextId = 1;

function workerFor(key: string): Worker {
  let w = workers.get(key);
  if (!w) {
    const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" }));
    w = new Worker(url);
    URL.revokeObjectURL(url);
    workers.set(key, w);
  }
  return w;
}

function runModel(spec: ModelSpec, img: HTMLImageElement | HTMLCanvasElement, W: number, H: number, outW: number, outH: number): Promise<PartMap> {
  // the model's input, drawn here (the worker has no DOM)
  const c = document.createElement("canvas");
  c.width = spec.inW;
  c.height = spec.inH;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  let roi: [number, number, number, number] = [0, 0, spec.inW, spec.inH];
  if (spec.fit === "pad") {
    const s = Math.min(spec.inW / W, spec.inH / H);
    const w = Math.round(W * s);
    const h = Math.round(H * s);
    const ox = Math.floor((spec.inW - w) / 2);
    const oy = Math.floor((spec.inH - h) / 2);
    g.fillStyle = `rgb(${Math.round(spec.mean[0] * 255)},${Math.round(spec.mean[1] * 255)},${Math.round(spec.mean[2] * 255)})`;
    g.fillRect(0, 0, spec.inW, spec.inH);
    g.drawImage(img, ox, oy, w, h);
    roi = [ox, oy, ox + w, oy + h];
  } else {
    g.drawImage(img, 0, 0, spec.inW, spec.inH);
  }
  const px = g.getImageData(0, 0, spec.inW, spec.inH).data;
  const n = spec.inW * spec.inH;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    for (let ch = 0; ch < 3; ch++) input[ch * n + i] = (px[i * 4 + ch] / 255 - spec.mean[ch]) / spec.std[ch];
  }
  // the logits come at the input's size (SCHP) or a quarter of it (FASHN): the worker scales the roi to them
  const w = workerFor(spec.path);
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const done = () => {
      w.removeEventListener("message", onMsg);
      w.removeEventListener("error", onErr);
    };
    const onMsg = (e: MessageEvent<{ id: number; labels?: Uint8Array; error?: string }>) => {
      if (e.data.id !== id) return;
      done();
      if (e.data.labels) resolve({ w: outW, h: outH, data: e.data.labels });
      else reject(new Error(e.data.error ?? "the part model failed"));
    };
    const onErr = (e: ErrorEvent) => {
      done();
      workers.delete(spec.path); // a broken worker is not reused
      reject(new Error(e.message || "the part model's worker failed"));
    };
    w.addEventListener("message", onMsg);
    w.addEventListener("error", onErr);
    const scale = spec.fit === "pad" ? 1 : 0.25; // FASHN's logits are a quarter of its input
    const r = roi.map((v) => v * scale);
    w.postMessage({ id, modelUrl: `${storageBase()}/${spec.path}`, input, dims: [1, 3, spec.inH, spec.inW], roi: r, outW, outH }, [input.buffer]);
  });
}

/**
 * FASHN's map and SCHP's merged into SCHP's ids: FASHN decides where she is and, where her skin shows, which part;
 * under her clothes (or for the upper / lower split of an arm or a leg) SCHP's part. Same size maps.
 */
export function mergePartMaps(schp: PartMap | null, fashn: PartMap | null): PartMap | null {
  if (!schp && !fashn) return null;
  if (!fashn) return schp;
  const { w, h } = fashn;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) {
    const f = fashn.data[i];
    const s = schp ? schp.data[i] : PART.background;
    let p: number;
    switch (f) {
      case FASHN.face:
      case FASHN.hair:
      case FASHN.hat:
      case FASHN.glasses:
        p = PART.head;
        break;
      case FASHN.arms:
        p = s === PART.lowerArm ? PART.lowerArm : PART.upperArm;
        break;
      case FASHN.hands:
        p = PART.lowerArm;
        break;
      case FASHN.legs:
        p = s === PART.lowerLeg ? PART.lowerLeg : PART.upperLeg;
        break;
      case FASHN.feet:
        p = PART.lowerLeg;
        break;
      case FASHN.torso:
        p = PART.torso;
        break;
      case FASHN.top:
      case FASHN.dress:
      case FASHN.scarf:
      case FASHN.belt:
      case FASHN.jewelry:
        p = s !== PART.background ? s : PART.torso;
        break;
      case FASHN.skirt:
      case FASHN.pants:
        p = s !== PART.background ? s : PART.upperLeg;
        break;
      default: // background, bag
        p = PART.background;
    }
    out[i] = p;
  }
  return { w, h, data: out };
}

/** Her body-part map (the picture's own aspect, long side 512, SCHP's ids). null = neither model available. */
export async function segmentBodyParts(img: HTMLImageElement | HTMLCanvasElement): Promise<PartMap | null> {
  const W = "naturalWidth" in img ? img.naturalWidth : img.width;
  const H = "naturalHeight" in img ? img.naturalHeight : img.height;
  if (!W || !H) return null;
  const s = MAP_SIDE / Math.max(W, H);
  const outW = Math.max(1, Math.round(W * s));
  const outH = Math.max(1, Math.round(H * s));
  const soft = (p: Promise<PartMap>, name: string) =>
    p.catch((e) => {
      console.warn(`[retouch] ${name} part map unavailable:`, e);
      return null;
    });
  try {
    const [schp, fashn] = await Promise.all([
      soft(runModel(SCHP, img, W, H, outW, outH), "SCHP"),
      soft(runModel(FASHN_SPEC, img, W, H, outW, outH), "FASHN"),
    ]);
    return mergePartMaps(schp, fashn);
  } catch (e) {
    console.warn("[retouch] body-part map unavailable, keeping the pose zones:", e);
    return null;
  }
}
