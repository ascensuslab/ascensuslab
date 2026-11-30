// A reel's outfit, changed at the check (RP1, 2026-11-30 — Bartolic, 11:26Z: the manager's one judgement is whether the
// Seedream swap looks good, "in that case he must also be able to switch clothes only if he wants to"). The system
// workflow "Reel · change outfit": the reel's swap made again with other clothes — Seedream 5.5 on the SAME depth map,
// face and body pictures as the reel's swap, the reel's own swap prompt with the outfit added (a real generation: the
// clothes are never painted or warped onto the first swap), then Bria's cut-out. Its own run (its cost in History); the
// reel's run takes its swap and cut-out only when the person keeps it and makes the video (src/lib/reels/server.ts).
// The outline here (pure); the validated workflow is src/lib/reels/workflow.ts; the recipe src/lib/recipes/reelOutfit.ts.
import { REEL_CUTOUT, REEL_SWAP } from "@/lib/reels/definition";
import type { WorkflowDefinition } from "@/lib/workflows/types";

/** the outfit's words: at most this many characters */
export const OUTFIT_MAX = 300;

/** the reel's swap prompt with the outfit (new wording, RP1). The swap prompt is the reel's as it ran (the approved
 *  wording, src/lib/reels/prompts.ts swapPrompt); the outfit sentence goes at its end, after "no text." An outfit picture
 *  rides as the last reference (Image 5: the reel's swap sends four). Pure. */
export function outfitPrompt(swapPrompt: string, outfit: string, withPicture: boolean): string {
  const words = outfit.trim().replace(/\s+/g, " ").replace(/[.\s]+$/, "");
  const base = swapPrompt.trim();
  if (withPicture) {
    const what = words ? ` (${words})` : "";
    return `${base} Image 5 shows only the outfit she wears${what}: she wears it instead of the clothes described above, and nothing else of Image 5 appears.`;
  }
  return `${base} Her outfit: ${words}. She wears this outfit instead of the clothes described above.`;
}

const RETRY = { on: "transient", times: 1 } as const;

export const outfitDefinition: WorkflowDefinition = {
  name: "Reel · change outfit",
  slug: "reel-outfit",
  version: 1,
  description: "A reel's swap made again with other clothes: Seedream 5.5 on the reel's depth map, her face and body pictures (and an outfit picture when given) with the reel's swap prompt and the outfit, then Bria's cut-out.",
  inputs: [
    { key: "prompt", type: "text", widget: "textarea", label: "Swap prompt", required: true, note: "the reel's swap prompt with the outfit (outfitPrompt)" },
    { key: "depth", type: "image", label: "Depth map", required: true, note: "the reel's depth map" },
    { key: "face", type: "image", widget: "upload", label: "Face", required: true },
    { key: "bodyRefs", type: "list", item: "image", widget: "refs-grid", maxItems: 4, label: "Body", required: true },
    { key: "outfitPicture", type: "image", widget: "upload", label: "Outfit picture", required: false },
  ],
  steps: [
    { key: "swap", kind: "model", title: "Seedream 5.5", with: { model: REEL_SWAP }, retry: RETRY, timeoutS: 1800 },
    { key: "cutout", kind: "model", title: "Bria RMBG 2.0", with: { model: REEL_CUTOUT }, retry: RETRY, timeoutS: 1800 },
  ],
  outputs: [
    { key: "swap", from: "$steps.swap.outputs.url" },
    { key: "cutout", from: "$steps.cutout.outputs.url" },
  ],
};
