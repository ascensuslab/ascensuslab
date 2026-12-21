/**
 * Her body-part map for the photo editor (BP2, 2026-12-21): SCHP, "Self-Correction for Human Parsing" (ResNet-101, MIT,
 * PeikeLi/Self-Correction-Human-Parsing), the Pascal-Person-Part model: head, torso, upper arms, forearms, thighs, lower
 * legs — her body through her clothes, not the clothes.
 *
 * Bartolic, 12-21: "everything needs to be super precise", "we need detctors like this on everything", then "dont we
 * have like segmentation models on hugging face that are like super accurate??". Compared on Elena's pictures
 * (edit-tool-ed1/body-parsers-compared.jpg): SCHP outlines cleanly; BodyPix was coarser with patchy legs; the FASHN parser
 * outlines clothes (a dress hides her waist) and is NVIDIA non-commercial; Sapiens' licence bars adult content.
 *
 * Model on our own storage (`${storageBase()}/vendor/edit-v2/schp-pascal-7-int8.onnx`, 69,148,800 B, sha256 66b12766…,
 * the INT8 export from huggingface.co/pirocheto/schp-pascal-7). It takes ~4 s on one CPU thread, so it runs in its own
 * worker (the sliders stay smooth), once per picture, the first time Arms, Waist or Thighs moves. Any failure → null and
 * the zones stay the pose ones.
 *
 * Tensor contract: pixel_values float32 [1, 3, 512, 512], RGB 0..1 normalised with SCHP's BGR-trained constants (mean
 * 0.406 0.456 0.485, std 0.225 0.224 0.229 for R G B), the whole picture fitted in and padded with the mean colour (the
 * original repo's whole-image transform; a squashed or tiled picture read worse); logits float32 [1, 7, 512, 512].
 */

import { storageBase } from "@/lib/brand";
import { ORT_CDN } from "./aiInpaint";

const MODEL_PATH = "vendor/edit-v2/schp-pascal-7-int8.onnx";
const SIZE = 512;
const N_CLASSES = 7;

/** SCHP Pascal-Person-Part's ids, in its order */
export const PART = { background: 0, head: 1, torso: 2, upperArm: 3, lowerArm: 4, upperLeg: 5, lowerLeg: 6 } as const;

/** a part id per pixel (PART), row by row, covering the whole picture */
export type PartMap = { w: number; h: number; data: Uint8Array };

/** the worker: onnxruntime-web (WASM) + the model, kept for the next picture */
const WORKER_SRC = `
importScripts(${JSON.stringify(`${ORT_CDN}/ort.wasm.min.js`)});
ort.env.wasm.wasmPaths = ${JSON.stringify(`${ORT_CDN}/`)};
ort.env.wasm.numThreads = 1;
let session = null;
self.onmessage = async (e) => {
  const { id, modelUrl, rgba, size, classes } = e.data;
  try {
    if (!session) {
      const res = await fetch(modelUrl, { mode: "cors", credentials: "omit" });
      if (!res.ok) throw new Error("model HTTP " + res.status);
      session = await ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()), { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
    }
    const n = size * size;
    const x = new Float32Array(3 * n);
    const mean = [0.406, 0.456, 0.485];
    const std = [0.225, 0.224, 0.229];
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) x[c * n + i] = (rgba[i * 4 + c] / 255 - mean[c]) / std[c];
    }
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, size, size]) });
    const logits = out[session.outputNames[0]].data;
    const labels = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      let best = 0;
      let bv = logits[i];
      for (let c = 1; c < classes; c++) {
        const v = logits[c * n + i];
        if (v > bv) { bv = v; best = c; }
      }
      labels[i] = best;
    }
    self.postMessage({ id, labels }, [labels.buffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};
`;

let worker: Worker | null = null;
let nextId = 1;

function getWorker(): Worker {
  if (!worker) {
    const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
  }
  return worker;
}

function runInWorker(rgba: Uint8ClampedArray): Promise<Uint8Array> {
  const w = getWorker();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const onMsg = (e: MessageEvent<{ id: number; labels?: Uint8Array; error?: string }>) => {
      if (e.data.id !== id) return;
      w.removeEventListener("message", onMsg);
      w.removeEventListener("error", onErr);
      if (e.data.labels) resolve(e.data.labels);
      else reject(new Error(e.data.error ?? "the part model failed"));
    };
    const onErr = (e: ErrorEvent) => {
      w.removeEventListener("message", onMsg);
      w.removeEventListener("error", onErr);
      worker = null; // a broken worker is not reused
      reject(new Error(e.message || "the part model's worker failed"));
    };
    w.addEventListener("message", onMsg);
    w.addEventListener("error", onErr);
    w.postMessage({ id, modelUrl: `${storageBase()}/${MODEL_PATH}`, rgba, size: SIZE, classes: N_CLASSES }, [rgba.buffer]);
  });
}

/** Her body-part map (the picture's own aspect, long side 512). null = the model unavailable. */
export async function segmentBodyParts(img: HTMLImageElement | HTMLCanvasElement): Promise<PartMap | null> {
  try {
    const W = "naturalWidth" in img ? img.naturalWidth : img.width;
    const H = "naturalHeight" in img ? img.naturalHeight : img.height;
    if (!W || !H) return null;
    const s = SIZE / Math.max(W, H);
    const w = Math.max(1, Math.round(W * s));
    const h = Math.max(1, Math.round(H * s));
    const ox = Math.floor((SIZE - w) / 2);
    const oy = Math.floor((SIZE - h) / 2);
    const c = document.createElement("canvas");
    c.width = SIZE;
    c.height = SIZE;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.fillStyle = "rgb(104,116,124)"; // the normalisation mean: zero after it
    g.fillRect(0, 0, SIZE, SIZE);
    g.imageSmoothingQuality = "high";
    g.drawImage(img, ox, oy, w, h);
    const labels = await runInWorker(g.getImageData(0, 0, SIZE, SIZE).data);
    const data = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) data.set(labels.subarray((y + oy) * SIZE + ox, (y + oy) * SIZE + ox + w), y * w);
    return { w, h, data };
  } catch (e) {
    console.warn("[retouch] body-part map unavailable, keeping the pose zones:", e);
    return null;
  }
}
