// The system workflow "Reel · depth swap", version 1 (RL1, 2026-11-30): the approved Aria reel recipe of 2026-11-30, for
// any character, every step on the worker. Its recipe is src/lib/recipes/reel.ts (the code that runs); this file is the
// outline a run snapshots (the steps History shows, their kinds, retries and timeouts) and the run's inputs.
//   trim (ffmpeg) → scene (Neon watches the reel) → sceneCheck → keyframe (ffmpeg) → describe (Neon, the keyframe as her)
//   → descCheck → clip (ffmpeg, captions blurred) → motion (Neon, second by second) → motionCheck ‖ gate 1: the source
//   → depth (Depth Anything V2) → swapPrompt → swaps (Seedream 5.5, one per take) → judge (Neon picks the take)
//                                                                                     ‖ gate 2: pick a take
//   → picked → cutout (Bria RMBG 2.0) → [backed] → videoPrompt → video (Wan 3.0 Prime) → export (ffmpeg, the 1×4)
// backing "room" (RL2): after depth, plate (Seedream 5.5 erases the woman from the keyframe) → plateCheck (Neon: any
// person?) → plateOk; after the cut-out, backed (sharp: the cut-out laid on the plate, one opaque PNG = @Image1);
// backing "white": no plate, backed lays the cut-out on plain white
// One click = no gates: Neon's scene verdict approves the source, Neon's judge picks the take. With review on, the run
// is made with stop_after = REEL_GATES.source and continued with stop_after = REEL_GATES.pick (a person's `pick` wins).
import { NEON_MOTION, NEON_PERSON, NEON_SCENE } from "@/lib/reels/prompts";
import type { StepSpec, WorkflowDefinition } from "@/lib/workflows/types";

export const REEL_NEON = "google/gemini-4-neon";
export const REEL_DEPTH = "depth-anything/depth-anything-v2/depth-estimation";
export const REEL_SWAP = "bytedance/seedream-v5.5/edit";
export const REEL_CUTOUT = "bria/rmbg-2.0/remove-background";
export const REEL_VIDEO = "alibaba/wan-3.0-prime/reference-to-video";
/** the longest clip: Wan's reference video takes ≤ 15 s; the recipe sends whole seconds, at most 14 (Bartolic, 11-30) */
export const REEL_MAX_SECONDS = 14;
/** the gates: the run pauses after these steps */
export const REEL_GATES = { source: "motionCheck", pick: "judge" } as const;

