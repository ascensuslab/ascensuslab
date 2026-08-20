import { VIDEO_PRESETS } from "@/lib/video-presets";

// SKY submit-payload builder — the ONE place the sky payload, the persisted
// params, and the prompt line are assembled, so /api/video (studio) and
// /api/bulk/generate-video (bulk Videos mode) can never drift. Validation
// stays in the routes (their error surfaces differ); construction lives here.

export const SKY_MAX_SECONDS = 20;

// Preset whitelist as "WxH" strings — derived from the one ladder copy in
// video-presets.ts (all /32; see the edge-band bug note there).
export const SKY_PRESET_SET = new Set(VIDEO_PRESETS.map((p) => `${p.w}x${p.h}`));

export type SkyInput = {
  videoUrl: string; // driving video (its audio carries into the output)
  imageUrl: string; // character reference — exactly one image
  width: number;
  height: number;
  fps: number; // 20 or 30 — output is always fps×2 after interpolation
  maxSeconds: number;
  seed: number;
  // Phase X: character WAN LoRA — worker downloads it (public HF only) and
  // injects a LoraLoaderModelOnly after the motion LoRA in the sky graph.
  wanLoraUrl?: string;
  wanLoraStrength?: number;
};

export function buildSkySubmit(i: SkyInput): {
  sky: Record<string, unknown>;
  params: Record<string, unknown>;
  prompt: string;
} {
  const sky = {
    driving_video: i.videoUrl,
    ref_image: i.imageUrl,
    width: i.width,
    height: i.height,
    fps: i.fps,
    max_duration_seconds: i.maxSeconds,
    seed: i.seed,
    ...(i.wanLoraUrl
      ? { wan_lora_url: i.wanLoraUrl, wan_lora_strength: i.wanLoraStrength }
      : {}),
  };
  const params = {
    video: true, // media-type flag for the UI (cards/history render <video>)
    videoUrl: i.videoUrl,
    imageUrl: i.imageUrl,
    width: i.width,
    height: i.height,
    maxSeconds: i.maxSeconds,
    seed: i.seed,
    fps: i.fps,
    ...(i.wanLoraUrl
      ? { wanLoraUrl: i.wanLoraUrl, wanLoraStrength: i.wanLoraStrength }
      : {}),
  };
  return { sky, params, prompt: `[video] ${i.maxSeconds}s ${i.width}×${i.height}` };
}
