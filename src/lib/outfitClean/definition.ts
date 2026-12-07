// OC1 (2026-12-07, Adam) · the system workflow "Clean outfit": one raw photo → one clean product picture of its outfit.
// Each child of the Library's « Clean outfits » press is one run of it (opus5-changes/2026-12-07-oc1/design.md). The
// photo is read first (CHOOSE: front or back view → the template « Outfit · Front » or « Outfit · Front + back »; its
// bottom → micro or not), Seedream 5.5 Edit extracts it with that template's prompt, the reader checks the result (CHECK
// v2), and — only for a micro bottom — a second reader checks its length (LENGTH). At most ONE retry: GPT Image 2.6 when a
// micro bottom came out longer, else Seedream again when the check found a clear problem. Both tries failing fails the
// run with the reason (the raw stays in Raw). Its recipe is src/lib/recipes/outfitClean.ts; the pure rules are decide.ts.
// The outline only shows the steps (History): every field is the recipe's.
import { MODELS } from "@/lib/llm-models";
import { makerOf } from "@/lib/describeGenerate/generators";
import type { StepSpec, WorkflowDefinition } from "@/lib/workflows/types";
import { CHECK_FORMAT, CHECK_PHOTO_LABEL, CHECK_RESULT_LABEL, CHOOSE_FORMAT, CHOOSE_PHOTO_LABEL, CHOOSE_SYSTEM, CHECK_SYSTEM, LENGTH_FORMAT, LENGTH_SYSTEM } from "./words";

export const OUTFIT_CLEAN_SLUG = "outfit-clean";
export const OUTFIT_CLEAN_VERSION = 1;

/** the two picture makers: their catalog ids, the size each is sent (makerFields of describeGenerate/generators.ts sets
 *  the rest: Seedream png into `reference_images`; GPT Image quality medium, moderation low, png into `images`) */
export const OUTFIT_ENGINES = {
  seedream: { id: "bytedance/seedream-v5.5/edit", name: "Seedream 5.5 Edit", short: "Seedream", size: "1776*2368" },
  gpt: { id: "openai/gpt-image-2.6-sunburst/edit", name: "GPT Image 2.6 Sunburst", short: "GPT Image", size: "1024x1536" },
} as const;
export type OutfitEngine = keyof typeof OUTFIT_ENGINES;
export const OUTFIT_ENGINE_KEYS = ["seedream", "gpt"] as const satisfies readonly OutfitEngine[];

/** the two templates: `front` = « Outfit · Front » (the reader saw a front view), `frontBack` = « Outfit · Front + back »
 *  (a back view, or the reader failed) */
export const OUTFIT_TEMPLATES = { front: "Outfit · Front", frontBack: "Outfit · Front + back" } as const;
export type OutfitTemplate = keyof typeof OUTFIT_TEMPLATES;
export const OUTFIT_TEMPLATE_KEYS = ["front", "frontBack"] as const satisfies readonly OutfitTemplate[];

/** the run's `prompts` input: per template, per engine, the prompt as sent (already toModelPrompt'ed for that model) */
export type OutfitPrompts = Record<OutfitTemplate, Record<OutfitEngine, string>>;

/** the readers' calls: Qwen can take ≈ 2 min; one more try on a transient failure */
export const READER_TIMEOUT_S = 180;
const RETRY = { on: "transient", times: 1 } as const;

const code = "// runs in src/lib/recipes/outfitClean.ts";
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
const pic = (file: string) => ({ file, kind: "image" });
/** a reader's step: its failure never fails the run (`onError: skip` → the recipe reads "no answer") */
const reader = (key: string, title: string, model: string, system: string, response_format: unknown, parts: unknown[]): StepSpec => ({
  key, kind: "llm", title, with: { model, system, parts, response_format }, retry: RETRY, timeoutS: READER_TIMEOUT_S, onError: "skip",
});
const checkParts = (result: string) => [{ text: CHECK_PHOTO_LABEL }, pic("$inputs.photo"), { text: CHECK_RESULT_LABEL }, pic(result)];
/** a picture maker's step: a failed generation is an attempt that failed (`onError: skip`), not the run's end. OC1
 *  piece 2: the retry is declared on GPT Image (the dearer engine) and each maker's `budget` (the model node's estimate
 *  stand-ins, never sent) is what the recipe sends it — its size and fixed settings (makerFields) — so the run's estimate,
 *  its quote on the user's key, a member's daily cap and the press's "up to" price count a retry at GPT Image's real
 *  price (medium, 1024×1536). The recipe sends the engine it picks. */
const maker = (key: string, title: string, engine: OutfitEngine): StepSpec => ({
  key, kind: "model", title,
  with: { model: OUTFIT_ENGINES[engine].id, budget: { size: OUTFIT_ENGINES[engine].size, ...makerOf(OUTFIT_ENGINES[engine].id).fixed } },
  retry: RETRY, timeoutS: 1800, onError: "skip",
});

export const definition: WorkflowDefinition = {
  name: "Clean outfit",
  slug: OUTFIT_CLEAN_SLUG,
  version: OUTFIT_CLEAN_VERSION,
  description: "One raw photo → one clean product picture of its outfit: Qwen picks the template (Front or Front + back), Seedream 5.5 Edit extracts it, Qwen checks it (and GPT-6.1 Sol its length for a micro bottom); one retry at most, with GPT Image 2.6 when a micro bottom came out longer.",
  inputs: [
    { key: "photo", type: "image", widget: "upload", label: "The raw photo", required: true },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    { key: "prompts", type: "json", widget: "json", label: "The templates' prompts", required: true, note: "{ front | frontBack: { seedream | gpt: the prompt as sent } }" },
  ],
  steps: [
    reader("read", "Qwen reads the photo (template, bottom)", MODELS.outfitReader, CHOOSE_SYSTEM, CHOOSE_FORMAT, [{ text: CHOOSE_PHOTO_LABEL }, pic("$inputs.photo")]),
    maker("first", "Seedream 5.5 Edit", "seedream"),
    reader("check1", "Qwen checks the extraction", MODELS.outfitReader, CHECK_SYSTEM, CHECK_FORMAT, checkParts("$steps.first.outputs.url")),
    reader("length1", "GPT-6.1 Sol checks the length (micro bottom only)", MODELS.outfitLengthReader, LENGTH_SYSTEM, LENGTH_FORMAT, checkParts("$steps.first.outputs.url")),
    script("plan", "Retry or not", ["micro", "made", "check", "length"], ["retry", "engine", "why"]),
    maker("retry", "Retry: Seedream 5.5 Edit, or GPT Image 2.6 for a longer micro bottom", "gpt"),
    reader("check2", "Qwen checks the retry", MODELS.outfitReader, CHECK_SYSTEM, CHECK_FORMAT, checkParts("$steps.retry.outputs.url")),
    reader("length2", "GPT-6.1 Sol checks the retry's length (micro bottom only)", MODELS.outfitLengthReader, LENGTH_SYSTEM, LENGTH_FORMAT, checkParts("$steps.retry.outputs.url")),
    script("verdict", "The clean picture", ["pick", "first", "plan", "second"], ["image", "clean"]),
  ],
  outputs: [
    { key: "image", from: "$steps.verdict.outputs.image" },
    { key: "clean", from: "$steps.verdict.outputs.clean" },
  ],
};
