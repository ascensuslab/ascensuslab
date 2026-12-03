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
} as const;

/** the picture reader's name, as the Studio's steps show it */
export const PICTURE_READER_NAME = "DeepSeek V4.1 Flash";  // its snapshot is "DeepSeek V4.1 Flash 1017" in the catalog
/** ≈ one picture read: up to 3 pictures and a long answer at $0.02 / $0.20 per million tokens (OpenRouter, 12-03), rounded up */
export const PICTURE_READER_USD = 0.003;
/** the reader before PR1 — a kept Prompt-tool draft on it moves to the picture reader (src/lib/studio/helper.ts) */
export const PICTURE_READER_BEFORE = "google/gemini-4-neon";
/** the name of the reader a step called (a run from before PR1 shows Neon; not called yet = today's reader). Pure. */
export const readerNameOf = (model: unknown): string => (model === PICTURE_READER_BEFORE ? "Gemini 4 Neon" : PICTURE_READER_NAME);
