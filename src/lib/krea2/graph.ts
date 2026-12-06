// Krea 2 i2i ComfyUI graph builder — PURE (no Node built-ins, no I/O).
// Patches src/lib/krea2/krea2_i2i.json (Template B, manual prompt) with the photo URL, prompt, seed,
// sampler/scale overrides, and dynamically chained Hugging Face LoRAs at anchor node "11".

import { checkKrea2Loras, type Krea2Lora } from "@/lib/krea2/loras";
import templateJson from "./krea2_i2i.json";

export const KREA2_DEFAULTS = {
  denoise: 0.67,
  steps: 20,
  cfg: 1.2,
  megapixels: 1.4,
  batch: 1,
} as const;

export const KREA2_LIMITS = {
  steps: { min: 4, max: 60 },
  denoise: { min: 0.1, max: 1.0 },
  cfg: { min: 0.5, max: 10 },
  megapixels: { min: 0.25, max: 2.5 },
} as const;

/** Estimated GPU cost on RunPod RTX 5090 (≈ $0.00076/s, ~40s warm for 20 steps -> ≈ $0.030). Pure. */
export function estKrea2Usd(steps: number = KREA2_DEFAULTS.steps): number {
  const s = Number.isFinite(steps) && steps > 0 ? steps : KREA2_DEFAULTS.steps;
  return Math.round((0.007 + 0.023 * (s / KREA2_DEFAULTS.steps)) * 1e6) / 1e6;
}

export class Krea2GraphError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Krea2GraphError";
  }
}

export type Krea2GraphInput = {
  photoUrl: string;
  prompt: string;
  negativePrompt?: string;
  loras: readonly Krea2Lora[];
  seed: number;
  grainSeed?: number;
  denoise?: number;
  steps?: number;
  cfg?: number;
  megapixels?: number;
};

type ComfyNode = {
  inputs: Record<string, unknown>;
  class_type: string;
  _meta?: Record<string, unknown>;
};

const inRange = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;

/** Build a patched ComfyUI API workflow JSON for krea2-worker:v2. */
export function buildKrea2Graph(inp: Krea2GraphInput): Record<string, unknown> {
  const photo = typeof inp.photoUrl === "string" ? inp.photoUrl.trim() : "";
  if (!photo) throw new Krea2GraphError("photo URL is empty");
  const prompt = typeof inp.prompt === "string" ? inp.prompt.trim() : "";
  if (!prompt) throw new Krea2GraphError("prompt is empty");

  const lorasChecked = checkKrea2Loras(inp.loras);
  if (!lorasChecked.ok) throw new Krea2GraphError(lorasChecked.error);
  const loras = lorasChecked.loras;

  const seed = inp.seed;
  if (!Number.isInteger(seed) || seed < 0 || seed > 9007199254740991) {
    throw new Krea2GraphError("seed must be a non-negative integer");
  }
  const grainSeed = inp.grainSeed ?? seed;
  if (!Number.isInteger(grainSeed) || grainSeed < 0 || grainSeed > 9007199254740991) {
    throw new Krea2GraphError("grainSeed must be a non-negative integer");
  }

  const steps = inp.steps ?? KREA2_DEFAULTS.steps;
  if (!Number.isInteger(steps) || !inRange(steps, KREA2_LIMITS.steps.min, KREA2_LIMITS.steps.max)) {
    throw new Krea2GraphError(`steps must be a whole number ${KREA2_LIMITS.steps.min}–${KREA2_LIMITS.steps.max}`);
  }
  const denoise = inp.denoise ?? KREA2_DEFAULTS.denoise;
  if (!inRange(denoise, KREA2_LIMITS.denoise.min, KREA2_LIMITS.denoise.max)) {
    throw new Krea2GraphError(`denoise must be ${KREA2_LIMITS.denoise.min}–${KREA2_LIMITS.denoise.max}`);
  }
  const cfg = inp.cfg ?? KREA2_DEFAULTS.cfg;
  if (!inRange(cfg, KREA2_LIMITS.cfg.min, KREA2_LIMITS.cfg.max)) {
    throw new Krea2GraphError(`cfg must be ${KREA2_LIMITS.cfg.min}–${KREA2_LIMITS.cfg.max}`);
  }
  const megapixels = inp.megapixels ?? KREA2_DEFAULTS.megapixels;
  if (!inRange(megapixels, KREA2_LIMITS.megapixels.min, KREA2_LIMITS.megapixels.max)) {
    throw new Krea2GraphError(`megapixels must be ${KREA2_LIMITS.megapixels.min}–${KREA2_LIMITS.megapixels.max}`);
  }

  const wf = JSON.parse(JSON.stringify(templateJson)) as Record<string, ComfyNode>;

  // Core inputs
  wf["9"].inputs.image = photo;
  wf["2"].inputs.text = prompt;
  if (typeof inp.negativePrompt === "string" && inp.negativePrompt.trim()) {
    wf["5"].inputs.text = inp.negativePrompt.trim();
  }
  wf["8"].inputs.megapixels = megapixels;
  wf["22"].inputs.seed = seed;
  wf["22"].inputs.steps = steps;
  wf["22"].inputs.denoise = denoise;
  wf["22"].inputs.cfg = cfg;
  wf["27"].inputs.seed = grainSeed;

  // Dynamic LoRA chain at anchor node "11" (upstream: ["15", 0] after turbo -> snofs -> bypass; downstream: node "22")
  const upstreamModel = wf["11"].inputs.model as [string, number];
  if (loras.length === 0) {
    delete wf["11"];
    wf["22"].inputs.model = [...upstreamModel];
  } else {
    let prevRef: [string, number] = [...upstreamModel];
    let lastNid = "11";
    for (let i = 0; i < loras.length; i++) {
      const nid = i === 0 ? "11" : `11_chain_${i}`;
      wf[nid] = {
        inputs: {
          lora_name: loras[i].url,
          strength_model: loras[i].strength,
          model: prevRef,
        },
        class_type: "LoraLoaderModelOnly",
        _meta: { title: i === 0 ? "▶ CHARACTER LORA" : `DYNAMIC LORA #${i + 1}` },
      };
      prevRef = [nid, 0];
      lastNid = nid;
    }
    wf["22"].inputs.model = [lastNid, 0];
  }

  return wf;
}
