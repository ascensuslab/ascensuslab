// The ONE place LLM model ids live (2026-09-24). Every vision/text call in the
// app goes through OpenRouter (src/lib/openrouter.ts) with one of these slugs.
//
// Daniel's call: Gemini 3.8 Flash for everything — describes and the Wan 3.0
// analysis (the caption and carousel-planner slots went with the image
// pipeline, 2026-09-26). The Wan pair is a HARD rule
// (WAN3.0 HANDOFF §2 rule 2): that exact model, never another one, not even as
// a fallback — if it refuses or fails, the caller drops that output and says so.
export const MODELS = {
  /** the Describe tab: free-form image → text */
  describe: "google/gemini-3.8-flash",
  /** Wan 3.0 replacement: who's who in the clip (video input) */
  wanAnalyze: "google/gemini-3.8-flash",
  /** Wan 3.0 replacement: body sizes from a body picture */
  wanBody: "google/gemini-3.8-flash",
} as const;