const RETRY = { on: "transient", times: 1 } as const;
const code = "// runs in src/lib/recipes/reel.ts";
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
  name: "Reel · depth swap",
  slug: "reel",
  version: 1,
  description: "A reel and her pictures → her in the reel: Neon reads it, a depth-map swap (2 takes), a cut-out, then Wan 3.0 Prime copies the reel's motion. One click: Neon approves the source and picks the take; with review on, the run pauses at both.",
  inputs: [
    { key: "clip", type: "video", widget: "clip", label: "Reel", required: true, note: "the reel on our storage (a Saved or Trending copy)" },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    { key: "face", type: "image", widget: "upload", label: "Face", required: true, note: "her face, the only face picture" },
    { key: "expressions", type: "image", widget: "upload", label: "Expressions", required: true, note: "her face with other expressions (2×2)" },
    { key: "bodyRefs", type: "list", item: "image", widget: "refs-grid", maxItems: 4, label: "Body", required: true, note: "her body: bust and full body, clothes greyed, face covered" },
    { key: "look", type: "json", widget: "json", label: "Her look", required: false, note: "hair, figure, tattoos, age line, how Neon writes her (src/lib/reels/prompts.ts ReelLook)" },
    { key: "resolution", type: "select", widget: "cells", label: "Resolution", options: ["480p", "720p"], default: "480p" },
    { key: "takes", type: "number", widget: "number", label: "Swap takes", min: 1, max: 4, default: 2 },
    { key: "pick", type: "number", widget: "number", label: "Take in use", min: 1, max: 4, required: false, note: "set at the second gate" },
    { key: "backing", type: "select", widget: "cells", label: "Her backing", options: ["cutout", "room", "white"], default: "cutout", note: "cutout = Bria's cut-out as it comes · room = laid on the reel's own room, the woman erased · white = laid on plain white" },
  ],
  steps: [
    { key: "trim", kind: "media", title: "Trim the reel", with: { op: "trim", video: "$inputs.clip", seconds: REEL_MAX_SECONDS }, retry: RETRY },
    {
      key: "scene", kind: "llm", title: "Neon reads the reel",
      with: { model: REEL_NEON, parts: [{ text: NEON_SCENE }, { file: "$steps.trim.outputs.url", kind: "video" }], reasoning: true, maxSeconds: REEL_MAX_SECONDS + 1 },
      retry: RETRY, timeoutS: 300,
    },
    script("sceneCheck", "Usable? Keyframe, captions", ["answer", "width", "height", "seconds"], ["t", "keep", "changes", "box", "clipSeconds", "why"]),
    { key: "keyframe", kind: "media", title: "Take the keyframe", with: { op: "frame", video: "$inputs.clip" }, retry: RETRY },
    {
      key: "describe", kind: "llm", title: "Neon describes the keyframe as her",
      with: { model: REEL_NEON, parts: [{ text: "Neon's describe prompt with her look (src/lib/reels/prompts.ts neonDescribe)" }, { file: "$steps.keyframe.outputs.url", kind: "image" }], reasoning: true },
      retry: RETRY, timeoutS: 300,
    },
    script("descCheck", "Check the description", ["text"], ["description"]),
    { key: "clip", kind: "media", title: "Blur the captions", with: { op: "trim", video: "$inputs.clip" }, retry: RETRY },
    {
      key: "motion", kind: "llm", title: "Neon writes the motion script",
      with: { model: REEL_NEON, parts: [{ text: NEON_MOTION }, { file: "$steps.clip.outputs.url", kind: "video" }], reasoning: true, maxSeconds: REEL_MAX_SECONDS + 1 },
      retry: RETRY, timeoutS: 300,
    },
    script("motionCheck", "Check the motion script", ["text"], ["motion"]),
    { key: "depth", kind: "model", title: "Depth Anything V2", with: { model: REEL_DEPTH }, retry: RETRY, timeoutS: 1800 },
    // backing "room": the reel's own room without the woman, checked empty by Neon (skipped for "cutout")
    { key: "plate", kind: "model", title: "Seedream 5.5 · the empty room", with: { model: REEL_SWAP }, retry: RETRY, timeoutS: 1800 },
    {
      key: "plateCheck", kind: "llm", title: "Neon checks the room is empty",
      with: { model: REEL_NEON, parts: [{ text: NEON_PERSON }, { file: "$steps.plate.outputs.url", kind: "image" }] },
      retry: RETRY, timeoutS: 300,
    },
    script("plateOk", "The room is empty", ["answer"], ["empty"]),
    script("swapPrompt", "Write the swap prompt", ["look", "description", "takes"], ["prompt", "takes"]),
    // a refused or failed take is left out (null), not the reel: the reel fails only when every take did (`picked`)
    { key: "swaps", kind: "model", title: "Seedream 5.5", map: "$steps.swapPrompt.outputs.takes", concurrency: 4, with: { model: REEL_SWAP }, retry: RETRY, timeoutS: 1800, onError: "skip" },
    {
      key: "judge", kind: "llm", title: "Neon picks the take",
      with: { model: REEL_NEON, parts: [{ text: "Neon's judge prompt with her look (src/lib/reels/prompts.ts neonJudge)" }, { file: "$steps.keyframe.outputs.url", kind: "image" }, { file: "$inputs.face", kind: "image" }], reasoning: true },
      retry: RETRY, timeoutS: 300, onError: "skip",
    },
    script("picked", "The take in use", ["pick", "urls", "judge", "sent"], ["url", "take", "by"]),
    { key: "cutout", kind: "model", title: "Bria RMBG 2.0", with: { model: REEL_CUTOUT }, retry: RETRY, timeoutS: 1800 },
    { key: "backed", kind: "media", title: "Her on her backing", with: { op: "backing" }, retry: RETRY },
    script("videoPrompt", "Write the video prompt", ["look", "motion", "backing"], ["prompt"]),
    {
      key: "video", kind: "model", title: "Wan 3.0 Prime",
      // the estimate: the resolution asked, at the longest clip (the clip's own length is known only at the run)
      with: { model: REEL_VIDEO, resolution: "$inputs.resolution", ratio: "9:16", audio: true, budget: { duration: REEL_MAX_SECONDS } },
      retry: RETRY, timeoutS: 5400,
    },
    { key: "export", kind: "media", title: "The 1×4 export", with: { op: "export" }, retry: RETRY, onError: "skip" },
  ],
  outputs: [
    { key: "video", from: "$steps.video.outputs.video" },
    { key: "export", from: "$steps.export.outputs.url" },
  ],
};
