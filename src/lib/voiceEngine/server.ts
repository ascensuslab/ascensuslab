// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the app's half of a Voice run's steps (the signed
// /api/webhooks/voice-step; the run itself moves in the worker — lib/workflows/nodes/voice.ts): her line through
// RealVoice's sayForCharacter, a dub through ElevenLabs Dubbing v2 (VE2, dubV2.ts: started, then looked at until it is
// done: its FLAC turned into an MP3 on our storage for the lip-sync), LatentSync on WaveSpeed (started, then looked at:
// the video copied to our storage — WaveSpeed's link expires); HW2: Motion control's depth map, the same way on
// WaveSpeed (Depth Anything V3). SERVER ONLY.
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FileStore } from "@/lib/voice-engine/ports";
import { runBounded } from "@/lib/voice-engine/util/run";
import { R2_PUBLIC, putBytesToR2, streamUrlToR2 } from "@/lib/r2";
import { sayForCharacter } from "@/lib/voice/sayServer";
import { voiceFileKey } from "@/lib/voice/keys";
import { voicePublicUrl } from "@/lib/voice/herVoice";
import { voiceStoreMode } from "@/lib/voice/store";
import { WaveSpeedError, readLatentSync, readWaveSpeed, startDepth, startLatentSync, startVideoTranslator } from "@/lib/voiceEngine/wavespeed";
import { hwDepthKey } from "@/lib/happywan/model";
import { lookDubV2, startDubV2 } from "@/lib/voiceEngine/dubV2";
import { readElevenLipsync, startElevenLipsync } from "@/lib/voiceEngine/elevenLipsync";
import { WS_DUB_JOB, dubAudioKey, isWsDub, lipFileKey, reelSoundKey, wsTargetOf } from "@/lib/voiceEngine/model";
import type { StepOp } from "@/lib/voiceEngine/stepCall";

type Deps = { store: FileStore; admin: SupabaseClient };
type Op<K extends StepOp["op"]> = Extract<StepOp, { op: K }>;
export type StepState = { state: "working" | "done" | "failed"; error?: string | null };

/** her line in her voice (or the voice picked) → a public MP3 the lip-sync can read */
export async function sayStep(d: Deps, o: Op<"say">): Promise<{ audioUrl: string; spoken: string }> {
  const said = await sayForCharacter({
    admin: d.admin,
    store: d.store,
    ownerId: o.userId,
    // wave 4 A10: the cap (VOICE_DAILY_LINES a day) and the history's `by` are the person's, not the team account's
    actorId: o.actorId ?? o.userId,
    body: { characterId: o.characterId, voiceId: o.voiceId, text: o.text, preset: o.preset as "voice_note" | "video" | "dry", place: o.preset === "dry" ? null : o.place, engine: "auto", spoken: o.spoken, anyVoice: true },
  });
  const mode = voiceStoreMode();
  const pub = voicePublicUrl(mode, mode === "r2" ? R2_PUBLIC() : "", voiceFileKey(o.userId, said.id));
  if (!pub) throw new Error("her line is not on public storage, so the lip-sync can't read it");
  return { audioUrl: pub, spoken: said.spoken };
}

/** the reel's speech dubbed by ElevenLabs Dubbing v2 or v2.5 (VX2: the op's `model`, none = v2; the speaker's own
 *  voice, at the bar's speaker similarity), or VX3 by WaveSpeed's Video Translator */
export async function dubStartStep(o: Op<"dubStart">): Promise<{ projectId: string; languageId: string }> {
  // VX3: WaveSpeed's translator — one prediction (its id = the job's projectId); one already started is not started again
  if (isWsDub(o.model)) {
    if (o.projectId) return { projectId: o.projectId, languageId: WS_DUB_JOB };
    const target = wsTargetOf(o.target);
    if (!target) throw new WaveSpeedError("it can't dub into that language: pick another language or Dub model.", 400);
    return { projectId: await startVideoTranslator(o.video, target), languageId: WS_DUB_JOB };
  }
  return startDubV2({ sourceUrl: o.video, reference: o.name.slice(0, 200), target: o.target, similarity: o.similarity, model: o.model ?? null, projectId: o.projectId ?? null });
}

/** the dub looked at; done = its audio (ElevenLabs' FLAC) as an MP3 on our storage. DF1: a failure says whether
 *  ElevenLabs thinks the same reel could work when sent again (the node then sends it once more) */
