// The system workflow "Upscale · BytePlus", version 3 (RAW, 2026-10-07): no LLM call and no logic around one — the
// clip measured, then one run of the BytePlus Video Upscaler model with today's fixed settings (version 2's steps; the
// model step titled by its own name, like the other three).
//   measure → upscale (model, once the clip is measured)
import type { WorkflowDefinition } from "@/lib/workflows/types";

export const definition: WorkflowDefinition = {
  name: "Upscale · BytePlus",
  slug: "upscale",
  version: 3,
  description: "Today's Upscale bar from raw building blocks: a clip (≤ 60 s, measured first) or a finished video's file, a resolution, the video's character (its page and the feed), then one run of the BytePlus Video Upscaler model.",
  inputs: [
    {
      key: "source", type: "video", widget: "clip", label: "Clip", required: true, maxSeconds: 60,
      note: "a clip of yours or a finished video's file; Reuse fills it from the video's row",
    },
    {
      key: "characterId", type: "character", widget: "character", label: "Character", required: false,
      note: "the video's character (Reuse fills it from the source video's row): the upscale lands on its page",
    },
    { key: "resolution", type: "select", widget: "cells", label: "Resolution", options: ["720p", "1080p"], default: "720p" },
  ],
  steps: [
    { key: "measure", kind: "measure", title: "Measure the clip", with: { video: "$inputs.source", maxSeconds: 60 } },
    {
      key: "upscale", kind: "model", title: "BytePlus Video Upscaler",
      with: {
        model: "byteplus/video/upscaler",
        video_url: "$inputs.source",
        tool_version: "standard",
        resolution: "$inputs.resolution",
        bitrate_level: "high",
        scene: "common",
        fps: 60,
        characterId: "$inputs.characterId",
        budget: { inputSeconds: 60 },
      },
      when: "$steps.measure.outputs.seconds",
      retry: { on: "transient", times: 1 }, // E1: once more on a timeout / an unreachable LLM / "Ran out of time" (never a refusal or a decline)
      timeoutS: 5400,
    },
  ],
  outputs: [{ key: "video", from: "$steps.upscale.outputs.video" }],
};
