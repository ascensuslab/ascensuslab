// The system workflow "Character swap · video", version 1 (CSW4, 2026-12-01 — the designer's handoff "Character swap as a
// model, in the old Studio", section 5): a reel and her pictures → her in the reel, as the Video Studio's engine. Built
// from the reel recipe's pieces (src/lib/reels/definition.ts, src/lib/recipes/reel.ts) and the picture swap's
// (src/lib/characterSwap/definition.ts); its recipe is src/lib/recipes/characterSwapVideo.ts, this file the outline a run
// snapshots and the inputs.
//   trim (ffmpeg) → scene (Neon picks the keyframe) → sceneCheck → keyframe (ffmpeg) → clip (ffmpeg, captions blurred)
//   → depth (Depth Anything V2) → describe (Neon, the frame as her) → paragraph → swapPrompt → swaps (Seedream 5.5 Edit)
//   → swapCheck → cutout (Bria RMBG 2.0, or Midjourney V8.2)                      ‖ the gate: "Stop at the swap to check"
//   → motion (Neon's motion script from the reel) → motionCheck → videoPrompt → video (Wan 3.0 Prime, as long as the clip)
// KP1 (2026-12-02): the keyframe is picked by hand by default (`keyframeAt`: sceneCheck then reads only the captions);
// "Neon picks the keyframe" ticked = Neon's pick and verdict as before.
// KP3 (2026-12-02): the tick is "Stop before the video" — the gate is videoPrompt (Wan's prompt and inputs written, Wan
// not called); a changed prompt or inputs = a new run given `videoPrompt` and `wanRefs`.
// The tick box (ticked by default) = the run is made with stop_after = SWAP_VIDEO_GATE;
// "Make the video" continues it (POST /api/workflows/runs/<id>/continue). Unticked = straight through.
// A changed step is a NEW run given what it reuses as inputs (the reel's read `scene`, the `keyframe`, the `depth` map,
// Neon's `paragraph`, the whole `prompt`, the `swap`, the `cutout`, the `motion` script): the steps they stand for are
// skipped, so nothing already paid runs twice. The words are src/lib/reels/prompts.ts, unchanged.
import { NEON_MOTION, NEON_SCENE } from "@/lib/reels/prompts";
import { SWAP_SAM } from "./definition";
import { REEL_CUTOUT, REEL_DEPTH, REEL_MAX_SECONDS, REEL_NEON, REEL_SWAP, REEL_VIDEO } from "@/lib/reels/definition";
import type { StepSpec, WorkflowDefinition } from "@/lib/workflows/types";

export const SWAP_VIDEO_SLUG = "character-swap-video";
export const SWAP_VIDEO_NEON = REEL_NEON;
export const SWAP_VIDEO_VIDEO = REEL_VIDEO;
/** "Cut out with": SAM 3 (12-02, the owner's pick, the default: her mask, then the free `maskcut`), Bria RMBG 2.0 (the
 *  reel's) or Midjourney V8.2 */
export const SWAP_VIDEO_CUTOUTS = {
  sam: { id: SWAP_SAM, name: "SAM 3" },
  bria: { id: REEL_CUTOUT, name: "Bria RMBG 2.0" },
  midjourney: { id: "midjourney/v8.2/remove-background", name: "Midjourney V8.2" },
} as const;
export type CutoutKey = keyof typeof SWAP_VIDEO_CUTOUTS;
export const isCutoutKey = (v: unknown): v is CutoutKey => v === "sam" || v === "bria" || v === "midjourney";
/** a new press's cut-out */
export const DEFAULT_CUTOUT: CutoutKey = "sam";
/** the gate: with "Stop before the video" ticked, the run pauses after this step — everything up to Wan is made, its
 *  prompt and inputs written (KP3, 12-02, the owner: "before the final swap happens i want it to stop there and look at the
 *  inputs and final prompt and then run from there"). Runs made before stop after "cleanCut" or "cutout" (the old
 *  "Stop at the swap to check") and continue as they were. */
