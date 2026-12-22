/**
 * The background behind her, filled in the browser once per picture (`buildAiCleanPlate`): what shows when a slider makes
 * her smaller. It never moves the background; it only fills the hole she leaves.
 *
 * - First, in a few seconds: MI-GAN (`migan_pipeline_v2.onnx`, ~26.7 MB), the whole picture at 768 px, with the real
 *   background mirrored in at the rim (rimFill.ts). image uint8 [1, 3, H, W], mask uint8 [1, 1, H, W] (0 = fill, 255 =
 *   keep), output uint8 [1, 3, H, W].
 * - Then, where she really uncovers the background (BP5, 2026-12-22; `Sharpener` since SF1): LaMa ("Resolution-robust Large Mask Inpainting with Fourier Convolutions",
 *   big-lama, Apache-2.0; the ONNX export is Carve/LaMa-ONNX). Bartolic, on MI-GAN's fill: "do you see the blur around
 *   this?", and on a try that drew the background in with her: "we must be able preserve the background". LaMa continues
 *   fences, window lines and brickwork through the hole. Our file `vendor/edit-v2/lama-512-fp16-w8.onnx` (55,564,058 B,
 *   sha256 8160cd75…) is that model with its Fourier units written as matrix products (2,841 operations became 1,257,
 *   same result) and its weights packed as int8, unpacked to half precision when the session is made
 *   (scripts/ops/edit-models/). Contract: image float32 [1, 3, 512, 512] RGB 0..1, mask float32 [1, 1, 512, 512]
 *   (1 = fill), output float32 [1, 3, 512, 512] RGB 0..255. It reads the picture in squares (fillTiles.ts). On the
 *   processor a square takes a while and 1.1 GB, so only the squares that show are filled, one after the other, and not
 *   on a phone or a computer with little memory. On the chip (off, modelWorker.ts) it fills them all at once instead of
 *   MI-GAN.
 *
 * Both on our own storage, both in a worker (modelWorker.ts), $0 per picture. If neither runs the editor stays on its local
 * fill (cleanPlate.ts).
 */

import { storageBase } from "@/lib/brand";
import { boxOf, fillTiles, pasteBox, squaresFor, uncovered } from "./fillTiles";
import { gpuReady, runModel, smallDevice, type ModelStage } from "./modelWorker";
import type { PartMap } from "./partMap";
import { holeAround, layRim, rimMap } from "./rimFill";

const LAMA = { path: "vendor/edit-v2/lama-512-fp16-w8.onnx", size: 55_564_058, side: 512, mb: { cpu: 1150, gpu: 1450 } };
const MIGAN = { path: "vendor/edit-v2/migan_pipeline_v2.onnx", size: 28_079_181, mb: 480 };

/** Where the AI clean plate is (ED3, 2026-12-21: the editor shows every loading step): the model's download with its
 *  percent, the session being prepared, then the fill itself. */
export type AiPlateStage = { step: "download"; pct: number | null } | { step: "prepare" } | { step: "fill" };
const stageOf = (s: ModelStage): AiPlateStage => (s.step === "run" ? { step: "fill" } : s);

/** `whole`: the fill carries on from the picture's own pixels, so the plate is used right up to them (glCompositor.ts) */
export type AiPlate = {
  canvas: HTMLCanvasElement;
  whole: boolean;
  backend: "webgpu" | "wasm";
  ms: number;
  /** MI-GAN's plate: LaMa's sharper fill for what shows. null = not on this computer */
  sharpen?: Sharpener | null;
};

type Field = { w: number; h: number; data: Float32Array };
export type Sharpener = {
  /** the squares that show with this warp and are not filled yet */
  wanted: (field: Field) => number[];
  /** fills one of them, into the plate's own canvas */
  fill: (square: number, onStage?: (s: AiPlateStage) => void) => Promise<void>;
};

/**
 * Generates a sharp AI clean-plate background canvas where pixels outside the subject remain
 * 100% untouched full-resolution original pixels, and pixels inside the dilated subject
 * silhouette are filled by the model.
 */
