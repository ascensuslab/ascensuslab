// OC1 (2026-12-07, Adam) · the system workflow "Clean outfit": one raw photo → one clean product picture of its outfit.
// Each child of the Library's « Clean outfits » press is one run of it (opus5-changes/2026-12-07-oc1/design.md).
// OC2 (2026-12-07, Adam; v2): the photo is read first (CHOOSE: front or back view → the template « Outfit · Front » or
// « Outfit · Front + back »; its bottom → micro or not). The first try's engine follows the bottom: a micro bottom (micro
// shorts, micro skirt, mini dress) → GPT Image 2.6 Sunburst Edit, anything else (swimwear included) → Seedream 5.5 Edit,
// with that template's prompt. The reader checks it (CHECK v2); a listed issue, or no picture, → ONE retry on the SAME
// engine. The verdict keeps a passing try; when both tries made a picture and both failed the check, the one with fewer
// issues (a tie → the first) is kept and marked `review` (saved to Clean like a passing one, « To check » in the
// Library); only no picture at all fails the run (the raw stays in Raw). No length check any more (v1 had one).
// OC4 (2026-12-08, Adam): only a MAJOR issue (the body shows, a garment changed) gets the retry and fails a try; minor
// ones (shoes, an invented item, an accessory) keep the first try as passing, the flaws named in its reason (decide.ts).
// Its recipe is src/lib/recipes/outfitClean.ts; the pure rules are decide.ts. The outline only shows the steps
// (History): every field is the recipe's.
import { MODELS } from "@/lib/llm-models";
import { makerFields, makerOf, type Maker } from "@/lib/describeGenerate/generators";
import type { StepSpec, WorkflowDefinition } from "@/lib/workflows/types";
import { CHECK_FORMAT, CHECK_PHOTO_LABEL, CHECK_RESULT_LABEL, CHOOSE_FORMAT, CHOOSE_PHOTO_LABEL, CHOOSE_SYSTEM, CHECK_SYSTEM } from "./words";

export const OUTFIT_CLEAN_SLUG = "outfit-clean";
/** v2 = OC2 (GPT Image first for a micro bottom, no length check, the review keep). A v1 run (its snapshot has the
 *  length steps) still reads and resumes: the recipe makes its first try with Seedream, as v1 did. */
export const OUTFIT_CLEAN_VERSION = 2;

/** the two picture makers: their catalog ids, the size each is sent (makerFields of describeGenerate/generators.ts sets
 *  the rest: Seedream png into `reference_images`; GPT Image moderation low, png into `images`) and what the clean sends
 *  apart from Describe & generate's maker (`fixed`): GPT Image's quality stays medium (Adam's pick on 12-07 after his
 *  medium / high test; ST6 moved Describe & generate's GPT to high) */
export const OUTFIT_ENGINES = {
  seedream: { id: "bytedance/seedream-v5.5/edit", name: "Seedream 5.5 Edit", short: "Seedream", size: "1776*2368", fixed: {} },
  gpt: { id: "openai/gpt-image-2.6-sunburst/edit", name: "GPT Image 2.6 Sunburst", short: "GPT Image", size: "1024x1536", fixed: { quality: "medium" } },
} as const;
export type OutfitEngine = keyof typeof OUTFIT_ENGINES;
/** an engine's maker as the clean sends it: Describe & generate's, with the clean's own `fixed` over it. Pure. */
export function outfitMakerOf(engine: OutfitEngine): Maker {
  const m = makerOf(OUTFIT_ENGINES[engine].id);
  return { ...m, fixed: { ...m.fixed, ...OUTFIT_ENGINES[engine].fixed } };
}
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
/** a maker's estimate stand-ins: the very body the recipe sends that engine (makerFields — the photo as its one picture,
 *  the « Front + back » prompt, its size, its fixed settings), less the model and the character. OC2b (2026-12-07): the
 *  photo and the prompt are references the dry run resolves, so the key's quote (workflows/quote.ts) prices what is
 *  sent — a token-billed engine (GPT Image 2.6) bills the input photo's and the prompt's tokens too; without them the
 *  quote undershot. The price list reads only the size and the quality (its GPT row is the provider's reservation
 *  ceiling, not the bill). */
function budgetOf(engine: OutfitEngine): Record<string, unknown> {
  const e = OUTFIT_ENGINES[engine];
  const sent: Record<string, unknown> = makerFields(outfitMakerOf(engine), { refs: ["$inputs.photo"], prompt: `$inputs.prompts.frontBack.${engine}`, size: e.size, characterId: null });
  return Object.fromEntries(Object.entries(sent).filter(([k]) => k !== "model" && k !== "characterId"));
}
/** a picture maker's step: a failed generation is an attempt that failed (`onError: skip`), not the run's end. Each
 *  maker's `budget` (the model node's estimate stand-ins, never sent) is what the recipe sends that engine (budgetOf).
 *  OC2: either try can be either engine (the first follows the bottom, the retry the first); the outline declares
 *  `first` on Seedream and `retry` on GPT Image so the estimate prices BOTH engines (the press's « ≈ » and « up to » take
 *  the dearer — wardrobeCleanBatch.ts cleanPriceOf). The recipe sends the engine it picks. */
const maker = (key: string, title: string, engine: OutfitEngine): StepSpec => ({
  key, kind: "model", title,
  with: { model: OUTFIT_ENGINES[engine].id, budget: budgetOf(engine) },
  retry: RETRY, timeoutS: 1800, onError: "skip",
});

export const definition: WorkflowDefinition = {
  name: "Clean outfit",
  slug: OUTFIT_CLEAN_SLUG,
  version: OUTFIT_CLEAN_VERSION,
  description: "One raw photo → one clean product picture of its outfit: Qwen picks the template (Front or Front + back) and reads the bottom; GPT Image 2.6 extracts a micro bottom, Seedream 5.5 Edit anything else; Qwen checks it; one retry on the same engine only when the body shows or a garment changed (small flaws are kept). Both tries still failing keeps the better one, marked to check.",
  inputs: [
    { key: "photo", type: "image", widget: "upload", label: "The raw photo", required: true },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    { key: "prompts", type: "json", widget: "json", label: "The templates' prompts", required: true, note: "{ front | frontBack: { seedream | gpt: the prompt as sent } }" },
  ],
  steps: [
    reader("read", "Qwen reads the photo (template, bottom)", MODELS.outfitReader, CHOOSE_SYSTEM, CHOOSE_FORMAT, [{ text: CHOOSE_PHOTO_LABEL }, pic("$inputs.photo")]),
    maker("first", "First try: GPT Image 2.6 for a micro bottom, else Seedream 5.5 Edit", "seedream"),
    reader("check1", "Qwen checks the extraction", MODELS.outfitReader, CHECK_SYSTEM, CHECK_FORMAT, checkParts("$steps.first.outputs.url")),
    script("plan", "Retry or not", ["made", "check", "engine"], ["retry", "engine", "why"]),
    maker("retry", "Retry on the same engine", "gpt"),
    reader("check2", "Qwen checks the retry", MODELS.outfitReader, CHECK_SYSTEM, CHECK_FORMAT, checkParts("$steps.retry.outputs.url")),
    script("verdict", "The clean picture", ["pick", "first", "plan", "second"], ["image", "clean"]),
  ],
  outputs: [
    { key: "image", from: "$steps.verdict.outputs.image" },
    { key: "clean", from: "$steps.verdict.outputs.clean" },
  ],
};
