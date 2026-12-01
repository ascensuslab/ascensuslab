// The system workflow "Character swap", version 1 (CSW1, 2026-12-01 — the designer's handoff "Character swap as a model,
// in the old Studio", section 4): one picture and her three pictures → her in that picture, the carousel recipe of
// 2026-11-30 (Neon's paragraph with her look, Depth Anything V2, Seedream 5.5 Edit with [depth map, face, bust, body] and
// the swap prompt) as one press. Its recipe is src/lib/recipes/characterSwap.ts (the code that runs); this file is the
// outline a run snapshots (the steps History and the Studio's try show, their kinds, retries and timeouts) and the inputs.
//   depth (Depth Anything V2) → describe (Neon, the picture as her) → paragraph → swapPrompt → swaps (Seedream 5.5 Edit,
//   one per try) → swapCheck
// "Swap again" (a changed step on a try) is a NEW run of the same workflow with what it reuses as inputs — the depth map
// (`depth`), Neon's paragraph (`paragraph`) or the whole prompt (`prompt`): the steps they replace are skipped, so nothing
// already paid runs twice. The words are src/lib/reels/prompts.ts (neonDescribe, swapPrompt), shared with the reel.
import { REEL_DEPTH, REEL_NEON, REEL_SWAP } from "@/lib/reels/definition";
import type { StepSpec, WorkflowDefinition } from "@/lib/workflows/types";

export const SWAP_SLUG = "character-swap";
export const SWAP_NEON = REEL_NEON;
export const SWAP_DEPTH = REEL_DEPTH;
export const SWAP_MODEL = REEL_SWAP;
/** tries per press (Seedream runs once per try; Neon and the depth map once) */
export const SWAP_MAX_TAKES = 4;

const RETRY = { on: "transient", times: 1 } as const;
const code = "// runs in src/lib/recipes/characterSwap.ts";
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
  name: "Character swap",
  slug: SWAP_SLUG,
  version: 1,
  description: "One picture and her three pictures → her in that picture: Depth Anything V2 and Neon's paragraph with her look, then Seedream 5.5 Edit once per try with [depth map, face, bust, body]. Swap again reuses the steps it is given.",
  inputs: [
    { key: "place", type: "image", widget: "upload", label: "The picture to reproduce", required: true },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    { key: "face", type: "image", widget: "upload", label: "Face", required: true, note: "her face, the only face picture" },
    { key: "bodyRefs", type: "list", item: "image", widget: "refs-grid", maxItems: 2, label: "Bust and body", required: true, note: "clothes greyed, the body's face covered" },
    { key: "look", type: "json", widget: "json", label: "Her look", required: false, note: "how Neon writes her (src/lib/reels/prompts.ts ReelLook); none = the first character's" },
    { key: "size", type: "text", widget: "text", label: "Size", required: true, note: "Seedream's W*H" },
    { key: "takes", type: "number", widget: "number", label: "Tries", min: 1, max: SWAP_MAX_TAKES, default: 1 },
    { key: "depth", type: "image", widget: "upload", label: "Depth map to reuse", required: false },
    { key: "paragraph", type: "text", widget: "textarea", label: "Neon's paragraph to reuse", required: false, maxLength: 8000 },
    { key: "prompt", type: "text", widget: "textarea", label: "The swap prompt, as written", required: false, maxLength: 12000 },
  ],
  steps: [
    { key: "depth", kind: "model", title: "Depth Anything V2", with: { model: SWAP_DEPTH }, retry: RETRY, timeoutS: 1800 },
    {
      key: "describe", kind: "llm", title: "Neon describes the picture as her",
      with: { model: SWAP_NEON, parts: [{ text: "Neon's describe prompt with her look (src/lib/reels/prompts.ts neonDescribe)" }, { file: "$inputs.place", kind: "image" }], reasoning: true },
      retry: RETRY, timeoutS: 300,
    },
    script("paragraph", "Neon's paragraph", ["text", "given", "prompt"], ["paragraph", "from"]),
    script("swapPrompt", "Write the swap prompt", ["look", "paragraph", "prompt", "takes"], ["prompt", "takes"]),
    // a refused or failed take is left out (null); the run fails only when every take did (swapCheck)
    { key: "swaps", kind: "model", title: "Seedream 5.5 Edit", map: "$steps.swapPrompt.outputs.takes", concurrency: SWAP_MAX_TAKES, with: { model: SWAP_MODEL }, retry: RETRY, timeoutS: 1800, onError: "skip" },
    script("swapCheck", "The tries that came back", ["urls"], ["urls", "count"]),
  ],
  outputs: [
    { key: "swaps", from: "$steps.swapCheck.outputs.urls" },
  ],
};
