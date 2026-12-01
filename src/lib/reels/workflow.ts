// The reel workflow as a run snapshots it (RL1, 2026-11-30): the outline (src/lib/reels/definition.ts) validated against
// the REAL node registry once and frozen (src/lib/workflows/system.ts). It is not a built-in: a reel run is made by the
// reel launcher (scripts/reels-run.mts) with { id: null, slug: "reel" }, which src/lib/recipes recipeForNewRun maps to
// the reel recipe (src/lib/recipes/reel.ts). SERVER ONLY.
import { systemWorkflow, type SystemWorkflow } from "@/lib/workflows/system";
import { definition } from "./definition";

export type ReelWorkflow = SystemWorkflow;

/** the validated outline (throws with its errors when it is not valid: a broken outline never makes a run) */
export const reelWorkflow = (): ReelWorkflow => systemWorkflow(definition);
