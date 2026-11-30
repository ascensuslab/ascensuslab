// The recipes (docs/RECIPES.md): a content strategy as code, run by src/lib/recipes/runtime.ts in the Trigger.dev task.
// Every run is a recipe's run: store.ts createRun stamps params.recipe (a built-in → its recipe; an unsaved one-step run,
// the Playground's model and LLM pages → `one`; CS1, 2026-11-30: an unsaved bundle of 2–4 model / llm steps side by side
// — Image Studio's "Write the prompt", the depth map and Neon's answer in one run — → `one` too) and refuses a workflow no
// recipe runs (a chain of steps reading each other is still refused).
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { refsIn } from "@/lib/workflows/resolve";
import { carousel } from "./carousel";
import { image } from "./image";
import { imageEdit } from "./imageEdit";
import { one } from "./one";
import { reel } from "./reel";
import type { Recipe } from "./runtime";
import { seedance } from "./seedance";
import { upscale } from "./upscale";
import { video } from "./video";

/** by slug — the built-ins' slugs, + `one` */
export const RECIPES: Readonly<Record<string, Recipe>> = {
  video, image, "image-edit": imageEdit, carousel, upscale, seedance, reel, one,
};

/** the kinds a bundle's steps may be (CS1): a model call and an LLM call */
const BUNDLE_KINDS: ReadonlySet<string> = new Set(["model", "llm"]);
/** a bundle's most steps (CS1) */
export const BUNDLE_MAX_STEPS = 4;
/** an unsaved definition the `one` recipe runs: one step keyed "run" (the Playground's), or (CS1) a bundle of 2 to
 *  BUNDLE_MAX_STEPS model / llm steps that each read the run's inputs only (no step reads another's outputs); no step
 *  with `when` or `map` */
const isOneStep = (def: WorkflowDefinition) => {
  const steps = def.steps;
  if (!steps.length || steps.some((s) => s.when !== undefined || s.map !== undefined)) return false;
  if (steps.length === 1) return steps[0].key === "run";
  return steps.length <= BUNDLE_MAX_STEPS && steps.every((s) => BUNDLE_KINDS.has(s.kind) && !refsIn(s.with ?? {}).some((r) => r.ref.startsWith("$steps")));
};

/** The recipe a NEW run of this workflow takes (each item's, in a batch, and the batch's own): a built-in
 *  (`builtin:<slug>`, no saved id) whose definition is the version the recipe was written against, or an unsaved
 *  one-step definition (no id, no slug). Anything else → null: createRun refuses it (WORKFLOW_WORDS.noRecipe). */
export function recipeForNewRun(w: { id: string | null; slug: string | null; version: number; definition?: WorkflowDefinition }): Recipe | null {
  return w.id !== null ? null : pick(w);
}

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
