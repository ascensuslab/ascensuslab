// Recipe · Upscale · BytePlus — a clip (≤ 60 s, measured first) or a finished video's file → one run of the BytePlus
// Video Upscaler. The run's inputs are the built-in "upscale" definition's (src/lib/workflows/builtins/upscale.ts).
import { on } from "./fields";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = {
  model: "byteplus/video/upscaler",
  /** the longest clip it takes, seconds */
  maxSeconds: 60,
  toolVersion: "standard",
  bitrate: "high",
  scene: "common",
  fps: 60,
} as const;

export const upscale: Recipe = {
  slug: "upscale",
  name: "Upscale · BytePlus",
  settings: SETTINGS,
  outline: { slug: "upscale", version: 3 },
  finals: ["upscale"],
  async run({ input, node, skip }) {
    const measure = await node("measure", { video: input("source"), maxSeconds: SETTINGS.maxSeconds });
    if (!on(measure.seconds)) {
      await skip("upscale");
      return { video: null };
    }
    const out = await node("upscale", {
      model: SETTINGS.model,
      video_url: input("source"),
      tool_version: SETTINGS.toolVersion,
      resolution: input("resolution"),
      bitrate_level: SETTINGS.bitrate,
      scene: SETTINGS.scene,
      fps: SETTINGS.fps,
      characterId: input("characterId"),
      budget: { inputSeconds: SETTINGS.maxSeconds },
    });
    return { video: out.video ?? null };
  },
};
