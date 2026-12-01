// A system workflow as a run snapshots it: an outline written as code (src/lib/reels/definition.ts,
// src/lib/characterSwap/definition.ts), validated against the REAL node registry once and frozen. It is not a built-in:
// it is not in the library and has no Run popover; a run of it is { id: null, slug: <its slug> }, which
// src/lib/recipes recipeForNewRun maps to the recipe of that slug. SERVER ONLY: the registry pulls every node.
import { registry } from "@/lib/workflows/nodes";
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { validateDefinition } from "@/lib/workflows/validate";

export type SystemWorkflow = { id: null; slug: string; name: string; version: number; definition: WorkflowDefinition };

function deepFreeze<T>(v: T): T {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v as Record<string, unknown>)) deepFreeze(x);
  }
  return v;
}

const cached = new Map<WorkflowDefinition, SystemWorkflow>();

/** the validated outline (throws with its errors when it is not valid: a broken outline never makes a run) */
export function systemWorkflow(definition: WorkflowDefinition): SystemWorkflow {
  const hit = cached.get(definition);
  if (hit) return hit;
  const r = validateDefinition(definition, registry);
  if (!r.ok) throw new Error(`The ${definition.name} workflow is not valid: ${r.errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`);
  const def = deepFreeze(r.definition);
  const wf: SystemWorkflow = { id: null, slug: def.slug ?? definition.slug ?? "", name: def.name, version: def.version, definition: def };
  cached.set(definition, wf);
  return wf;
}
