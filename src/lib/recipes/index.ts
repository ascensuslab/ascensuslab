// The recipes (docs/RECIPES.md): a content strategy as code, run by src/lib/recipes/runtime.ts in the Trigger.dev task.
// A built-in workflow that has a recipe here runs as that recipe (store.ts createRun stamps params.recipe), and so does
// an unsaved one-step run (the Playground's model and LLM pages): the `one` recipe.
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { carousel } from "./carousel";
import { image } from "./image";
import { imageEdit } from "./imageEdit";
import { one } from "./one";
import type { Recipe } from "./runtime";
import { seedance } from "./seedance";
import { upscale } from "./upscale";
import { video } from "./video";

/** by slug — the built-ins' slugs, + `one` */
export const RECIPES: Readonly<Record<string, Recipe>> = {
  video, image, "image-edit": imageEdit, carousel, upscale, seedance, one,
};

/** an unsaved definition the `one` recipe runs: one step, keyed "run", with no `when` and no `map` */
const isOneStep = (def: WorkflowDefinition) =>
  def.steps.length === 1 && def.steps[0].key === "run" && def.steps[0].when === undefined && def.steps[0].map === undefined;

/** The recipe a NEW run of this workflow takes (each item's, in a batch): a built-in (`builtin:<slug>`, no saved id)
 *  whose definition is the version the recipe was written against, or an unsaved one-step definition (no id, no
 *  slug). A saved workflow → null (the graph runner, until stage 4). */
export function recipeForNewRun(w: { id: string | null; slug: string | null; version: number; definition?: WorkflowDefinition }): Recipe | null {
  if (w.id !== null) return null;
  const r = pick(w);
  return r && !recipesOff().has(r.slug) && !recipesOff().has("all") ? r : null;
}

/** The switch back to the graph runner, no deploy of code needed: RECIPES_OFF = "all", or recipe slugs comma separated
 *  ("seedance,image-edit") — new runs of those go to the graph runner again (a run already made keeps its way). */
export const recipesOff = (env: string | undefined = process.env.RECIPES_OFF): Set<string> =>
  new Set((env ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));

function pick(w: { slug: string | null; version: number; definition?: WorkflowDefinition }): Recipe | null {
  if (!w.slug) return w.definition && isOneStep(w.definition) ? one : null;
  const slug = w.slug.startsWith("builtin:") ? w.slug.slice("builtin:".length) : w.slug;
  const r = RECIPES[slug];
  return r && r !== one && r.outline.version === w.version ? r : null;
}

/** the recipe a run row was made for (params.recipe), or null */
export const recipeOfRun = (run: { params: { recipe?: string } | null }): Recipe | null => {
  const slug = run.params?.recipe;
  return typeof slug === "string" ? (RECIPES[slug] ?? null) : null;
};
