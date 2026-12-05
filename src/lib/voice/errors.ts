// RV1a (2026-12-05, docs/VOICE.md): the engine's failures → the route's JSON — PURE (scripts/voice-golden.mts).
// { status, error (a sentence for the person), code }. Never a stack, never a key: an ElevenLabs answer is reduced to
// its own short message (capped), anything unknown to one plain sentence (the detail goes to the server log only).
import { SayError } from "@/lib/voice-engine/pipeline/say";

export type VoiceFailure = { status: number; error: string; code: string };

export const VOICE_REWRITE_MISSING = "The rewrite isn't set up on this server yet (CLAUDE_GATEWAY_URL + CLAUDE_GATEWAY_TOKEN) — or turn Rewrite out loud off.";
export const VOICE_FAILED = "The voice couldn't be made this time — try again.";

/** ElevenLabs' own message from "ElevenLabs <status>: <body>" (its JSON `detail.message` / `detail`), capped. */
function elevenDetail(body: string): string {
  try {
    const j = JSON.parse(body) as { detail?: unknown };
    const d = j?.detail;
    const m = typeof d === "string" ? d : d && typeof d === "object" ? (d as { message?: unknown }).message : null;
    if (typeof m === "string" && m.trim()) return m.trim().slice(0, 200);
  } catch {
    /* not JSON */
  }
  return "";
}

export function voiceFailureOf(err: unknown): VoiceFailure {
  if (err instanceof SayError) {
    const status = err.status >= 400 && err.status < 600 ? err.status : 500;
    if (err.code === "not_configured") return { status: 503, error: VOICE_REWRITE_MISSING, code: err.code };
    return { status, error: err.message, code: err.code };
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (/ELEVENLABS_API_KEY is not configured/.test(msg)) return { status: 503, error: "The voices aren't set up on this server yet (ELEVENLABS_API_KEY).", code: "not_configured" };
  const el = /^ElevenLabs (\d{3}):\s*([\s\S]*)$/.exec(msg);
  if (el) {
    const http = Number(el[1]);
    const detail = elevenDetail(el[2] ?? "") || (el[2] ?? "").trim().slice(0, 200);
    if (http === 401 || http === 403) return { status: 502, error: `ElevenLabs refused Lab's key (HTTP ${http}).`, code: "elevenlabs_refused" };
    if (http === 429) return { status: 429, error: "ElevenLabs is busy or the quota is used up — try again later.", code: "elevenlabs_busy" };
    return { status: 502, error: `ElevenLabs couldn't say the line (HTTP ${http})${detail ? `: ${detail}` : "."}`, code: "elevenlabs_failed" };
  }
  if (/^ElevenLabs did not answer/.test(msg)) return { status: 504, error: msg.slice(0, 200), code: "elevenlabs_timeout" };
  return { status: 500, error: VOICE_FAILED, code: "failed" };
}
