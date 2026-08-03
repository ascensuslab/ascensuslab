import spec from "@/lib/faceswap-schema.json";
import { buildNestedParams, checkParamValue, type ParamSpec } from "@/lib/param-spec";

// The faceswap parameter surface (Phase N). The spec is GENERATED from the
// worker's node_schema.json (comfyui-test-bench: `list_params krea_faceswap
// --json`, slimmed). Validation runs through the shared param-spec engine.
// Regenerate src/lib/faceswap-schema.json whenever the worker graph changes.

export type FaceswapParamSpec = ParamSpec;

export const FACESWAP_SPEC = spec as FaceswapParamSpec[];

// Curated surface (Daniel, 2026-07-28): prompt, seed, the full sampler, mask
// expand, resize megapixels. Everything else stays at the graph's tuned value
// and is rejected server-side — nothing unvetted reaches a worker.
export const FACESWAP_ALLOWED = new Set([
  "prompt",
  "seed",
  "sampler.steps",
  "sampler.cfg",
  "sampler.denoise",
  "sampler.sampler_name",
  "sampler.scheduler",
  "mask.expand",
  "resize.megapixels",
]);

export const FACESWAP_BLOCKED = new Set(
  FACESWAP_SPEC.filter((p) => !FACESWAP_ALLOWED.has(p.param)).map((p) => p.param),
);

export const FACESWAP_EDITABLE = FACESWAP_SPEC.filter((p) => FACESWAP_ALLOWED.has(p.param));

export const checkFaceswapValue = checkParamValue;

export function buildFaceswapParams(overrides: Record<string, unknown>) {
  return buildNestedParams(FACESWAP_SPEC, FACESWAP_BLOCKED, overrides);
}

// Moved here from the retired FaceswapPanel at the R4 flip — the studio's
// Faceswap tab state shapes.
export type FaceswapCharacter = {
  lora: string; // HF .safetensors URL ("" = no character LoRA)
  strength: number;
  trigger: string;
  charId: string | null; // selected template id, null = manual
};

// Extra LoRAs chained between turbo and the character (worker supports any
// count). name = a baked krea/ LoRA or a custom HF URL.
export type FswExtraLora = {
  id: string;
  name: string;
  strength: number;
};