export const SWAP_VIDEO_GATE = "videoPrompt";
/** the Seedream size: the reel's (9:16, its 2k preset) */
export const SWAP_VIDEO_SIZE = "1152*2048";
export const SWAP_VIDEO_MAX_SECONDS = REEL_MAX_SECONDS;

const RETRY = { on: "transient", times: 1 } as const;
const code = "// runs in src/lib/recipes/characterSwapVideo.ts";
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

export const definition: WorkflowDefinition = {
  name: "Character swap · video",
  slug: SWAP_VIDEO_SLUG,
  version: 1,
  description: "A reel and her pictures → her in the reel: Neon picks the keyframe, the picture swap on it (Depth Anything V2, the meta prompt, Seedream 5.5 Edit), the cut-out, then Neon's motion script and Wan 3.0 Prime as long as the clip. Stop at the swap = the run pauses after the cut-out; Make the video continues it. A changed step reuses what it is given.",
  inputs: [
    { key: "reel", type: "video", widget: "clip", label: "The reel to reproduce", required: true, note: "the reel on our storage (a Saved or Trending copy, or an upload)" },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    { key: "face", type: "image", widget: "upload", label: "Face", required: true, note: "her face, the only face picture" },
    { key: "bodyRefs", type: "list", item: "image", widget: "refs-grid", maxItems: 2, label: "Bust and body", required: true, note: "clothes greyed, the body's face covered" },
    { key: "expressions", type: "image", widget: "upload", label: "Expressions", required: true, note: "her face with other expressions (the video prompt's @Image3)" },
    { key: "look", type: "json", widget: "json", label: "Her look", required: false, note: "how Neon writes her (src/lib/reels/prompts.ts ReelLook); none = no look words" },
    { key: "resolution", type: "select", widget: "cells", label: "Quality", options: ["480p", "720p"], default: "720p" },
    { key: "cutoutModel", type: "select", widget: "cells", label: "Cut out with", options: ["sam", "bria", "midjourney"], default: "sam" },
    { key: "samPrompt", type: "text", widget: "text", label: "What SAM 3 cuts out", required: false, maxLength: 200, note: "the SAM 3 cut-out's prompt; none = woman" },
    { key: "scene", type: "json", widget: "json", label: "The reel's read to reuse", required: false, note: "{ t, clipSeconds, box, why, clip }: trim, scene, sceneCheck and clip are skipped" },
    { key: "keyframe", type: "image", widget: "upload", label: "Keyframe to reuse", required: false },
    { key: "keyframeAt", type: "number", widget: "number", label: "The keyframe's time, seconds", required: false, note: "picked by hand (KP1): the frame is taken there; Neon's read then only gives the captions" },
    { key: "sceneAnswer", type: "text", widget: "textarea", label: "Neon's read of the reel to reuse", required: false, maxLength: 8000, note: "its answer as it came back: the scene call is skipped" },
    { key: "depth", type: "image", widget: "upload", label: "Depth map to reuse", required: false },
    { key: "paragraph", type: "text", widget: "textarea", label: "Meta prompt to reuse", required: false, maxLength: 8000 },
    { key: "prompt", type: "text", widget: "textarea", label: "The swap prompt, as written", required: false, maxLength: 12000 },
    { key: "swap", type: "image", widget: "upload", label: "Swap to reuse", required: false },
    { key: "cutout", type: "image", widget: "upload", label: "Cut-out to reuse", required: false },
    { key: "motion", type: "text", widget: "textarea", label: "Motion script to reuse", required: false, maxLength: 8000 },
    { key: "videoPrompt", type: "text", widget: "textarea", label: "Wan's prompt, as edited", required: false, maxLength: 16000, note: "KP3: sent to Wan as written (the motion script is not written again)" },
    { key: "wanRefs", type: "json", widget: "json", label: "Wan's inputs, as edited", required: false, note: "KP3: [{ url, type: image | video }] in order, sent to Wan as given" },
  ],
  steps: [
    { key: "trim", kind: "media", title: "Trim the reel", with: { op: "trim", video: "$inputs.reel", seconds: REEL_MAX_SECONDS }, retry: RETRY },
    {
      key: "scene", kind: "llm", title: "Neon picks the keyframe",
      with: { model: REEL_NEON, parts: [{ text: NEON_SCENE }, { file: "$steps.trim.outputs.url", kind: "video" }], reasoning: true, maxSeconds: REEL_MAX_SECONDS + 1 },
      retry: RETRY, timeoutS: 300,
    },
    script("sceneCheck", "Usable? Keyframe, captions", ["answer", "width", "height", "seconds"], ["t", "keep", "changes", "box", "clipSeconds", "why"]),
    { key: "keyframe", kind: "media", title: "Take the keyframe", with: { op: "frame", video: "$inputs.reel" }, retry: RETRY },
    { key: "clip", kind: "media", title: "Blur the captions", with: { op: "trim", video: "$inputs.reel" }, retry: RETRY },
    { key: "depth", kind: "model", title: "Depth Anything V2", with: { model: REEL_DEPTH }, retry: RETRY, timeoutS: 1800 },
    {
      key: "describe", kind: "llm", title: "Neon describes the keyframe as her",
      with: { model: REEL_NEON, parts: [{ text: "Neon's describe prompt with her look (src/lib/reels/prompts.ts neonDescribe)" }, { file: "$steps.keyframe.outputs.url", kind: "image" }], reasoning: true },
      retry: RETRY, timeoutS: 300,
    },
    script("paragraph", "Meta prompt", ["text", "given", "prompt"], ["paragraph", "from"]),
    script("swapPrompt", "Write the swap prompt", ["look", "paragraph", "prompt", "takes"], ["prompt", "takes"]),
    { key: "swaps", kind: "model", title: "Seedream 5.5 Edit", map: "$steps.swapPrompt.outputs.takes", concurrency: 1, with: { model: REEL_SWAP }, retry: RETRY, timeoutS: 1800, onError: "skip" },
    script("swapCheck", "The swap that came back", ["urls"], ["urls", "count"]),
    { key: "cutout", kind: "model", title: "Cut-out", with: { model: REEL_CUTOUT }, retry: RETRY, timeoutS: 1800 },
    // 12-01: the room Bria leaves under the see-through part erased to white before Wan (media.ts `clean`; free)
    // SAM 3: the cut-out from her mask (`maskcut`); Bria / Midjourney: the room they leave hidden erased to white (`clean`)
    { key: "cleanCut", kind: "media", title: "The cut-out for Wan", with: { op: "clean" }, retry: RETRY, timeoutS: 300 },
    {
      key: "motion", kind: "llm", title: "Neon writes the motion script",
      with: { model: REEL_NEON, parts: [{ text: NEON_MOTION }, { file: "$steps.clip.outputs.url", kind: "video" }], reasoning: true, maxSeconds: REEL_MAX_SECONDS + 1 },
      retry: RETRY, timeoutS: 300,
    },
    script("motionCheck", "Check the motion script", ["text"], ["motion"]),
    script("videoPrompt", "Write the video prompt", ["look", "motion"], ["prompt"]),
    {
      key: "video", kind: "model", title: "Wan 3.0 Prime",
      // the estimate: the quality asked, at the longest clip (the clip's own length is known only at the run)
      with: { model: REEL_VIDEO, resolution: "$inputs.resolution", ratio: "9:16", audio: true, budget: { duration: REEL_MAX_SECONDS } },
      retry: RETRY, timeoutS: 5400,
    },
  ],
  outputs: [
    { key: "video", from: "$steps.video.outputs.video" },
    { key: "cutout", from: "$steps.cutout.outputs.url" },
  ],
};
