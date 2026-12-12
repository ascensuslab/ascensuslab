// RS1 (2026-12-08, Adam) · the system workflow "Raw sort": one new Raw picture → does it show a person, or the clothes
// alone (a product photo, a flat-lay, a ghost mannequin)? A product is filed in Clean instead of Raw, by the server
// (src/lib/rawSortServer.ts fileRawSortRun — the minute tick), never sent through « Clean outfits ».
// Its recipe is src/lib/recipes/rawSort.ts; the rules are decide.ts (pure); the prompt is words.ts. The outline only
// shows the steps (History hides these runs): every field is the recipe's.
import { MODELS } from "@/lib/llm-models";
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { SORT_FORMAT, SORT_PHOTO_LABEL, SORT_SYSTEM } from "./words";

export const RAW_SORT_SLUG = "raw-sort";
export const RAW_SORT_VERSION = 1;
/** the reader's call: one more try on a transient failure */
export const RAW_SORT_TIMEOUT_S = 120;

export const definition: WorkflowDefinition = {
  name: "Raw sort",
  slug: RAW_SORT_SLUG,
  version: RAW_SORT_VERSION,
  description: "One new Raw picture → Gemini 3.8 Flash says whether a person shows or the clothes alone; a product picture (clothes alone) is filed in Clean instead of Raw.",
  inputs: [{ key: "photo", type: "image", widget: "upload", label: "The picture", required: true }],
  steps: [
    {
      key: "read", kind: "llm", title: "Gemini reads the picture (a person, or the clothes alone)",
      with: { model: MODELS.rawSortReader, system: SORT_SYSTEM, parts: [{ text: SORT_PHOTO_LABEL }, { file: "$inputs.photo", kind: "image" }], response_format: SORT_FORMAT },
      retry: { on: "transient", times: 1 }, timeoutS: RAW_SORT_TIMEOUT_S, onError: "skip",
    },
    {
      key: "decide", kind: "script", title: "Product or not",
      with: {
        code: "// runs in src/lib/recipes/rawSort.ts",
        ports: { inputs: [{ key: "answer", type: "any", optional: true }], outputs: [{ key: "sort", type: "any" }, { key: "product", type: "any" }] },
      },
    },
  ],
  outputs: [
    { key: "sort", from: "$steps.decide.outputs.sort" },
    { key: "product", from: "$steps.decide.outputs.product" },
  ],
};
