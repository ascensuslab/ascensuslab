// The ONE place LLM model ids live (2026-09-24). Every vision/text call in the
// app goes through OpenRouter (src/lib/openrouter.ts) with one of these slugs.
//
// Daniel's call: Gemini 3.8 Flash for everything — captions, describes, the
// carousel planner and the Wan 3.0 analysis. The Wan pair is a HARD rule
// (WAN3.0 HANDOFF §2 rule 2): that exact model, never another one, not even as
// a fallback — if it refuses or fails, the caller drops that output and says so.
export const MODELS = {
  /** character-aware i2i scene caption (bulk + studio "Describe → prompt") */
  caption: "google/gemini-3.8-flash",
  /** the Describe tab: free-form image → text */
  describe: "google/gemini-3.8-flash",
  /** carousel planner: source photo → four-slide manifest */
  carouselPlan: "google/gemini-3.8-flash",
  /** Wan 3.0 replacement: who's who in the clip (video input) */
  wanAnalyze: "google/gemini-3.8-flash",
  /** Wan 3.0 replacement: body sizes from a body picture */
  wanBody: "google/gemini-3.8-flash",
} as const;

export type ModelSlug = (typeof MODELS)[keyof typeof MODELS];