export async function buildAiCleanPlate(
  img: HTMLImageElement | HTMLCanvasElement,
  alpha: Float32Array,
  maskW: number,
  maskH: number,
  onStage?: (s: AiPlateStage) => void,
  parts?: PartMap | null,
  signal?: AbortSignal,
): Promise<AiPlate> {
  const t0 = performance.now();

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
  // BP5: with her part map, everything it calls her is in the hole too: a nose tip or a strand the matte missed would
  // otherwise stay in the background, and the fill would grow from it
  if (parts) {
    for (let y = 0; y < H; y++) {
      const py = Math.min(parts.h - 1, Math.floor((y * parts.h) / H));
      for (let x = 0; x < W; x++) {
        if (parts.data[py * parts.w + Math.min(parts.w - 1, Math.floor((x * parts.w) / W))]) maskBin[y * W + x] = 1;
      }
    }
  }

  // +7 px at 768px (~14-17px at full 2K) cleanly erases wispy flyaway hair strands around the crown
  const dil = holeAround(maskBin, W, H, 7);

  if (await gpuReady()) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = fullW;
      canvas.height = fullH;
      canvas.getContext("2d")!.drawImage(img, 0, 0, fullW, fullH);
      const lama = lamaOn(canvas, dil, W, H, true, signal);
      for (let i = 0; i < lama.squares; i++) await lama.fill(i, onStage);
      return { canvas, whole: true, backend: "webgpu", ms: Math.round(performance.now() - t0) };
    } catch (e) {
      if (signal?.aborted) throw e;
      console.warn("[retouch] LaMa on the graphics chip unavailable, filling with MI-GAN on the processor:", e);
    }
  }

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

  const out = await runModel({
    lane: MIGAN.path,
    mb: MIGAN.mb,
    signal,
    url: `${storageBase()}/${MIGAN.path}`,
    size: MIGAN.size,
    inputs: [
      { type: "uint8", data: imgData, dims: [1, 3, H, W] },
      { type: "uint8", data: maskData, dims: [1, 1, H, W] },
    ],
    onStage: (st) => onStage?.(stageOf(st)),
  });
  const outData = out.data as Uint8Array;
  const outH = out.dims[2] ?? H;
  const outW = out.dims[3] ?? W;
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

  const ms = Math.round(performance.now() - t0);
  if (smallDevice()) return { canvas: bgCleanCanvas, whole: false, backend: "wasm", ms, sharpen: null };
  const lama = lamaOn(bgCleanCanvas, dil, W, H, false, signal);
  const wanted = (field: Field) => squaresFor(uncovered(dil, W, H, field, alpha, maskW, maskH), W, H, lama.boxes, lama.done);
  return { canvas: bgCleanCanvas, whole: false, backend: "wasm", ms, sharpen: { wanted, fill: lama.fill } };
}

/** LaMa over a plate: the hole (1 = fill, w × h) filled square by square at the picture's full size, everything else stays
 *  as it is. A square leaves its cut edges to the neighbour that covers them, and the neighbour reads this one's fill. */
