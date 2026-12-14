// The system workflow "Describe & generate" (DG1, 2026-12-03 — the owner: "basically text to image, but with original
// image from trending or saved, that is gonna be described … describe the image and generate the image using the
// references"): one original picture and the character's references the user picked → a completely NEW picture of her.
// No depth map, no cut-out, no mask: Gemini 4 Neon describes the original with a pickable instructions template (the
// Meta prompt's Instructions, MP2) and its answer IS the prompt; Seedream 5.5 Edit gets her references alone (the
// original never goes to Seedream) and that prompt. Its recipe is src/lib/recipes/describeGenerate.ts.
// The step keys are Character swap's (describe · paragraph · swapPrompt · swaps · swapCheck) on purpose: the Studio
// reads a try of either with the same reader (lib/studio/characterSwap.ts swapTryOf), and "Generate again" reuses the
// same inputs (`paragraph`, `prompt`, `refs`) the same way — the steps they stand for are skipped, nothing paid runs twice.
import { SWAP_MODEL } from "@/lib/characterSwap/definition";
import { MODELS } from "@/lib/llm-models";
import type { StepSpec, WorkflowDefinition } from "@/lib/workflows/types";

export const DESCRIBE_SLUG = "describe-generate";
export const DESCRIBE_VERSION = 1;
/** the describe step's default reader (DG12: Gemini 3.8 Flash; Character swap's stays the picture reader) */
export const DESCRIBE_NEON = MODELS.describer;
export const DESCRIBE_MODEL = SWAP_MODEL;
/** tries per press (Seedream once per try; Neon once) */
export const DESCRIBE_MAX_TAKES = 4;
/** her references Seedream is sent at most (Image 1 … 8) */
export const DESCRIBE_MAX_REFS = 8;

const RETRY = { on: "transient", times: 1 } as const;
const code = "// runs in src/lib/recipes/describeGenerate.ts";
const script = (key: string, title: string, inputs: string[], outputs: string[]): StepSpec => ({
  key, kind: "script", title,
  with: {
    code,
    ports: {
      inputs: inputs.map((k) => ({ key: k, type: "any", optional: true })),
      outputs: outputs.map((k) => ({ key: k, type: "any" })),
    },
  },
});

export const definition: WorkflowDefinition = {
  name: "Describe & generate",
  slug: DESCRIBE_SLUG,
  version: DESCRIBE_VERSION,
  description: "One original picture and her picked references → a new picture of her: DeepSeek describes the original with the template's instructions, Seedream 5.5 Edit makes it from her references and that prompt.",
  inputs: [
    { key: "place", type: "image", widget: "upload", label: "The original to describe", required: true, note: "DeepSeek sees it; Seedream never does" },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    { key: "refs", type: "list", item: "image", widget: "refs-grid", minItems: 1, maxItems: DESCRIBE_MAX_REFS + 1, label: "Her references", required: true, note: "sent to Seedream in order: Image 1, 2 … (DG4: the clothing last, when given)" },
    { key: "refLabels", type: "list", item: "text", widget: "json", maxItems: DESCRIBE_MAX_REFS + 1, label: "Her references' names", required: false },
    { key: "system", type: "text", widget: "textarea", label: "Instructions", required: true, maxLength: 30000, note: "the template: what Neon is told" },
    { key: "ask", type: "text", widget: "textarea", label: "Ask", required: true, maxLength: 4000, note: "the short request sent with the picture" },
    { key: "neonRefs", type: "boolean", widget: "checkbox", label: "DeepSeek also sees her references", required: false, default: false, note: "DG3: after the original, in order" },
    { key: "neonClothing", type: "boolean", widget: "checkbox", label: "The reader also sees the clothing", required: false, default: true, note: "DG9: off = only the image model gets the outfit" },
    { key: "reader", type: "text", widget: "text", label: "Describe model", required: false, maxLength: 120, note: "DG7: any OpenRouter model that sees pictures; empty = the default" },
    { key: "maker", type: "text", widget: "text", label: "Generation model", required: false, maxLength: 160, note: "DG7: a picture model that takes her pictures; empty = Seedream 5.5 Edit" },
    { key: "makerName", type: "text", widget: "text", label: "Its name", required: false, maxLength: 120, note: "DG13: the model's own name, for the try's lines" },
    { key: "makerSpec", type: "text", widget: "text", label: "Its fields", required: false, maxLength: 80, note: "DG7c: images field|max|wh or ratio, read from its schema" },
    { key: "clothing", type: "image", widget: "upload", label: "Clothing", required: false, note: "DG4: the outfit she wears instead of the original's; Neon sees it last, Seedream gets it as the last reference" },
    { key: "templateName", type: "text", widget: "text", label: "Template", required: false, maxLength: 120 },
    { key: "size", type: "text", widget: "text", label: "Size", required: true, note: "Seedream / GPT Image: W*H of its sizes; Nano Banana / Grok: ratio@resolution (DG7)" },
    { key: "takes", type: "number", widget: "number", label: "Tries", min: 1, max: DESCRIBE_MAX_TAKES, default: 1 },
    { key: "paragraph", type: "text", widget: "textarea", label: "The described prompt to reuse", required: false, maxLength: 12000 },
    { key: "prompt", type: "text", widget: "textarea", label: "The prompt, as written", required: false, maxLength: 12000 },
  ],
  steps: [
    {
      key: "describe", kind: "llm", title: "The picture reader describes the original",
      with: {
        model: DESCRIBE_NEON,  // the default: the run calls $inputs.reader (DG7), one of PICTURE_READERS
        system: "The template's instructions ($inputs.system)",
        parts: [{ file: "$inputs.place", kind: "image" }, { text: "The ask ($inputs.ask)" }],
        max_tokens: 12000,
      },
      retry: RETRY, timeoutS: 300,
    },
    script("paragraph", "Meta prompt", ["text", "given", "prompt"], ["paragraph", "from"]),
    script("swapPrompt", "The prompt", ["paragraph", "prompt", "takes"], ["prompt", "takes"]),
    // a refused or failed take is left out (null); the run fails only when every take did (swapCheck)
    { key: "swaps", kind: "model", title: "Seedream 5.5 Edit", map: "$steps.swapPrompt.outputs.takes", concurrency: DESCRIBE_MAX_TAKES, with: { model: DESCRIBE_MODEL }, retry: RETRY, timeoutS: 1800, onError: "skip" },
    script("swapCheck", "The tries that came back", ["urls", "errors"], ["urls", "count"]),
  ],
  outputs: [
    { key: "swaps", from: "$steps.swapCheck.outputs.urls" },
  ],
};
