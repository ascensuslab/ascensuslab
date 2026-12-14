// The recipes (docs/RECIPES.md): a content strategy as code, run by src/lib/recipes/runtime.ts in the Trigger.dev task.
// Every run is a recipe's run: store.ts createRun stamps params.recipe (a built-in → its recipe; an unsaved one-step run,
// the Playground's model and LLM pages → `one`) and refuses a workflow no recipe runs.
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { carousel } from "./carousel";
import { characterSwap } from "./characterSwap";
import { characterSwapVideo } from "./characterSwapVideo";
import { describeGenerate } from "./describeGenerate";
import { happywan } from "./happywan";
import { image } from "./image";
import { imageEdit } from "./imageEdit";
import { krea2 } from "./krea2";
import { one } from "./one";
import { qwen21 } from "./qwen21";
import { outfitClean } from "./outfitClean";
import { rawSort } from "./rawSort";
import { reel } from "./reel";
import { samCutout } from "./samCutout";
import type { Recipe } from "./runtime";
import { seedance } from "./seedance";
import { seedanceCreative, seedanceCreativeVideo } from "./seedanceCreative";
import { upscale } from "./upscale";
import { video } from "./video";
import { voiceEngine } from "./voiceEngine";

/** by slug — the built-ins' slugs, + `one` */
export const RECIPES: Readonly<Record<string, Recipe>> = {
  video, image, "image-edit": imageEdit, carousel, upscale, seedance, reel, "character-swap": characterSwap,
  "character-swap-video": characterSwapVideo, "sam-cutout": samCutout, "describe-generate": describeGenerate, "krea2-i2i": krea2,
  "qwen21-swap": qwen21,
  "outfit-clean": outfitClean, "raw-sort": rawSort, "voice-engine": voiceEngine,
  "seedance-creative": seedanceCreative, "seedance-creative-video": seedanceCreativeVideo, "happywan-swap": happywan, one,
};

/** an unsaved definition the `one` recipe runs: one step, keyed "run", with no `when` and no `map` */
const isOneStep = (def: WorkflowDefinition) =>
  def.steps.length === 1 && def.steps[0].key === "run" && def.steps[0].when === undefined && def.steps[0].map === undefined;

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