export async function dubStatusStep(o: Op<"dubStatus">): Promise<StepState & { audioUrl?: string; retryable?: boolean }> {
  // VX3: WaveSpeed's translator: done = its dubbed video's sound as an MP3 on our storage (the lip-sync puts it on the
  // reel itself); a failure is never sent again by itself (it may have been paid)
  if (o.languageId === WS_DUB_JOB || isWsDub(o.model)) {
    const j = await readWaveSpeed(o.projectId);
    if (j.state === "failed") return { state: "failed", error: j.error, retryable: false };
    if (j.state !== "done" || !j.url) return { state: "working" };
    return { state: "done", audioUrl: await audioOf(j.url, dubAudioKey(o.userId, o.runId, o.projectId), "mp4") };
  }
  const look = await lookDubV2(o.projectId, o.languageId);
  if (look.state === "failed") return { state: "failed", error: look.error, retryable: look.retryable === true };
  if (look.state !== "done" || !look.audioUrl) return { state: "working" };
  return { state: "done", audioUrl: await audioOf(look.audioUrl, dubAudioKey(o.userId, o.runId, o.languageId), "flac") };
}

/** the lip-sync started: LatentSync on WaveSpeed (TEMPORARY), or ELS1 Eleven Lipsync (the op's `lip`) */
export async function lipStartStep(o: Op<"lipStart">): Promise<{ job: string }> {
  if (o.lip === "eleven") return { job: await startElevenLipsync({ video: o.video, audio: o.audio, reference: `Dubbing + Lip-sync${o.runId ? ` · run ${o.runId}` : ""}` }) };
  return { job: await startLatentSync(o.video, o.audio) };
}

/** the lip-sync looked at; done = its video copied to our storage */
export async function lipStatusStep(o: Op<"lipStatus">): Promise<StepState & { url?: string; queued?: true }> {
  const j = o.lip === "eleven" ? await readElevenLipsync(o.job) : await readLatentSync(o.job);
  if (j.state === "failed") return { state: "failed", error: j.error };
  if (j.state === "working" || !j.url) return { state: "working", ...(j.queued ? { queued: true } : {}) };
  const put = await streamUrlToR2(j.url, lipFileKey(o.userId, o.runId, o.job), "video/mp4");
  return { state: "done", url: put.url };
}

/** HW2: Motion control's depth map — Depth Anything V3 started on WaveSpeed (TEMPORARY, the app's key) */
export async function depthStartStep(o: Op<"depthStart">): Promise<{ job: string }> {
  return { job: await startDepth(o.video) };
}

/** the depth map looked at; done = its video copied to our storage (beside the run's clip) */
export async function depthStatusStep(o: Op<"depthStatus">): Promise<StepState & { url?: string }> {
  const j = await readWaveSpeed(o.job);
  if (j.state === "failed") return { state: "failed", error: j.error };
  if (j.state === "working" || !j.url) return { state: "working" };
  const put = await streamUrlToR2(j.url, hwDepthKey(o.userId, o.runId, o.job), "video/mp4");
  return { state: "done", url: put.url };
}

/** KS1: the reel's own sound as an MP3 on our storage, for a run that only moves the lips. Free, nothing is started. */
export const reelSoundOf = (userId: string, video: string): Promise<string> =>
  audioOf(video, reelSoundKey(userId, createHash("sha256").update(video).digest("hex").slice(0, 32)), "mp4");

/** a file's audio as an MP3 (fetched to a temp file first: ffmpeg only ever reads local files) */
async function audioOf(fileUrl: string, key: string, ext: "flac" | "mp4"): Promise<string> {
  if (!ffmpegPath) throw new Error("ffmpeg binary unavailable");
  const dir = await mkdtemp(join(tmpdir(), "voice-dub-"));
  try {
    const res = await fetch(fileUrl, { cache: "no-store", signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`the file could not be read (${res.status})`);
    const src = join(dir, `dub.${ext}`);
    const out = join(dir, "dub.mp3");
    await writeFile(src, Buffer.from(await res.arrayBuffer()));
    const r = await runBounded(ffmpegPath as string, ["-hide_banner", "-nostdin", "-y", "-protocol_whitelist", "file", "-i", src, "-vn", "-c:a", "libmp3lame", "-b:a", "192k", out], { timeoutMs: 120_000 });
    if (r.code !== 0) throw new Error("its audio could not be taken out");
    return (await putBytesToR2(key, await readFile(out), "audio/mpeg")).url;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
