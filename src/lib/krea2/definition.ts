// The system workflow "Krea 2" (K2, 2026-12-06): one original photo + her character reference (for hair/figure)
// -> OpenRouter Qwen3.8 Flash writes the prompt off-GPU -> RunPod RTX 5090 Krea 2 i2i worker runs Template B with
// her character's dynamic Hugging Face LoRAs (and any extra chained LoRAs).
// Step keys mirror Character swap / Describe & generate (describe · paragraph · swapPrompt · swaps · swapCheck) so
// Studio's SwapTry, stop-before-generating, live RunPod progress bar, and Generate again all work seamlessly.

import { KREA2_READER_DEFAULT } from "@/lib/krea2/template";
import type { StepSpec, WorkflowDefinition } from "@/lib/workflows/types";

export const KREA2_SLUG = "krea2-i2i";
export const KREA2_VERSION = 1;
export const KREA2_MAX_TAKES = 4;

const RETRY = { on: "transient", times: 1 } as const;
const code = "// runs in src/lib/recipes/krea2.ts";
const script = (key: string, title: string, inputs: string[], outputs: string[]): StepSpec => ({
  key,
  kind: "script",
  title,
  with: {
    code,
    ports: {
      inputs: inputs.map((k) => ({ key: k, type: "any", optional: true })),
      outputs: outputs.map((k) => ({ key: k, type: "any" })),
    },
  },
});

export const definition: WorkflowDefinition = {
  name: "Krea 2",
  slug: KREA2_SLUG,
  version: KREA2_VERSION,
  description:
    "Self-hosted Krea 2 raw bf16 i2i on RunPod RTX 5090: OpenRouter Qwen3.8 Flash describes the photo with her hair/figure reference off-GPU, then Krea 2 i2i runs with her dynamic Hugging Face LoRA chain.",
  inputs: [
    { key: "place", type: "image", widget: "upload", label: "Photo to recreate", required: true },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    { key: "charRef", type: "image", widget: "upload", label: "Character reference (hair + figure)", required: false },
    { key: "trigger", type: "text", widget: "text", label: "Trigger word", required: false, maxLength: 120 },
    { key: "loras", type: "json", widget: "json", label: "Hugging Face LoRAs", required: false },
    { key: "reader", type: "text", widget: "text", label: "Describe model", required: false, maxLength: 120 },
    { key: "system", type: "text", widget: "textarea", label: "Meta prompt", required: false, maxLength: 30000 },
    { key: "denoise", type: "number", widget: "number", label: "Denoise", min: 0.1, max: 1, default: 0.67 },
    { key: "steps", type: "number", widget: "number", label: "Steps", min: 4, max: 60, default: 20 },
    { key: "cfg", type: "number", widget: "number", label: "CFG", min: 0.5, max: 10, default: 1.2 },
    { key: "megapixels", type: "number", widget: "number", label: "Megapixels", min: 0.25, max: 2.5, default: 1.4 },
    { key: "takes", type: "number", widget: "number", label: "Tries", min: 1, max: KREA2_MAX_TAKES, default: 1 },
    { key: "paragraph", type: "text", widget: "textarea", label: "Described prompt to reuse", required: false, maxLength: 12000 },
    { key: "prompt", type: "text", widget: "textarea", label: "Manual / finished prompt", required: false, maxLength: 20000 },
  ],
  steps: [
    {
      key: "describe",
      kind: "llm",
      title: "Qwen3.8 Flash writes the Krea 2 prompt",
      with: {
        model: KREA2_READER_DEFAULT,
        parts: [{ file: "$inputs.place", kind: "image" }],
        max_tokens: 16384,
      },
      retry: RETRY,
      timeoutS: 300,
    },
    script("paragraph", "Meta prompt", ["text", "given", "prompt"], ["paragraph", "from"]),
    script("swapPrompt", "The prompt", ["paragraph", "prompt", "trigger", "takes"], ["prompt", "takes"]),
    {
      key: "swaps",
      kind: "gpu",
      title: "Krea 2 i2i (RunPod RTX 5090)",
      map: "$steps.swapPrompt.outputs.takes",
      concurrency: KREA2_MAX_TAKES,
      with: {
        worker: "krea2",
        photo: "$inputs.place",
        prompt: "$steps.swapPrompt.outputs.prompt",
      },
      retry: RETRY,
      timeoutS: 5400,
      onError: "skip",
    },
    script("swapCheck", "The tries that came back", ["urls", "errors"], ["urls", "count"]),
  ],
  outputs: [{ key: "swaps", from: "$steps.swapCheck.outputs.urls" }],
};
