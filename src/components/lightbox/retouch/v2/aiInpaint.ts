/**
 * Browser AI Clean-Plate Inpainter using MI-GAN ONNX (`migan_pipeline_v2.onnx`, ~26.7 MB)
 * via `onnxruntime-web` loaded on demand from CDN (WebGPU first, WASM fallback).
 *
 * Model hosted exclusively on Ascensus Lab R2 (`${storageBase()}/vendor/edit-v2/migan_pipeline_v2.onnx`,
 * immutable cache, $0 GPU/server cost). Loaded lazily only when a user warps with Lock background enabled;
 * if unavailable, the editor stays cleanly on its local harmonic clean plate.
 *
 * Tensor contract (`migan_pipeline_v2.onnx`):
 *   - image:  uint8 [1, 3, H, W] (RGB 0..255)
 *   - mask:   uint8 [1, 1, H, W] (0 = area to inpaint/remove, 255 = known background to keep)
 *   - output: uint8 [1, 3, H, W] (RGB 0..255)
 */

import { storageBase } from "@/lib/brand";
import { holeAround, layRim, rimMap } from "./rimFill";

const ORT_VERSION = "1.31.1";
export const ORT_CDN = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist`;
const MODEL_PATH = "vendor/edit-v2/migan_pipeline_v2.onnx";

export interface OrtTensor {
  data: Uint8Array | Float32Array;
  dims: readonly number[];
  dispose: () => void;
}
export interface OrtSession {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run: (feeds: Record<string, OrtTensor>) => Promise<Record<string, OrtTensor>>;
  release?: () => Promise<void>;
}
export interface OrtModule {
  env: {
    wasm: {
      wasmPaths?: string;
      numThreads?: number;
      proxy?: boolean;
    };
  };
  Tensor: {
    new (type: "uint8", data: Uint8Array, dims: readonly number[]): OrtTensor;
    new (type: "float32", data: Float32Array, dims: readonly number[]): OrtTensor;
  };
  InferenceSession: {
    create: (
      model: string | ArrayBuffer | Uint8Array,
      opts: { executionProviders: readonly ("webgpu" | "wasm")[]; graphOptimizationLevel: "all" },
    ) => Promise<OrtSession>;
  };
}

type OrtSessionState = {
  ort: OrtModule;
  session: OrtSession;
  backend: "webgpu" | "wasm";
};

let sessionPromise: Promise<OrtSessionState> | null = null;
let modelBytesPromise: Promise<Uint8Array> | null = null;
// Strict single-flight mutex so two WebGPU session.run() calls never collide or stall the GPU process
let inferQueue: Promise<unknown> = Promise.resolve();

function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const next = inferQueue.then(fn, fn);
  inferQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function importOrt(): Promise<OrtModule> {
  // Absolute URL: neither webpack nor Turbopack bundles onnxruntime-web.
  try {
    return (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${ORT_CDN}/ort.webgpu.min.mjs`)) as OrtModule;
  } catch {
    return (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${ORT_CDN}/ort.min.mjs`)) as OrtModule;
  }
}

let ortPromise: Promise<OrtModule> | null = null;
/** The one onnxruntime-web for the editor's models (MI-GAN here, the body-part detector in bodyParts.ts), set up once. */
export function getOrt(): Promise<OrtModule> {
  if (!ortPromise) {
    ortPromise = importOrt()
      .then((ort) => {
        ort.env.wasm.wasmPaths = `${ORT_CDN}/`;
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.proxy = false;
        return ort;
      })
      .catch((e) => {
        ortPromise = null;
        throw e;
      });
  }
  return ortPromise;
}

/** Where the AI clean plate is (ED3, 2026-12-21: the editor shows every loading step): the model's download with its
 *  percent, the session being prepared, then the fill itself. */
export type AiPlateStage = { step: "download"; pct: number | null } | { step: "prepare" } | { step: "fill" };
/** the model's size (28,079,181 B, immutable): the percent's base when the server sends no length */
const MODEL_BYTES = 28_079_181;

async function fetchModelBytes(onStage?: (s: AiPlateStage) => void): Promise<Uint8Array> {
  if (!modelBytesPromise) {
    modelBytesPromise = (async () => {
      const url = `${storageBase()}/${MODEL_PATH}`;
      const res = await fetch(url, { mode: "cors", credentials: "omit" });
      if (!res.ok) throw new Error(`Could not fetch MI-GAN clean-plate model (HTTP ${res.status}).`);
      if (!res.body) return new Uint8Array(await res.arrayBuffer());
      const total = Number(res.headers.get("content-length")) || MODEL_BYTES;
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let got = 0;
      onStage?.({ step: "download", pct: 0 });
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        onStage?.({ step: "download", pct: Math.min(99, Math.round((got / total) * 100)) });
      }
      const bytes = new Uint8Array(got);
      let at = 0;
      for (const c of chunks) {
        bytes.set(c, at);
        at += c.length;
      }
      return bytes;
    })().catch((e) => {
      modelBytesPromise = null;
      throw e;
    });
  }
  return modelBytesPromise;
}

async function getMiganSession(onStage?: (s: AiPlateStage) => void): Promise<OrtSessionState> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const [ort, bytes] = await Promise.all([getOrt(), fetchModelBytes(onStage)]);
      onStage?.({ step: "prepare" });

      const tryBackend = async (ep: "webgpu" | "wasm"): Promise<OrtSessionState> => {
        const session = await ort.InferenceSession.create(bytes, {
          executionProviders: [ep],
          graphOptimizationLevel: "all",
        });
        return { ort, session, backend: ep };
      };

      try {
        if (typeof navigator !== "undefined" && "gpu" in navigator) {
          return await tryBackend("webgpu");
        }
      } catch (e) {
        console.warn("[retouch] MI-GAN WebGPU unavailable, falling back to WASM:", e);
      }
      return await tryBackend("wasm");
    })().catch((e) => {
      sessionPromise = null;
      throw e;
    });
  }
  return sessionPromise;
}

/**
 * Generates a sharp AI clean-plate background canvas where pixels outside the subject remain
 * 100% untouched full-resolution original pixels, and pixels inside the dilated subject
 * silhouette are reconstructed by MI-GAN ONNX.
 */
export async function buildAiCleanPlate(
  img: HTMLImageElement | HTMLCanvasElement,
  alpha: Float32Array,
  maskW: number,
  maskH: number,
  onStage?: (s: AiPlateStage) => void,
): Promise<{ canvas: HTMLCanvasElement; backend: "webgpu" | "wasm"; ms: number }> {
  return runExclusive(() => buildAiCleanPlateInner(img, alpha, maskW, maskH, onStage));
}

async function buildAiCleanPlateInner(
  img: HTMLImageElement | HTMLCanvasElement,
  alpha: Float32Array,
  maskW: number,
  maskH: number,
  onStage?: (s: AiPlateStage) => void,
): Promise<{ canvas: HTMLCanvasElement; backend: "webgpu" | "wasm"; ms: number }> {
  const t0 = performance.now();
  const { ort, session, backend } = await getMiganSession(onStage);
  onStage?.({ step: "fill" });

  const fullW = "naturalWidth" in img ? img.naturalWidth : img.width;
  const fullH = "naturalHeight" in img ? img.naturalHeight : img.height;

  const MAX_SIDE = 768;
  const scale = Math.min(1, MAX_SIDE / Math.max(fullW, fullH));
  const W = Math.max(64, Math.round(fullW * scale));
  const H = Math.max(64, Math.round(fullH * scale));

  const work = document.createElement("canvas");
  work.width = W;
  work.height = H;
  const wctx = work.getContext("2d", { willReadFrequently: true })!;
  wctx.drawImage(img, 0, 0, W, H);
  const rgba = wctx.getImageData(0, 0, W, H).data;

  // Resample refined alpha to W x H and dilate tightly (+4 px) so wispy hair fringe never leaks into MI-GAN's context
  const maskBin = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(maskH - 1, Math.floor((y * maskH) / H));
    for (let x = 0; x < W; x++) {
      const sx = Math.min(maskW - 1, Math.floor((x * maskW) / W));
      if (alpha[sy * maskW + sx] > 0.08) maskBin[y * W + x] = 1;
    }
  }

  // +7 px at 768px (~14-17px at full 2K) cleanly erases wispy flyaway hair strands around the crown
  const dil = holeAround(maskBin, W, H, 7);

  // Pack NCHW uint8 tensors: image [1,3,H,W] and mask [1,1,H,W] (0 = inpaint, 255 = keep)
  const hw = W * H;
  const imgData = new Uint8Array(3 * hw);
  const maskData = new Uint8Array(hw);
  for (let i = 0; i < hw; i++) {
    imgData[i] = rgba[i * 4];
    imgData[hw + i] = rgba[i * 4 + 1];
    imgData[2 * hw + i] = rgba[i * 4 + 2];
    maskData[i] = dil[i] ? 0 : 255;
  }

  const imgTensor = new ort.Tensor("uint8", imgData, [1, 3, H, W]);
  const maskTensor = new ort.Tensor("uint8", maskData, [1, 1, H, W]);

  const inNames = session.inputNames;
  const feeds: Record<string, OrtTensor> = {
    [inNames[0] ?? "image"]: imgTensor,
    [inNames[1] ?? "mask"]: maskTensor,
  };

  const results = await session.run(feeds);
  const outName = session.outputNames[0] ?? Object.keys(results)[0];
  const outTensor = results[outName];
  const outData = outTensor.data as Uint8Array;
  const outH = outTensor.dims[2] ?? H;
  const outW = outTensor.dims[3] ?? W;
  const outHW = outW * outH;

  // Put MI-GAN's generated pixels into a canvas, masked strictly to the dilated subject interior
  const aiLow = document.createElement("canvas");
  aiLow.width = outW;
  aiLow.height = outH;
  const actx = aiLow.getContext("2d")!;
  const outImg = actx.createImageData(outW, outH);
  for (let i = 0; i < outHW; i++) {
    outImg.data[i * 4] = outData[i];
    outImg.data[i * 4 + 1] = outData[outHW + i];
    outImg.data[i * 4 + 2] = outData[2 * outHW + i];
    outImg.data[i * 4 + 3] = dil[i] ? 255 : 0;
  }
  actx.putImageData(outImg, 0, 0);

  imgTensor.dispose();
  maskTensor.dispose();
  outTensor.dispose();

  // Composite onto full-resolution untouched original background
  const bgCleanCanvas = document.createElement("canvas");
  bgCleanCanvas.width = fullW;
  bgCleanCanvas.height = fullH;
  const bctx = bgCleanCanvas.getContext("2d")!;
  bctx.drawImage(img, 0, 0, fullW, fullH);
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = "high";
  bctx.drawImage(aiLow, 0, 0, fullW, fullH);
  // BP4: on a textured background and in a narrow gap the real background goes on beside her outline (rimFill.ts)
  if (outW === W && outH === H) rimOnto(bctx, img, dil, rgba, outImg.data, W, H, fullW, fullH);

  return { canvas: bgCleanCanvas, backend, ms: Math.round(performance.now() - t0) };
}

/** the mirrored strip of real background (rimFill.ts) laid over a filled plate, at the picture's full size */
export function rimOnto(
  plate: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement,
  hole: Uint8Array,
  rgba: Uint8ClampedArray,
  fill: Uint8ClampedArray,
  w: number,
  h: number,
  fullW: number,
  fullH: number,
): void {
  const src = document.createElement("canvas");
  src.width = fullW;
  src.height = fullH;
  const sctx = src.getContext("2d", { willReadFrequently: true })!;
  sctx.drawImage(img, 0, 0, fullW, fullH);
  const out = plate.getImageData(0, 0, fullW, fullH);
  layRim(out.data, sctx.getImageData(0, 0, fullW, fullH).data, fullW, fullH, rimMap(hole, rgba, fill, w, h));
  plate.putImageData(out, 0, 0);
}
