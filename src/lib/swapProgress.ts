// Swap progress (docs/SWAP_QWEN21.md "The one-click flow") — CLIENT-SAFE, pure. The one progress
// phase the WORKER never sends: "writing prompt", the row-level phase of the one-click path while
// Gemini writes the prompt on the server (startSwapJob), before anything reaches RunPod. The row
// is inserted with it and the Studio's optimistic card starts with the same object, so the card
// reads the same from the click to the row.

import type { SwapProgress } from "@/lib/runpod";

export type { SwapProgress };

/** The row-level phase while Gemini writes the prompt (the card's fast sweep). */
export const SWAP_WRITING_PHASE = "writing prompt";

/** params.progress while the prompt is written: nothing sampled yet, `steps` to come. */
export function swapWritingProgress(steps: number): SwapProgress {
  return {
    phase: SWAP_WRITING_PHASE,
    stage: null,
    stages: 3,
    step: null,
    stage_steps: null,
    steps_done: 0,
    steps_total: steps,
    pct: 0,
    elapsed: 0,
  };
}
