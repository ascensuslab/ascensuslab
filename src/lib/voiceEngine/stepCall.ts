// VE1 (2026-12-12): the Voice run's steps ask the app (Vercel) to do their ElevenLabs / WaveSpeed part. The run moves in
// the Trigger.dev task (docs/WORKER.md), but the voice keys and code live on Vercel (ELEVENLABS_API_KEY and the Claude
// gateway are the deploy Action's runtime env, WAVESPEED_API_KEY the project's), so the voice and lipsync nodes
// (lib/workflows/nodes/voice.ts) POST /api/webhooks/voice-step, signed: HMAC-SHA256 over "<ts>.<body>" with a key derived
// from ATLAS_KEY_SECRET (set on both sides), five minutes of skew. The base = ATLAS_WEBHOOK_BASE_URL (the Vercel domain
// the providers' webhooks already land on). SERVER ONLY.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { BUSY_CODE } from "@/lib/voiceEngine/turn";
import type { DubModel, LipModel } from "@/lib/voiceEngine/model";

export const STEP_PATH = "/api/webhooks/voice-step";
const SKEW_MS = 5 * 60_000;
const TIMEOUT_MS = 280_000;

export type StepOp =
  | { op: "say"; userId: string; actorId?: string; characterId: string; text: string; voiceId: string | null; spoken: boolean; place: string; preset: string }
  | { op: "dubStart"; userId: string; video: string; target: string; similarity: number; name: string; /** VE7: its project is there already: the language only */ projectId?: string; /** VX2: which Dubbing model (none = v2) */ model?: DubModel }
  | { op: "dubStatus"; userId: string; projectId: string; languageId: string; runId: string; /** VX2: for the words only */ model?: DubModel }
  | { op: "lipStart"; userId: string; video: string; audio: string; /** ELS1: which lip-sync (none = LatentSync) */ lip?: LipModel; /** ELS1: the run, written on the job at ElevenLabs */ runId?: string }
  | { op: "lipStatus"; userId: string; job: string; runId: string; /** ELS1: whose job it is (none = LatentSync) */ lip?: LipModel }
  // HW2: Motion control's Depth map (Depth Anything V3 on WaveSpeed, the app's key)
  | { op: "depthStart"; userId: string; video: string }
  | { op: "depthStatus"; userId: string; job: string; runId: string };

const keyOf = (env: Record<string, string | undefined>): Buffer => {
  const secret = env.ATLAS_KEY_SECRET?.trim();
  if (!secret || secret.length < 16) throw new Error("ATLAS_KEY_SECRET is missing: the voice step can't be signed.");
  return createHash("sha256").update(`voice-engine-step:${secret}`).digest();
};
export const signStep = (ts: string, body: string, env: Record<string, string | undefined> = process.env): string =>
  createHmac("sha256", keyOf(env)).update(`${ts}.${body}`).digest("hex");

/** the signature checked (true = this server's worker sent it, within the skew) */
export function verifyStep(ts: string | null, sig: string | null, body: string, now = Date.now(), env: Record<string, string | undefined> = process.env): boolean {
  if (!ts || !sig || !/^\d{10,16}$/.test(ts) || !/^[a-f0-9]{64}$/.test(sig)) return false;
  if (Math.abs(now - Number(ts)) > SKEW_MS) return false;
  const want = Buffer.from(signStep(ts, body, env), "hex");
  const got = Buffer.from(sig, "hex");
  return want.length === got.length && timingSafeEqual(want, got);
}

export class StepCallError extends Error {
  /** `busy` (VE7, voiceEngine/turn.ts): the provider has no slot free, nothing was started (`projectId` = the ElevenLabs
   *  project that exists already) — the one refusal a paid start may be asked again after */
  constructor(message: string, readonly transient: boolean, readonly busy = false, readonly projectId: string | null = null) {
    super(message);
  }
}

/** one signed call to the app; its JSON answer, or a StepCallError with the app's words */
export async function callStep<T>(op: StepOp, env: Record<string, string | undefined> = process.env): Promise<T> {
  const base = env.ATLAS_WEBHOOK_BASE_URL?.trim().replace(/\/+$/, "");
  if (!base || !/^https:\/\//i.test(base)) throw new StepCallError("ATLAS_WEBHOOK_BASE_URL is missing: the voice step can't reach the app.", false);
  const body = JSON.stringify(op);
  const ts = String(Date.now());
  let res: Response;
  try {
    res = await fetch(`${base}${STEP_PATH}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-voice-ts": ts, "x-voice-sig": signStep(ts, body, env) },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    throw new StepCallError(`the app could not be reached (${e instanceof Error ? e.message : String(e)})`, true);
  }
  const j = (await res.json().catch(() => null)) as (T & { error?: unknown; code?: unknown; projectId?: unknown }) | null;
  if (res.status === 429 && j?.code === BUSY_CODE) throw new StepCallError(typeof j.error === "string" && j.error ? j.error : "the provider is busy", true, true, typeof j.projectId === "string" && j.projectId ? j.projectId : null);
  if (!res.ok || !j) throw new StepCallError(typeof j?.error === "string" && j.error ? j.error : `the app answered ${res.status}`, res.status >= 500 || res.status === 429);
  return j;
}
