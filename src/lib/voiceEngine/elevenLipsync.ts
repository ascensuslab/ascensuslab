// ELS1 (2026-12-22, docs/changes/2026-12-22-eleven-lipsync-els1.md): Eleven Lipsync, ElevenLabs' own lip-sync model, as a
// second lip-sync of Dubbing + Lip-sync. The API — https://elevenlabs.io/docs/eleven-api/guides/cookbooks/lipsync :
//   POST /v1/lipsync (multipart: video_url, audio_url, model_id, reference) → 202, the job { lipsync_id, status … }
//   GET  /v1/lipsync/{id} → status preparing | queued | processing | completed | failed, outputs.synced_video = a signed
//        MP4 (≥ 1 h) once completed, error { code, message, retryable } once failed
// Two jobs at once on a self-serve plan (a third is a 429: it waits its turn, turn.ts). Billed on the video's seconds; a
// failed job is not billed. The key (ELEVENLABS_API_KEY) needs the Lipsync permission and never leaves the server.
// SERVER ONLY (the pure parts are exported for the golden).
import { dubErrorKind } from "@/lib/dubbing/model";
import { DubV2Refusal, dubErrorOf, elevenSend, READ_TIMEOUT_MS, WRITE_TIMEOUT_MS } from "@/lib/voiceEngine/dubV2";
import { BusyError } from "@/lib/voiceEngine/turn";

export const EL_LIPSYNC_MODEL = "eleven_lipsync_v1";
type Env = Record<string, string | undefined>;

/** the job's multipart fields, in a fixed order. Pure. */
export const lipFormOf = (o: { video: string; audio: string; reference: string }): [string, string][] => [
  ["video_url", o.video],
  ["audio_url", o.audio],
  ["model_id", EL_LIPSYNC_MODEL],
  ["reference", o.reference.slice(0, 500)],
];

/** what a failed job's error code means, in words that say what to do (an unlisted one: ElevenLabs' own message) */
const JOB_WORDS: Readonly<Record<string, string>> = {
  audio_longer_than_video: "the voice is longer than the reel. Shorten the line, or lip-sync with LatentSync.",
  source_too_long: "this reel is too long for it.",
  source_media_unreadable: "it couldn't read the reel or the voice.",
  source_download_failed: "it couldn't download the reel or the voice. Try again.",
  no_audio: "there is no voice in the audio.",
};
export type ElevenLipLook = { state: "working" | "done" | "failed"; url: string | null; error: string | null; queued?: true };
/** GET /v1/lipsync/{id}'s answer → ours. Pure. */
export function lipLookOf(j: unknown): ElevenLipLook {
  const o = (j && typeof j === "object" ? j : {}) as { status?: unknown; outputs?: { synced_video?: unknown } | null; error?: unknown };
  if (o.status === "failed") {
    const e = dubErrorOf(o.error);
    return { state: "failed", url: null, error: (e?.code && JOB_WORDS[e.code]) || e?.message.slice(0, 300) || "it failed" };
  }
  if (o.status === "completed") {
    const url = o.outputs?.synced_video;
    return typeof url === "string" && /^https:\/\//i.test(url) ? { state: "done", url, error: null } : { state: "failed", url: null, error: "it finished with no video" };
  }
  return { state: "working", url: null, error: null, ...(o.status === "queued" ? { queued: true as const } : {}) };
}

/** a thrown error of this client → the route's answer, in words for the person. Pure. */
export function lipFailureOf(err: unknown): { status: number; error: string; code: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (/ELEVENLABS_API_KEY is not configured/.test(msg)) return { status: 503, error: "it isn't set up on this server yet (ELEVENLABS_API_KEY).", code: "not_configured" };
  if (/^ElevenLabs did not answer/.test(msg)) return { status: 504, error: "ElevenLabs didn't answer in time.", code: "elevenlabs_timeout" };
  const el = /^ElevenLabs (\d{3})(?: \[([a-z0-9_]+)\])?:\s*([\s\S]*)$/.exec(msg);
  if (!el) return { status: 502, error: msg.slice(0, 200) || "it failed", code: "failed" };
  const http = Number(el[1]);
  const code = el[2] ?? "";
  const detail = el[3].trim();
  if (code === "missing_permissions" || /missing the permission/i.test(detail)) return { status: 502, error: "Lab's ElevenLabs key isn't allowed to lip-sync yet: in ElevenLabs › API keys, give the key the Lipsync permission (read and write).", code: "missing_permissions" };
  if (dubErrorKind(`${code} ${detail}`) === "quota") return { status: 402, error: "there aren't enough ElevenLabs credits left. Top up ElevenLabs.", code: "quota" };
  if (http === 401 || http === 403) return { status: 502, error: `ElevenLabs refused Lab's key (HTTP ${http}).`, code: "elevenlabs_refused" };
  return { status: 502, error: `ElevenLabs answered HTTP ${http}${detail ? `: ${detail.slice(0, 200)}` : "."}`, code: "elevenlabs_failed" };
}

const orBusy = (e: unknown): unknown => (e instanceof DubV2Refusal && e.busy ? new BusyError(e.message) : e);

/** start Eleven Lipsync on a reel and a voice (both public https files) → its job's id. A paid POST is never sent twice;
 *  no slot free = BusyError, nothing started */
export async function startElevenLipsync(o: { video: string; audio: string; reference: string }, env: Env = process.env): Promise<string> {
  const form = new FormData();
  for (const [k, v] of lipFormOf(o)) form.append(k, v);
  const j = (await elevenSend("/v1/lipsync", { method: "POST", body: form }, WRITE_TIMEOUT_MS, env).catch((e) => {
    throw orBusy(e);
  })) as { lipsync_id?: unknown } | null;
  if (typeof j?.lipsync_id !== "string" || !/^[A-Za-z0-9_-]{6,100}$/.test(j.lipsync_id)) throw new Error("ElevenLabs 502: no lip-sync id came back.");
  return j.lipsync_id;
}

/** the job looked at (`url` = ElevenLabs' signed link, to copy to our storage); too busy to answer = BusyError */
export async function readElevenLipsync(id: string, env: Env = process.env): Promise<ElevenLipLook> {
  return lipLookOf(
    await elevenSend(`/v1/lipsync/${encodeURIComponent(id)}`, { method: "GET" }, READ_TIMEOUT_MS, env).catch((e) => {
      throw orBusy(e);
    }),
  );
}
