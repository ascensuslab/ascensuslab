// The Studio's Cut-out tool with SAM 3 (12-02, the owner: "add the sam3d in the cutout engine"): SAM 3 finds what the
// prompt names (by default the character's gender: "woman" / "man", "person" with no character) and gives its mask,
// then the media node's free `maskcut` makes the cut-out from it — transparent, plain white under the transparency. Two
// steps, so it is a small system workflow (its recipe src/lib/recipes/samCutout.ts, its route /api/studio/cutout), not
// the one-model run Bria and Midjourney make.
import { SWAP_SAM } from "@/lib/characterSwap/definition";
import type { WorkflowDefinition } from "@/lib/workflows/types";

export const SAM_CUTOUT_SLUG = "sam-cutout";
/** the Cut-out tool's model id for SAM 3 (the SAM model itself) */
export const SAM_CUTOUT_MODEL = SWAP_SAM;
/** its price, dollars (SAM 3; the maskcut is free) */
export const SAM_CUTOUT_USD = 0.0055;
/** the step whose `url` is the cut-out (the try view reads it, not the mask) */
export const SAM_CUTOUT_STEP = "cut";

const RETRY = { on: "transient", times: 1 } as const;

export const samCutoutDefinition: WorkflowDefinition = {
  name: "Cut-out · SAM 3",
  slug: SAM_CUTOUT_SLUG,
  version: 1,
  description: "A picture → its cut-out: SAM 3 finds what the prompt names and gives its mask, then the mask cuts it out (transparent, white under the transparency).",
  inputs: [
    { key: "image", type: "image", widget: "upload", label: "The picture", required: true },
    { key: "samPrompt", type: "text", widget: "text", label: "What SAM 3 cuts out", required: false, maxLength: 200, note: "none = woman" },
  ],
  steps: [
    { key: "mask", kind: "model", title: "SAM 3 · the mask", with: { model: SWAP_SAM }, retry: RETRY, timeoutS: 1800 },
    { key: SAM_CUTOUT_STEP, kind: "media", title: "The cut-out", with: { op: "maskcut" }, retry: RETRY, timeoutS: 300 },
  ],
  outputs: [{ key: "url", from: `$steps.${SAM_CUTOUT_STEP}.outputs.url` }],
};
