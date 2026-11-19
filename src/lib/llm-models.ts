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
} as const;
