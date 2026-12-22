/**
 * Her body-part map for the photo editor (BP2, 2026-12-21): two human parsers, off the page's own thread (modelWorker.ts), merged.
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
 * Both models on our own storage (`vendor/edit-v2/`), each twice (SP1, 2026-12-22):
 * - for the graphics chip: `fashn-human-parser-fp16-w8.onnx` (sha256 2e18f026…) and `schp-pascal-7-fp16-w8.onnx` (sha256
 *   a2d3db35…), half precision with the weights packed as int8 per channel and unpacked once when the session is made, so
 *   the download is no bigger than the INT8 files (scripts/ops/edit-models/ makes them; labels 99.9 % or more the same
 *   as full precision). The INT8 files give wrong labels on WebGPU: never send them there.
 * - for the processor: `schp-pascal-7-int8.onnx` (sha256 66b12766…) and `fashn-human-parser-int8.onnx` (sha256 83838094…),
 *   = HF's files, ~4–5 s each on one thread, in two workers at once.
 * Once per picture, as the picture opens (on a phone: the first time Head, Breasts, Arms, Waist, Butt / Hips or Thighs
 * moves).
 *
 * Tensor contracts: SCHP pixel_values float32 [1, 3, 512, 512], RGB 0..1 normalised with its BGR-trained constants (mean
 * 0.406 0.456 0.485, std 0.225 0.224 0.229 for R G B), the whole picture fitted in and padded with the mean colour (the
 * original repo's whole-image transform), logits [1, 7, 512, 512]. FASHN pixel_values float32 [1, 3, 576, 384] (H × W),
 * the picture resized to it, ImageNet mean / std, logits [1, 18, 144, 96].
 */

import { newCanvas } from "./canvas";
import { storageBase } from "@/lib/brand";
import { gpuReady, giveUpGpu, modelsKept, runModel } from "./modelWorker";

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

/** mb = what its worker holds at most while it runs, measured (SF1); on the chip the chip's own memory with it */
type ModelFile = { path: string; size: number; mb: number };
type ModelSpec = {
  /** the processor's file (INT8) and the graphics chip's (half precision, its weights packed as int8: same size), bytes */
  cpu: ModelFile;
  gpu: ModelFile;
  /** the model's input [H, W] */
  inH: number;
  inW: number;
  mean: readonly [number, number, number];
  std: readonly [number, number, number];
  /** pad (whole picture fitted in, SCHP) or stretch (resized to the input, FASHN) */
  fit: "pad" | "stretch";
};

const SCHP: ModelSpec = {
  cpu: { path: "vendor/edit-v2/schp-pascal-7-int8.onnx", size: 69_148_800, mb: 290 },
  gpu: { path: "vendor/edit-v2/schp-pascal-7-fp16-w8.onnx", size: 68_497_537, mb: 1450 },
  inH: 512,
  inW: 512,
  mean: [0.406, 0.456, 0.485],
  std: [0.225, 0.224, 0.229],
  fit: "pad",
};
const FASHN_SPEC: ModelSpec = {
  cpu: { path: "vendor/edit-v2/fashn-human-parser-int8.onnx", size: 66_817_583, mb: 480 },
  gpu: { path: "vendor/edit-v2/fashn-human-parser-fp16-w8.onnx", size: 66_563_030, mb: 1450 },
  inH: 576,
  inW: 384,
  mean: [0.485, 0.456, 0.406],
  std: [0.229, 0.224, 0.225],
  fit: "stretch",
};

const urlOf = (f: { path: string }) => `${storageBase()}/${f.path}`;

async function runParser(spec: ModelSpec, onGpu: boolean, img: HTMLImageElement | HTMLCanvasElement, W: number, H: number, outW: number, outH: number, signal?: AbortSignal): Promise<PartMap> {
  // the model's input, drawn here (the worker has no DOM)
  const c = newCanvas();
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
  // the logits come at the input's size (SCHP) or a quarter of it (FASHN): the worker reads her part per pixel over the roi
  const scale = spec.fit === "pad" ? 1 : 0.25;
  const file = onGpu ? spec.gpu : spec.cpu;
  const out = await runModel({
    lane: file.path,
    onGpu,
    mb: file.mb,
    signal,
    url: urlOf(file),
    size: file.size,
    inputs: [{ type: "float32", data: input, dims: [1, 3, spec.inH, spec.inW] }],
    read: { roi: roi.map((v) => v * scale) as [number, number, number, number], outW, outH },
    // about 0.2 s on a Mac's chip, a few seconds the first time (it compiles); past this it is stuck
    limitMs: onGpu ? 20_000 : undefined,
  });
  return { w: outW, h: outH, data: out.data as Uint8Array };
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

/** the connected patches of one part: their pixels, the part most of their border lies on, whether they reach the picture's
 *  edge, and the share of their border on the background */
export function islands(data: Uint8Array, w: number, h: number, part: number): { pixels: number[]; around: number; edge: boolean; open: number }[] {
  const seen = new Uint8Array(data.length);
  const out: { pixels: number[]; around: number; edge: boolean; open: number }[] = [];
  for (let i0 = 0; i0 < data.length; i0++) {
    if (seen[i0] || data[i0] !== part) continue;
    const pixels = [i0];
    const border = new Map<number, number>();
    let edge = false;
    let all = 0;
    seen[i0] = 1;
    for (let k = 0; k < pixels.length; k++) {
      const i = pixels[k];
      const x = i % w;
      if (x === 0 || x === w - 1 || i < w || i >= data.length - w) edge = true;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= data.length) continue;
        if (data[j] !== part) {
          border.set(data[j], (border.get(data[j]) ?? 0) + 1);
          all++;
        } else if (!seen[j]) {
          seen[j] = 1;
          pixels.push(j);
        }
      }
    }
    const around = [...border].filter(([p]) => p !== PART.background).sort((p, q) => q[1] - p[1])[0]?.[0] ?? PART.background;
    out.push({ pixels, around, edge, open: all ? (border.get(PART.background) ?? 0) / all : 0 });
  }
  return out;
}