function lamaOn(plate: HTMLCanvasElement, hole: Uint8Array, w: number, h: number, onGpu: boolean, signal?: AbortSignal) {
  const fullW = plate.width;
  const fullH = plate.height;
  const pctx = plate.getContext("2d")!;
  pctx.imageSmoothingQuality = "high";
  const box = boxOf(hole, w, h);
  const kx = fullW / w;
  const ky = fullH / h;
  const N = LAMA.side;
  const tiles = box ? fillTiles({ x0: box.x0 * kx, y0: box.y0 * ky, x1: box.x1 * kx, y1: box.y1 * ky }, fullW, fullH) : [];
  const pastes = tiles.map((t) => pasteBox(t, tiles, fullW, fullH));
  const done = new Set<number>();

  // what is still to fill, at the hole's size
  const left = document.createElement("canvas");
  left.width = w;
  left.height = h;
  const lctx = left.getContext("2d")!;
  const lImg = lctx.createImageData(w, h);
  for (let i = 0; i < hole.length; i++) lImg.data[i * 4 + 3] = hole[i] ? 255 : 0;
  lctx.putImageData(lImg, 0, 0);

  const n = N * N;
  const fill = async (at: number, onStage?: (s: AiPlateStage) => void): Promise<void> => {
    const t = tiles[at];
    if (done.has(at)) return;
    const cut = document.createElement("canvas");
    cut.width = N;
    cut.height = N;
    const cctx = cut.getContext("2d", { willReadFrequently: true })!;
    cctx.imageSmoothingQuality = "high";
    cctx.drawImage(left, t.x / kx, t.y / ky, t.side / kx, t.side / ky, 0, 0, N, N);
    const m = cctx.getImageData(0, 0, N, N).data;
    const mask = new Float32Array(n);
    let any = 0;
    for (let i = 0; i < n; i++) {
      if (m[i * 4 + 3] <= 40) continue;
      mask[i] = 1;
      any++;
    }
    if (!any) return void done.add(at);
    cctx.clearRect(0, 0, N, N);
    cctx.drawImage(plate, t.x, t.y, t.side, t.side, 0, 0, N, N);
    const px = cctx.getImageData(0, 0, N, N);
    const image = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) {
      image[i] = px.data[i * 4] / 255;
      image[n + i] = px.data[i * 4 + 1] / 255;
      image[2 * n + i] = px.data[i * 4 + 2] / 255;
    }
    const keep = mask.slice();
    const out = await runModel({
      lane: LAMA.path,
      onGpu,
      mb: onGpu ? LAMA.mb.gpu : LAMA.mb.cpu,
      signal,
      url: `${storageBase()}/${LAMA.path}`,
      size: LAMA.size,
      inputs: [
        { type: "float32", data: image, dims: [1, 3, N, N] },
        { type: "float32", data: mask, dims: [1, 1, N, N] },
      ],
      onStage: (st) => onStage?.(stageOf(st)),
      limitMs: onGpu ? 20_000 : undefined,
    });
    // paste the fill where the hole is, 1 px over its edge (there it is the picture itself)
    const o = out.data as Float32Array;
    const b = pastes[at];
    const k = N / t.side;
    const x0 = Math.round((b.x0 - t.x) * k);
    const x1 = Math.round((b.x1 - t.x) * k);
    const y0 = Math.round((b.y0 - t.y) * k);
    const y1 = Math.round((b.y1 - t.y) * k);
    const on = cctx.createImageData(N, N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        const q = i * 4;
        px.data[q] = o[i];
        px.data[q + 1] = o[n + i];
        px.data[q + 2] = o[2 * n + i];
        px.data[q + 3] = 255;
        if (y >= y0 && y < y1 && x >= x0 && x < x1 && (keep[i] || (x > 0 && keep[i - 1]) || (x < N - 1 && keep[i + 1]) || (y > 0 && keep[i - N]) || (y < N - 1 && keep[i + N]))) {
          on.data[q + 3] = 255;
        }
      }
    }
    // enlarged first, cut out after: enlarging a cut-out overshoots along its edge, a bright line on a white wall
    const big = document.createElement("canvas");
    big.width = Math.round(t.side);
    big.height = Math.round(t.side);
    const gctx = big.getContext("2d")!;
    gctx.imageSmoothingQuality = "high";
    cctx.putImageData(px, 0, 0);
    gctx.drawImage(cut, 0, 0, big.width, big.height);
    cctx.putImageData(on, 0, 0);
    gctx.imageSmoothingQuality = "low";
    gctx.globalCompositeOperation = "destination-in";
    gctx.drawImage(cut, 0, 0, big.width, big.height);
    pctx.drawImage(big, t.x, t.y, t.side, t.side);
    lctx.globalCompositeOperation = "destination-out";
    lctx.drawImage(cut, 0, 0, N, N, t.x / kx, t.y / ky, t.side / kx, t.side / ky);
    done.add(at);
  };
  /** the squares' places at the hole's size */
  const boxes = pastes.map((b) => ({ x0: b.x0 / kx, y0: b.y0 / ky, x1: b.x1 / kx, y1: b.y1 / ky }));
  return { squares: tiles.length, boxes, done: done as ReadonlySet<number>, fill };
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
