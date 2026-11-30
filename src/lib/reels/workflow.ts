// The reel workflow as a run snapshots it (RL1, 2026-11-30). SERVER ONLY: the registry pulls every node. The outline
// (src/lib/reels/definition.ts) is validated against the REAL node registry once, the way the built-ins are
// (src/lib/workflows/builtins.ts load), and frozen. It is not a built-in: it is not in the library and has no Run
// popover; a reel run is made by the reel launcher (scripts/reels-run.mts) with { id: null, slug: "reel" }, which
// src/lib/recipes recipeForNewRun maps to the reel recipe (src/lib/recipes/reel.ts).
import { registry } from "@/lib/workflows/nodes";
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { validateDefinition } from "@/lib/workflows/validate";
import { definition } from "./definition";
import { outfitDefinition } from "./outfit";

export type ReelWorkflow = { id: null; slug: string; name: string; version: number; definition: WorkflowDefinition };

function deepFreeze<T>(v: T): T {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v as Record<string, unknown>)) deepFreeze(x);
  }
  return v;
}

let cached: ReelWorkflow | null = null;

/** the validated outline (throws with its errors when it is not valid: a broken outline never makes a run) */
export function reelWorkflow(): ReelWorkflow {
  if (cached) return cached;
  const r = validateDefinition(definition, registry);
  if (!r.ok) throw new Error(`The reel workflow is not valid: ${r.errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`);
  const def = deepFreeze(r.definition);
  cached = { id: null, slug: def.slug ?? "reel", name: def.name, version: def.version, definition: def };
  return cached;
}

// RP1 (2026-11-30): "Reel · change outfit" (src/lib/reels/outfit.ts), validated the same way; its recipe is
// src/lib/recipes/reelOutfit.ts (slug "reel-outfit")
let outfitCached: ReelWorkflow | null = null;

/** the validated outfit outline (throws with its errors when it is not valid) */
export function reelOutfitWorkflow(): ReelWorkflow {
  if (outfitCached) return outfitCached;
  const r = validateDefinition(outfitDefinition, registry);
  if (!r.ok) throw new Error(`The outfit workflow is not valid: ${r.errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`);
  const def = deepFreeze(r.definition);
  outfitCached = { id: null, slug: def.slug ?? "reel-outfit", name: def.name, version: def.version, definition: def };
  return outfitCached;
}
