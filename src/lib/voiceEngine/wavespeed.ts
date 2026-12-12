// VE1 (2026-12-12) — TEMPORARY. LatentSync on WaveSpeed, the ONE thing this client does, until LatentSync is on Atlas
// (the owner, 12-12: "a temporary wavespeed key … only connected for latentsync lipsync … until we switch to atlas").
// Not a provider: no catalog, no per-user key, no workflow node. The app's own key WAVESPEED_API_KEY (server env).
// Moving to Atlas = LIP_MODELS' latentsync row gets its Atlas id (lib/voiceEngine/model.ts), this file goes.
// API: POST /api/v3/wavespeed-ai/latentsync { video, audio } → data.id; GET /api/v3/predictions/{id}/result →
// data.status (created · processing · completed · failed), data.outputs[0], data.error.
const BASE = "https://api.wavespeed.ai/api/v3";
const MODEL_PATH = "wavespeed-ai/latentsync";
const TIMEOUT_MS = 30_000;

export const WAVESPEED_MISSING = "LatentSync isn't set up on this server yet (WAVESPEED_API_KEY).";

export class WaveSpeedError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export type WaveSpeedJob = { state: "working" | "done" | "failed"; url: string | null; error: string | null };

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
  const j = (await res.json().catch(() => null)) as { data?: unknown; message?: unknown } | null;
  if (!res.ok) {
    const why = typeof j?.message === "string" && j.message ? j.message : `HTTP ${res.status}`;
    throw new WaveSpeedError(`WaveSpeed ${res.status}: ${why}`, res.status === 401 || res.status === 403 ? 503 : 502);
  }
  return j?.data && typeof j.data === "object" ? (j.data as Record<string, unknown>) : {};
}

/** start LatentSync on a video and an audio (both public https files) → WaveSpeed's prediction id */
export async function startLatentSync(video: string, audio: string, env: Record<string, string | undefined> = process.env): Promise<string> {
  const d = await call(`/${MODEL_PATH}`, { method: "POST", body: JSON.stringify({ video, audio }) }, env);
  if (typeof d.id !== "string" || !/^[A-Za-z0-9_-]{6,80}$/.test(d.id)) throw new WaveSpeedError("WaveSpeed 502: no prediction id came back.", 502);
  return d.id;
}

/** a prediction's state; `url` = WaveSpeed's output link (to copy to our storage — theirs expires) */
export async function readLatentSync(id: string, env: Record<string, string | undefined> = process.env): Promise<WaveSpeedJob> {
  const d = await call(`/predictions/${encodeURIComponent(id)}/result`, { method: "GET" }, env);
  return jobOf(d);
}

/** WaveSpeed's answer → ours (PURE — scripts/voice-engine-golden.mts) */
export function jobOf(d: Record<string, unknown>): WaveSpeedJob {
  const s = typeof d.status === "string" ? d.status.toLowerCase() : "";
  const out = Array.isArray(d.outputs) ? d.outputs.find((x): x is string => typeof x === "string" && /^https:\/\//.test(x)) ?? null : null;
  if (s === "completed") return out ? { state: "done", url: out, error: null } : { state: "failed", url: null, error: "it finished with no video" };
  if (s === "failed") return { state: "failed", url: null, error: typeof d.error === "string" && d.error ? d.error : "it failed" };
  return { state: "working", url: null, error: null };
}
