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
  // Advanced source-identity controls. The driving video conditions the SCAIL
  // samplers as a raw half-res "pose" latent — expressions AND the source
  // person's identity ride the same signal. poseStrength scales it;
  // poseEnd < 1 stops it before the late denoise steps where fine facial
  // detail forms (less source-face bleed, motion kept). 1/1 = the tuned graph.
  poseStrength?: number;
  poseEnd?: number;
  // Optional generation prompt → node 283 "CR Text" in the sky graph. The
  // deployed graph ships with an EMPTY prompt, so absent/blank sends nothing
  // and the payload stays byte-identical to before this field existed.
  prompt?: string;
};

// The three WanSCAILToVideo chunk samplers in the deployed sky graph — the
// builder's schema-validated raw_overrides escape hatch patches all three
// identically (one chunk each; identical settings keep chunks coherent).
const SCAIL_NODES = ["215", "216", "217"] as const;

// Range + validation shared by /api/video and /api/bulk/{batch,generate-video}
// so studio and bulk can never drift. poseEnd < 0.2 would strip nearly all
// motion guidance; poseStrength caps at 2 (schema allows 10, nothing sane does).
export const POSE_RANGES = {
  poseStrength: { min: 0.2, max: 2 },
  poseEnd: { min: 0.2, max: 1 },
} as const;

export function checkPoseOverride(
  name: keyof typeof POSE_RANGES,
  v: unknown,
): { ok: true; value: number | undefined } | { ok: false; error: string } {
  if (v == null) return { ok: true, value: undefined };
  const n = Number(v);
  const r = POSE_RANGES[name];
  if (!Number.isFinite(n) || n < r.min || n > r.max) {
    return { ok: false, error: `${name} must be between ${r.min} and ${r.max}` };
  }
  return { ok: true, value: n };
}

// Prompt validation shared by /api/video and /api/bulk/{batch,generate}-video.
// Blank collapses to undefined (= graph default); the cap only guards against
// pasting a novel into a text column.
export const VIDEO_PROMPT_MAX = 1000;

export function checkVideoPrompt(
  v: unknown,
): { ok: true; value: string | undefined } | { ok: false; error: string } {
  if (v == null) return { ok: true, value: undefined };
  if (typeof v !== "string") return { ok: false, error: "prompt must be a string" };
  const t = v.trim();
  if (!t) return { ok: true, value: undefined };
  if (t.length > VIDEO_PROMPT_MAX) {
    return { ok: false, error: `prompt must be at most ${VIDEO_PROMPT_MAX} characters` };
  }
  return { ok: true, value: t };
}

export function buildSkySubmit(i: SkyInput): {
  sky: Record<string, unknown>;
  params: Record<string, unknown>;
  prompt: string;
} {
  // Only send overrides that differ from the tuned defaults — an untouched
  // slider leaves the payload byte-identical to before this feature existed.
  const pose: Record<string, number> = {};
  if (i.poseStrength != null && i.poseStrength !== 1) pose.pose_strength = i.poseStrength;
  if (i.poseEnd != null && i.poseEnd !== 1) pose.pose_end = i.poseEnd;
  const hasPose = Object.keys(pose).length > 0;
  const promptText = i.prompt?.trim() || "";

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
    ...(hasPose
      ? { raw_overrides: Object.fromEntries(SCAIL_NODES.map((n) => [n, { ...pose }])) }
      : {}),
    ...(promptText ? { prompt: promptText } : {}),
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
    ...(pose.pose_strength != null ? { poseStrength: pose.pose_strength } : {}),
    ...(pose.pose_end != null ? { poseEnd: pose.pose_end } : {}),
    ...(promptText ? { prompt: promptText } : {}),
  };
  return {
    sky,
    params,
    prompt: `[video] ${i.maxSeconds}s ${i.width}×${i.height}${promptText ? ` — ${promptText}` : ""}`,
  };
}
