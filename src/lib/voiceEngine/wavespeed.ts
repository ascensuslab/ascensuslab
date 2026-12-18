// VE1 (2026-12-12) — TEMPORARY. LatentSync on WaveSpeed until LatentSync is on Atlas (the owner, 12-12: "a temporary
// wavespeed key … only connected for latentsync lipsync … until we switch to atlas"); HW2 (2026-12-12) adds Depth
// Anything V3 video for Motion control's Depth map (no video depth model on Atlas), until there is one on Atlas.
// Not a provider: no catalog, no per-user key, no workflow node. The app's own key WAVESPEED_API_KEY (server env).
// Moving to Atlas = LIP_MODELS' latentsync row gets its Atlas id (lib/voiceEngine/model.ts) / the depth step becomes a
// model step, this file goes.
// API: POST /api/v3/<model path> { … } → data.id; GET /api/v3/predictions/{id}/result → data.status (created ·
// processing · completed · failed), data.outputs[0], data.error.
import { isBusyRefusal } from "@/lib/voiceEngine/turn";
import { WS_DUB_MODEL } from "@/lib/voiceEngine/model";

const BASE = "https://api.wavespeed.ai/api/v3";
const MODEL_PATH = "wavespeed-ai/latentsync";
/** Depth Anything V3 video: { video, colormap } → a depth video at the clip's size and length, its sound kept
 *  (grayscale: near = white, far = black); $0.005 a second, 3 s at least */
export const DEPTH_MODEL_PATH = "wavespeed-ai/depth-anything-v3/video";
export const DEPTH_NAME = "Depth Anything V3 · WaveSpeed";
const TIMEOUT_MS = 30_000;

export const WAVESPEED_MISSING = "LatentSync isn't set up on this server yet (WAVESPEED_API_KEY).";

export class WaveSpeedError extends Error {
  /** `busy` (VE7): WaveSpeed's rate or concurrency limit — nothing was started, the lip-sync waits its turn */
  constructor(message: string, readonly status: number, readonly busy = false) {
    super(message);
  }
}

/** `queued` (VE7): taken but not begun (WaveSpeed runs only so many at once per account level, the rest wait there) */
export type WaveSpeedJob = { state: "working" | "done" | "failed"; url: string | null; error: string | null; queued?: true };

const keyOf = (env: Record<string, string | undefined>): string => {
  const k = env.WAVESPEED_API_KEY?.trim();
  if (!k) throw new WaveSpeedError(WAVESPEED_MISSING, 503);
  return k;
};

async function call(path: string, init: RequestInit, env: Record<string, string | undefined>): Promise<Record<string, unknown>> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${keyOf(env)}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => null)) as { data?: unknown; message?: unknown; code?: unknown } | null;
  if (!res.ok) {
    const why = typeof j?.message === "string" && j.message ? j.message : `HTTP ${res.status}`;
    throw new WaveSpeedError(`WaveSpeed ${res.status}: ${why}`, res.status === 401 || res.status === 403 ? 503 : 502, isBusyRefusal({ http: res.status, codes: [j?.code === undefined ? null : String(j.code)], text: why }));
  }
  return j?.data && typeof j.data === "object" ? (j.data as Record<string, unknown>) : {};
}

async function start(path: string, body: Record<string, unknown>, env: Record<string, string | undefined>): Promise<string> {
  const d = await call(`/${path}`, { method: "POST", body: JSON.stringify(body) }, env);
  if (typeof d.id !== "string" || !/^[A-Za-z0-9_-]{6,80}$/.test(d.id)) throw new WaveSpeedError("WaveSpeed 502: no prediction id came back.", 502);
  return d.id;
}

/** start LatentSync on a video and an audio (both public https files) → WaveSpeed's prediction id */
export async function startLatentSync(video: string, audio: string, env: Record<string, string | undefined> = process.env): Promise<string> {
  return start(MODEL_PATH, { video, audio }, env);
}

/** VX3: start WaveSpeed's AI Video Translator on a reel (a public https file), into its `target` language (wsTargetOf),
 *  each speaker's voice cloned, the music kept → WaveSpeed's prediction id. Its answer = [the dubbed video, subtitles]. */
export async function startVideoTranslator(video: string, target: string, env: Record<string, string | undefined> = process.env): Promise<string> {
  return start(WS_DUB_MODEL, { video, target_language: target, source_language: "auto", background: "keep", voice: "clone" }, env);
}

/** start Depth Anything V3 on a video (a public https file) → WaveSpeed's prediction id */
export async function startDepth(video: string, env: Record<string, string | undefined> = process.env): Promise<string> {
  return start(DEPTH_MODEL_PATH, { video, colormap: "grayscale" }, env);
}

/** a prediction's state (any model's); `url` = WaveSpeed's output link (to copy to our storage — theirs expires) */
export async function readWaveSpeed(id: string, env: Record<string, string | undefined> = process.env): Promise<WaveSpeedJob> {
  const d = await call(`/predictions/${encodeURIComponent(id)}/result`, { method: "GET" }, env);
  return jobOf(d);
}
export const readLatentSync = readWaveSpeed;

/** WaveSpeed's answer → ours (PURE — scripts/voice-engine-golden.mts) */
export function jobOf(d: Record<string, unknown>): WaveSpeedJob {
  const s = typeof d.status === "string" ? d.status.toLowerCase() : "";
  // VX3: the translator answers [the video, its subtitles]: the video is the output, whatever the order
  const outs = Array.isArray(d.outputs) ? d.outputs.filter((x): x is string => typeof x === "string" && /^https:\/\//.test(x)) : [];
  const out = outs.find((x) => /\.(mp4|mov|webm|m4v)(\?|$)/i.test(x)) ?? outs.find((x) => !/\.(srt|vtt|txt|json)(\?|$)/i.test(x)) ?? null;
  if (s === "completed") return out ? { state: "done", url: out, error: null } : { state: "failed", url: null, error: "it finished with no video" };
  if (s === "failed") return { state: "failed", url: null, error: typeof d.error === "string" && d.error ? d.error : "it failed" };
  return { state: "working", url: null, error: null, ...(s === "created" ? { queued: true as const } : {}) };
}