/**
 * A patch of head or leg that lies loose inside her, away from the part it belongs to, is a misreading (DV1: a "lower leg"
 * in the middle of a thigh, a "head" on a bikini): it takes the part around it. Arms are left alone: a hand on her belly
 * is a loose patch too.
 */
export function dropLoosePatches(map: PartMap): PartMap {
  const { w, h } = map;
  const data = new Uint8Array(map.data);
  let her = 0;
  for (const p of data) if (p !== PART.background) her++;
  for (const part of [PART.head, PART.upperLeg, PART.lowerLeg]) {
    const found = islands(data, w, h, part).sort((a, b) => b.pixels.length - a.pixels.length);
    for (const c of found.slice(1)) {
      const speck = c.pixels.length < her * 0.005;
      if (c.edge || c.open > (speck ? 0.6 : 0.05) || c.pixels.length > her * 0.05 || c.around === PART.background) continue;
      for (const i of c.pixels) data[i] = c.around;
    }
  }
  return { w, h, data };
}

/** Can the map start with the picture? Yes when the chip runs it and its files are already here: then it costs nothing
 *  that the opening waits for. */
export async function partMapAtHand(): Promise<boolean> {
  return (await gpuReady()) && modelsKept([urlOf(FASHN_SPEC.gpu), urlOf(SCHP.gpu)]);
}

/**
 * Her body-part map (the picture's own aspect, long side 512, SCHP's ids). null = neither model available.
 * On the graphics chip when there is one, else on the processor (two workers side by side). `fits` = does this map lie on
 * her (the hook compares it with her matte)? A chip whose driver gets the numbers wrong is not asked again. `signal`
 * stops it when the picture is left.
 */
export async function segmentBodyParts(img: HTMLImageElement | HTMLCanvasElement, fits?: (map: PartMap) => boolean | Promise<boolean>, signal?: AbortSignal): Promise<PartMap | null> {
  const W = "naturalWidth" in img ? img.naturalWidth : img.width;
  const H = "naturalHeight" in img ? img.naturalHeight : img.height;
  if (!W || !H) return null;
  const s = MAP_SIDE / Math.max(W, H);
  const outW = Math.max(1, Math.round(W * s));
  const outH = Math.max(1, Math.round(H * s));
  const soft = (p: Promise<PartMap>, name: string) =>
    p.catch((e) => {
      if (!signal?.aborted) console.warn(`[retouch] ${name} part map unavailable:`, e);
      return null;
    });
  const both = async (onGpu: boolean) => {
    const [schp, fashn] = await Promise.all([
      soft(runParser(SCHP, onGpu, img, W, H, outW, outH, signal), "SCHP"),
      soft(runParser(FASHN_SPEC, onGpu, img, W, H, outW, outH, signal), "FASHN"),
    ]);
    const map = mergePartMaps(schp, fashn);
    return { map: map && dropLoosePatches(map), whole: Boolean(schp && fashn) };
  };
  try {
    if (await gpuReady()) {
      const { map, whole } = await both(true);
      if (signal?.aborted) return null;
      if (map && whole && (!fits || (await fits(map)))) return map;
      console.warn("[retouch] the graphics chip's part map can't be used, reading it on the processor");
      giveUpGpu();
    }
    return (await both(false)).map;
  } catch (e) {
    console.warn("[retouch] body-part map unavailable, keeping the pose zones:", e);
    return null;
  }
}

/** Does the map lie on her? Its overlap with her matte (both at the map's size): 1 = the same outline. */
export function mapOnMatte(map: PartMap, alpha: Float32Array, maskW: number, maskH: number): number {
  let both = 0;
  let any = 0;
  for (let y = 0; y < map.h; y++) {
    const my = Math.min(maskH - 1, Math.floor(((y + 0.5) * maskH) / map.h));
    for (let x = 0; x < map.w; x++) {
      const a = alpha[my * maskW + Math.min(maskW - 1, Math.floor(((x + 0.5) * maskW) / map.w))] > 0.5;
      const p = map.data[y * map.w + x] !== PART.background;
      if (a && p) both++;
      if (a || p) any++;
    }
  }
  return any ? both / any : 1;
}
