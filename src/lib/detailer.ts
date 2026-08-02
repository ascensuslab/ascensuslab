import type { DetailerBody } from "@/lib/workflow";
import { HF_LORA_RE, HF_LORA_URL_ERROR } from "@/lib/hf-lora";
import { KSAMPLER_SAMPLERS, KSAMPLER_SCHEDULERS, LORAS } from "@/lib/options";

// Face-detailer validation, shared by /api/generate (per-run), /api/templates
// (the stored jsonb block) and /api/bulk/* (snapshot re-validation). Every
// field optional, but present values must be sane. The LoRA is a baked
// filename OR an HF URL, mirroring the faceswap extra-LoRA rules.

export function validateDetailer(d: DetailerBody): string | null {
  const bad = (msg: string) => `detailer: ${msg}`;
  if (d.steps != null && (!Number.isInteger(d.steps) || d.steps < 1 || d.steps > 30))
    return bad("steps must be an integer 1–30");
  if (d.cfg != null && (!Number.isFinite(d.cfg) || d.cfg < 0 || d.cfg > 30))
    return bad("cfg must be 0–30");
  if (d.denoise != null && (!Number.isFinite(d.denoise) || d.denoise < 0.05 || d.denoise > 1))
    return bad("denoise must be 0.05–1");
  if (d.sampler && !KSAMPLER_SAMPLERS.includes(d.sampler)) return bad("unknown sampler");
  if (d.scheduler && !KSAMPLER_SCHEDULERS.includes(d.scheduler)) return bad("unknown scheduler");
  if (d.expand != null && (!Number.isFinite(d.expand) || d.expand < 0 || d.expand > 128))
    return bad("mask expand must be 0–128");
  if (d.blurRadius != null && (!Number.isFinite(d.blurRadius) || d.blurRadius < 0 || d.blurRadius > 64))
    return bad("blur radius must be 0–64");
  if (d.threshold != null && (!Number.isFinite(d.threshold) || d.threshold < 0 || d.threshold > 1))
    return bad("detect threshold must be 0–1");
  if (d.megapixels != null && (!Number.isFinite(d.megapixels) || d.megapixels < 0.25 || d.megapixels > 16))
    return bad("megapixels must be 0.25–16");
  if (d.loraStrength != null && (!Number.isFinite(d.loraStrength) || Math.abs(d.loraStrength) > 3))
    return bad("LoRA strength must be between -3 and 3");
  if (d.loraUrl && d.loraName) return bad("pass a baked LoRA name OR an HF URL, not both");
  if (d.loraUrl && !HF_LORA_RE.test(d.loraUrl.trim())) return bad(HF_LORA_URL_ERROR);
  if (d.loraName && !(LORAS as readonly string[]).includes(d.loraName.trim()))
    return bad("loraName is not a baked LoRA");
  return null;
}

// What a STORED detailer block may contain (template jsonb / batch snapshot):
// known keys only, and never a seed — seeds are per-run, resolved at submit.
const STORED_KEYS = [
  "prompt",
  "loraName",
  "loraUrl",
  "loraStrength",
  "noLora",
  "steps",
  "cfg",
  "denoise",
  "sampler",
  "scheduler",
  "expand",
  "blurRadius",
  "threshold",
  "megapixels",
] as const;

export type StoredDetailer = Omit<DetailerBody, "seed">;

export function sanitizeDetailer(input: unknown): StoredDetailer | { error: string } {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { error: "detailer must be an object" };
  }
  const src = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of STORED_KEYS) {
    if (src[k] !== undefined && src[k] !== null && src[k] !== "") out[k] = src[k];
  }
  const d = out as StoredDetailer;
  if (d.prompt != null && typeof d.prompt !== "string") return { error: "detailer: bad prompt" };
  if (d.noLora != null && typeof d.noLora !== "boolean") return { error: "detailer: bad noLora" };
  for (const k of ["loraName", "loraUrl", "sampler", "scheduler"] as const) {
    if (d[k] != null && typeof d[k] !== "string") return { error: `detailer: bad ${k}` };
  }
  for (const k of [
    "loraStrength",
    "steps",
    "cfg",
    "denoise",
    "expand",
    "blurRadius",
    "threshold",
    "megapixels",
  ] as const) {
    if (d[k] != null && typeof d[k] !== "number") return { error: `detailer: bad ${k}` };
  }
  const err = validateDetailer(d);
  if (err) return { error: err };
  return d;
}
