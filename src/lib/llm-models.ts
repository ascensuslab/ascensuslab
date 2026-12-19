// The ONE place LLM model ids live. Every vision/text call in the app goes through OpenRouter (src/lib/openrouter.ts)
// with one of these slugs.
//
// Gemini 3.8 Flash for everything — the Wan 3.0 analysis, the swap prompt writer and the carousel reader. The Wan pair
// is a HARD rule (WAN3.0 HANDOFF §2 rule 2): that exact model, never another one, not even as a fallback — if it
// refuses or fails, the caller drops that output and says so.
export const MODELS = {
  /** Wan 3.0 replacement: who's who in the clip (video input) */
  wanAnalyze: "google/gemini-3.8-flash",
  /** Wan 3.0 replacement: body sizes from a body picture */
  wanBody: "google/gemini-3.8-flash",
  /** the swap prompt writer (src/lib/swapPrompt.ts): the model the bfs_fullbody template was
   *  tuned on and the qwen21 golden run used — its ComfyUI node's default */
  swapPrompt: "google/gemini-3.8-flash",
  /** the carousel reader (src/lib/carousel/read.ts): ONE call per photo — the facts + the pose sentences; the model
   *  docs/CAROUSELS.md was tuned on (= wanAnalyze) */
  carouselRead: "google/gemini-3.8-flash",
  /** PR1 (2026-12-03, the owner: "this is costing us too much … switch for images"): the picture reader — every Studio
   *  call that reads pictures and writes words (Character swap's meta prompt, Describe & generate, the meta prompt's
   *  Write with this, the Prompt tool's default). DeepSeek V4.1 Flash, its 17 Oct 2026 snapshot (pinned, so an alias
   *  update never changes it unseen): pictures in, no video. It was Gemini 4 Neon (PICTURE_READER_BEFORE). */
  pictureReader: "deepseek/deepseek-v4.1-flash-1017",
  /** DG12 (2026-12-14, the owner: "make the gemini 3.8 the default describer … also in the prompt enhance"): the default
   *  of Describe & generate's Describe with and of Enhance prompt (both Studios). Any other model he picks stays his */
  describer: "google/gemini-3.8-flash",
  /** PC1 (2026-12-14, the owner: "the writer is Gemini 3.8, right?"): Pose control's prompt writer (the Image Studio's
   *  Character swap engine, renamed) — Motion control's model. The video swap keeps the picture reader */
  poseWriter: "google/gemini-3.8-flash",
  /** OC1 (2026-12-07, Adam): Clean outfits' reader — picks the template (Front / Front + back) from the photo and does
   *  the general check of each extraction (src/lib/recipes/outfitClean.ts). Tested 07/12 on 23 raws: the template 23/23,
   *  the check as good as Gemini 3.8 Flash and GPT-6.1 Sol for a third of the price; slow (up to ≈ 2 min) */
  outfitReader: "qwen/qwen3.8-flash",
  /** RS1 (2026-12-08, Adam): Raw sort's reader — does a new Raw picture show a person, or the clothes alone (a product
   *  photo, a flat-lay)? One call per picture (src/lib/recipes/rawSort.ts) */
  rawSortReader: "google/gemini-3.8-flash",
  // OC2 (2026-12-07): the length reader (GPT-6.1 Sol) is gone — on a real run it called "longer" 6 micro bottoms out of 7
} as const;

/** the picture reader's name, as the Studio's steps show it */
export const PICTURE_READER_NAME = "DeepSeek V4.1 Flash";  // its snapshot is "DeepSeek V4.1 Flash 1017" in the catalog
/** ≈ one picture read: up to 3 pictures and a long answer at $0.02 / $0.20 per million tokens (OpenRouter, 12-03), rounded up */
export const PICTURE_READER_USD = 0.003;
/** the reader before PR1 — a kept Prompt-tool draft on it moves to the picture reader (src/lib/studio/helper.ts) */
export const PICTURE_READER_BEFORE = "google/gemini-4-neon";
/** DG7 (2026-12-03, the owner: "instead of locking us into one model, in the settings, have which model to use … so we
 *  can quickly test different models"): the picture readers Describe & generate may call (its default since DG12 = MODELS.describer, Gemini 3.8 Flash; the first
 *  stays the picture reader, the name of a step that has not called yet). Each reads
 *  pictures (the catalog's snapshot); `usd` ≈ one describe (≈ 4,800 characters of instructions + 3 pictures + 1,500
 *  words' tokens back, the snapshot's prices, rounded up). The recipe calls only these (anything else = the default). */
export const PICTURE_READERS = [
  { id: MODELS.pictureReader, name: PICTURE_READER_NAME, usd: PICTURE_READER_USD },
  { id: PICTURE_READER_BEFORE, name: "Gemini 4 Neon", usd: 0.035 },
  { id: "google/gemini-3.8-flash", name: "Gemini 3.8 Flash", usd: 0.009 },
  { id: "google/gemini-3.5-flash-lite", name: "Gemini 3.5 Flash Lite", usd: 0.005 },
  { id: "x-ai/grok-4.7", name: "Grok 4.7", usd: 0.018 },
  { id: "qwen/qwen3.8-flash", name: "Qwen3.8 Flash", usd: 0.002 },
  { id: "qwen/qwen3-vl-235b-a22b-instruct", name: "Qwen3 VL 235B", usd: 0.004 },
  { id: "openai/gpt-6.1-sol", name: "GPT-6.1 Sol", usd: 0.024 },
  { id: "anthropic/claude-sonnet-5.5", name: "Claude Sonnet 5.5", usd: 0.024 },
] as const;
export type PictureReader = (typeof PICTURE_READERS)[number];
/** EP3: Enhance prompt's model menu short list, in order (the rest behind "All models") — src/lib/studio/enhance.ts */
export const ENHANCE_SHORT_LIST: readonly string[] = [MODELS.pictureReader, "google/gemini-3.8-flash", "x-ai/grok-4.7", "anthropic/claude-sonnet-5.5"];
/** a reader of the list, else the default (null / unknown ids). Pure. */
export const pictureReaderOf = (model: unknown): PictureReader => PICTURE_READERS.find((r) => r.id === model) ?? PICTURE_READERS[0];
/** the name of the reader a step called (a run from before PR1 shows Neon; not called yet = today's reader). Pure. */
export const readerNameOf = (model: unknown): string =>
  typeof model === "string" && model && !PICTURE_READERS.some((r) => r.id === model) ? (model.split("/").pop() ?? model) : pictureReaderOf(model).name;
