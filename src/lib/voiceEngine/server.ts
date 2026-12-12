// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the app's half of a Voice run's steps (the signed
// /api/webhooks/voice-step; the run itself moves in the worker — lib/workflows/nodes/voice.ts): her line through
// RealVoice's sayForCharacter, a dub through lib/dubbing (started, then looked at until ElevenLabs is done: its audio
// taken out as an MP3 for the lip-sync), LatentSync on WaveSpeed (started, then looked at: the video copied to our
// storage — WaveSpeed's link expires). SERVER ONLY.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FileStore } from "@/lib/voice-engine/ports";
import { runBounded } from "@/lib/voice-engine/util/run";
import { R2_PUBLIC, putBytesToR2, streamUrlToR2 } from "@/lib/r2";
import { dubErrorWords, dubFileKey } from "@/lib/dubbing/model";
import { refreshDub, startDub } from "@/lib/dubbing/server";
import { sayForCharacter } from "@/lib/voice/sayServer";
import { voiceFileKey } from "@/lib/voice/keys";
import { voicePublicUrl } from "@/lib/voice/herVoice";
import { voiceStoreMode } from "@/lib/voice/store";
import { readLatentSync, startLatentSync } from "@/lib/voiceEngine/wavespeed";
import { dubAudioKey, lipFileKey } from "@/lib/voiceEngine/model";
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
    actorId: o.userId,
    body: { characterId: o.characterId, voiceId: o.voiceId, text: o.text, preset: o.preset as "voice_note" | "video" | "dry", place: o.preset === "dry" ? null : o.place, engine: "auto", spoken: o.spoken, anyVoice: true },
  });
  const mode = voiceStoreMode();
  const pub = voicePublicUrl(mode, mode === "r2" ? R2_PUBLIC() : "", voiceFileKey(o.userId, said.id));
  if (!pub) throw new Error("her line is not on public storage, so the lip-sync can't read it");
  return { audioUrl: pub, spoken: said.spoken };
}

/** the reel's speech dubbed by ElevenLabs (also listed on the Dubbing page) */
export async function dubStartStep(d: Deps, o: Op<"dubStart">): Promise<{ dubId: string }> {
  const dub = await startDub({
    store: d.store,
    ownerId: o.userId,
    actorId: o.userId,
    req: {
      source: { kind: "upload", url: o.video, filename: null },
      target: o.target,
      sourceLang: "auto",
      speakers: 0,
      keepBackground: true,
      highestResolution: true,
      watermark: false,
      start: null,
      end: null,
      name: o.name.slice(0, 80),
    },
  });
  return { dubId: dub.id };
}

/** the dub looked at; done = its audio as an MP3 (and the dubbed video, as ElevenLabs made it) */
export async function dubStatusStep(d: Deps, o: Op<"dubStatus">): Promise<StepState & { audioUrl?: string; videoUrl?: string | null }> {
  const dub = await refreshDub({ store: d.store, ownerId: o.userId, id: o.dubId });
  if (dub.state === "failed") return { state: "failed", error: dub.error ?? dubErrorWords(null) };
  if (dub.state !== "done" || !dub.ext) return { state: "working" };
  const file = `${R2_PUBLIC()}/${dubFileKey(o.userId, dub.id, dub.ext)}`;
  const audioUrl = dub.ext === "mp3" ? file : await audioOf(file, dubAudioKey(o.userId, o.runId, dub.id));
  return { state: "done", audioUrl, videoUrl: dub.ext === "mp4" ? file : null };
}

/** LatentSync started on WaveSpeed (TEMPORARY) */
export async function lipStartStep(o: Op<"lipStart">): Promise<{ job: string }> {
  return { job: await startLatentSync(o.video, o.audio) };
}

/** LatentSync looked at; done = its video copied to our storage */
export async function lipStatusStep(o: Op<"lipStatus">): Promise<StepState & { url?: string }> {
  const j = await readLatentSync(o.job);
  if (j.state === "failed") return { state: "failed", error: j.error };
  if (j.state === "working" || !j.url) return { state: "working" };
  const put = await streamUrlToR2(j.url, lipFileKey(o.userId, o.runId, o.job), "video/mp4");
  return { state: "done", url: put.url };
}

/** a video's audio as an MP3 */
async function audioOf(videoUrl: string, key: string): Promise<string> {
  if (!ffmpegPath) throw new Error("ffmpeg binary unavailable");
  const dir = await mkdtemp(join(tmpdir(), "voice-dub-"));
  try {
    const res = await fetch(videoUrl);
    if (!res.ok) throw new Error(`the dubbed video could not be read (${res.status})`);
    const src = join(dir, "dub.mp4");
    const out = join(dir, "dub.mp3");
    await writeFile(src, Buffer.from(await res.arrayBuffer()));
    const r = await runBounded(ffmpegPath as string, ["-hide_banner", "-nostdin", "-y", "-protocol_whitelist", "file", "-i", src, "-vn", "-c:a", "libmp3lame", "-b:a", "192k", out], { timeoutMs: 120_000 });
    if (r.code !== 0) throw new Error("its audio could not be taken out");
    return (await putBytesToR2(key, await readFile(out), "audio/mpeg")).url;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
