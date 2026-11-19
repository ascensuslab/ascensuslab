// The recipes (docs/RECIPES.md): a content strategy as code, run by src/lib/recipes/runtime.ts in the Trigger.dev task.
// A built-in workflow that has a recipe here runs as that recipe (store.ts createRun stamps params.recipe); the rest
// still run on the graph runner until they are moved.
import type { Recipe } from "./runtime";
import { video } from "./video";

export const RECIPES: Readonly<Record<string, Recipe>> = { video };

/** The recipe a NEW run of this workflow takes: a built-in (`builtin:<slug>`, no saved id) whose definition is the
 *  version the recipe was written against, run on its own (a batch stays on the graph runner for now). null = the
 *  graph runner. */
export function recipeForNewRun(w: { id: string | null; slug: string | null; version: number }, opts: { batch: boolean }): Recipe | null {
  if (w.id !== null || !w.slug || opts.batch) return null;
  const slug = w.slug.startsWith("builtin:") ? w.slug.slice("builtin:".length) : w.slug;
  const r = RECIPES[slug];
  return r && r.outline.version === w.version ? r : null;
}

/** the recipe a run row was made for (params.recipe), or null */
export const recipeOfRun = (run: { params: { recipe?: string } | null }): Recipe | null => {
  const slug = run.params?.recipe;
  return typeof slug === "string" ? (RECIPES[slug] ?? null) : null;
};
