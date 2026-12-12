// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's tries on the server — start the voice
// step (a dub through lib/dubbing, her line through RealVoice's sayForCharacter), bring a try up to date (the dub's file
// copied and its audio taken out as an MP3 for the lip-sync; a lip-sync take's video copied to our storage), record or
// start a lip-sync take, redo the voice. The index is the voice store's JSON, like the dubs and the lines.
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FileStore } from "@/lib/voice-engine/ports";
import { runBounded } from "@/lib/voice-engine/util/run";
import { R2_PUBLIC, putBytesToR2, streamUrlToR2 } from "@/lib/r2";
import { dubFileKey, dubErrorWords } from "@/lib/dubbing/model";
import { dubLanguageName } from "@/lib/dubbing/languages";
import { refreshDub, startDub } from "@/lib/dubbing/server";
import { sayForCharacter } from "@/lib/voice/sayServer";
import { voiceFileKey } from "@/lib/voice/keys";
import { HER_VOICE_NEEDS_R2, voicePublicUrl } from "@/lib/voice/herVoice";
import { voiceStoreMode } from "@/lib/voice/store";
import { agencyVoices } from "@/lib/trending/agencyVoices";
import { readTryViews } from "@/components/blueprints/triesView";
import { readLatentSync, startLatentSync } from "@/lib/voiceEngine/wavespeed";
import {
  dubAudioKey, findTry, lipFileKey, lipInfo, patchLip, patchTry, readTries, stepError, voiceEngineIndexKey, withLip, withTry, withoutTry,
  type LipModel, type LipTake, type VoiceAsk, type VoiceBody, type VoiceStep, type VoiceTry,
} from "@/lib/voiceEngine/model";

export class VoiceTryError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
  }
}
const gone = () => new VoiceTryError("That try isn't in your list any more.", 404, "not_found");

type Deps = { store: FileStore; admin: SupabaseClient; ownerId: string; actorId: string; now?: () => Date };
const nowIso = (d: Deps) => (d.now?.() ?? new Date()).toISOString();

export async function listTries(store: FileStore, ownerId: string): Promise<VoiceTry[]> {
  return readTries(await store.getJson<unknown>(voiceEngineIndexKey(ownerId), { strict: true }));
}

/** the voice step, started: a dub (working until ElevenLabs is done) or her line (done at once) */
async function voiceStep(d: Deps, t: { mode: VoiceTry["mode"]; characterId: string | null; video: string | null; text: string | null; ask: VoiceAsk; name: string }): Promise<VoiceStep> {
  const started_at = nowIso(d);
  if (t.mode === "dub") {
    if (!t.video) throw new VoiceTryError("Put a video in the bar.", 400, "bad_request");
    const dub = await startDub({
      store: d.store,
      ownerId: d.ownerId,
      actorId: d.actorId,
      req: {
        source: { kind: "upload", url: t.video, filename: null },
        target: t.ask.target,
        sourceLang: "auto",
        speakers: 0,
        keepBackground: true,
        highestResolution: true,
        watermark: false,
        start: null,
        end: null,
        name: `Voice · ${t.name} · ${dubLanguageName(t.ask.target)}`.slice(0, 80),
      },
    });
    return { kind: "dub", dubId: dub.id, target: t.ask.target, state: "working", error: null, videoUrl: null, audioUrl: null, started_at };
  }
  if (!t.characterId || !t.text) throw new VoiceTryError("Pick her and write what she says.", 400, "bad_request");
  const said = await sayForCharacter({
    admin: d.admin,
    store: d.store,
    ownerId: d.ownerId,
    actorId: d.actorId,
    body: { characterId: t.characterId, voiceId: t.ask.voiceId, text: t.text, preset: t.ask.preset, place: t.ask.preset === "dry" ? null : t.ask.place, engine: "auto", spoken: t.ask.spoken, anyVoice: true },
  });
  const mode = voiceStoreMode();
  const pub = voicePublicUrl(mode, mode === "r2" ? R2_PUBLIC() : "", voiceFileKey(d.ownerId, said.id));
  const listing = await agencyVoices().catch(() => null);
  const voice = listing?.voices.find((v) => v.voice_id === t.ask.voiceId) ?? null;
  return {
    kind: "say",
    lineId: said.id,
    voiceId: t.ask.voiceId ?? "",
    voiceName: voice?.voice_name ?? "Her voice",
    spoken: said.spoken,
    seconds: said.seconds,
    state: "done",
    error: null,
    // on the local store (dev) the line plays from its route; a provider can't read it there (no lip-sync)
    audioUrl: pub ?? said.url,
    started_at,
  };
}

/** start a try: its voice step now; the lip-sync follows (the browser presses it, or `auto`) */
export async function createTry(d: Deps & { body: VoiceBody; herName: string }): Promise<VoiceTry> {
  const b = d.body;
  const mode = b.video ? (b.text ? "sayOn" : "dub") : "say";
  if (mode !== "say" && voiceStoreMode() !== "r2") throw new VoiceTryError(HER_VOICE_NEEDS_R2, 503, "not_configured");
  const voice = await voiceStep(d, { mode, characterId: b.characterId, video: b.video, text: b.text, ask: b.ask, name: d.herName });
  const t: VoiceTry = {
    id: randomUUID(),
    mode,
    characterId: b.characterId,
    video: b.video,
    text: b.text,
    ask: b.ask,
    auto: b.auto,
    lip: b.lip,
    autoClaimed: false,
    voice,
    lips: [],
    created_at: nowIso(d),
    by: d.actorId,
  };
  await d.store.updateJson<unknown>(voiceEngineIndexKey(d.ownerId), (cur) => withTry(cur, t));
  return t;
}

/** the voice step again (the same ask, or a new language / voice); the lip-sync takes made so far stay */
export async function redoVoice(d: Deps & { id: string; ask: Partial<VoiceAsk>; herName: string }): Promise<VoiceTry> {
  const key = voiceEngineIndexKey(d.ownerId);
  const t = findTry(await d.store.getJson<unknown>(key, { strict: true }), d.id);
  if (!t) throw gone();
  const ask = { ...t.ask, ...d.ask };
  const voice = await voiceStep(d, { mode: t.mode, characterId: t.characterId, video: t.video, text: t.text, ask, name: d.herName });
  return save(d, t.id, (x) => ({ ...x, ask, voice, autoClaimed: false }));
}

async function save(d: Deps, id: string, f: (t: VoiceTry) => VoiceTry): Promise<VoiceTry> {
  const next = await d.store.updateJson<unknown>(voiceEngineIndexKey(d.ownerId), (cur) => (findTry(cur, id) ? patchTry(cur, id, f) : undefined));
  const out = findTry(next, id);
  if (!out) throw gone();
  return out;
}

/** the dubbed video's audio as an MP3 (the lip-sync's input; the dubbed video itself stays as ElevenLabs made it) */
async function dubAudio(videoUrl: string, key: string): Promise<string> {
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

/** one lip-sync take brought up to date */
async function refreshLip(d: Deps, t: VoiceTry, l: LipTake): Promise<Partial<LipTake> | null> {
  const m = lipInfo(l.model);
  const failed = (why: string): Partial<LipTake> => ({ state: "failed", error: stepError("Lip-sync", `${m.name} · ${m.via}`, why), finished_at: nowIso(d) });
  try {
    if (l.model === "latentsync") {
      if (!l.job) return failed("it was never started");
      const j = await readLatentSync(l.job);
      if (j.state === "failed") return failed(j.error ?? "it failed");
      if (j.state === "working" || !j.url) return null;
      const put = await streamUrlToR2(j.url, lipFileKey(d.ownerId, t.id, l.id), "video/mp4");
      return { state: "done", url: put.url, finished_at: nowIso(d) };
    }
    if (!l.runId) return failed("it was never started");
    const v = (await readTryViews(d.admin, [l.runId], d.ownerId))[l.runId];
    if (!v) return null;
    if (v.status === "failed") return failed(v.error ?? "the run failed");
    if (v.status === "done" && v.url) return { state: "done", url: v.url, finished_at: nowIso(d) };
    return null;
  } catch (e) {
    // a read that failed (a network blip): try again on the next look, never mark the take failed for it
    console.error(`voice/engine lip refresh ${l.id}: ${e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200)}`);
    return null;
  }
}

/** bring a try up to date: the dub (its file, then its audio), each working lip-sync take */
export async function refreshTry(d: Deps & { id: string }): Promise<VoiceTry> {
  let t = findTry(await d.store.getJson<unknown>(voiceEngineIndexKey(d.ownerId), { strict: true }), d.id);
  if (!t) throw gone();
  const v = t.voice;
  if (v.kind === "dub" && v.state === "working") {
    const dub = await refreshDub({ store: d.store, ownerId: d.ownerId, id: v.dubId });
    let patch: Partial<VoiceStep> | null = null;
    if (dub.state === "failed") patch = { state: "failed", error: stepError("Dub", "ElevenLabs Dubbing", dub.error ?? dubErrorWords(null)) };
    else if (dub.state === "done" && dub.ext) {
      const file = `${R2_PUBLIC()}/${dubFileKey(d.ownerId, dub.id, dub.ext)}`;
      try {
        const audio = dub.ext === "mp3" ? file : await dubAudio(file, dubAudioKey(d.ownerId, t.id, dub.id));
        patch = { state: "done", videoUrl: dub.ext === "mp4" ? file : null, audioUrl: audio };
      } catch (e) {
        patch = { state: "failed", videoUrl: dub.ext === "mp4" ? file : null, error: stepError("Dub", "ElevenLabs Dubbing", `dubbed, but ${e instanceof Error ? e.message : String(e)}`) };
      }
    }
    if (patch) {
      const p = patch;
      t = await save(d, t.id, (x) => (x.voice.kind === "dub" && x.voice.dubId === v.dubId ? { ...x, voice: { ...x.voice, ...p } as VoiceStep } : x));
    }
  }
  for (const l of t.lips.filter((x) => x.state === "working")) {
    const p = await refreshLip(d, t, l);
    if (p) t = await save(d, t.id, (x) => patchLip(x, l.id, p));
  }
  return t;
}

/** the automatic lip-sync claimed — once: true for the first caller, false after */
export async function claimAuto(d: Deps & { id: string }): Promise<{ claimed: boolean; t: VoiceTry }> {
  let claimed = false;
  const t = await save(d, d.id, (x) => {
    if (x.autoClaimed || x.lips.length || !x.auto) return x;
    claimed = true;
    return { ...x, autoClaimed: true };
  });
  return { claimed, t };
}

/** a lip-sync take: LatentSync started here (WaveSpeed), VEED recorded (the browser started its run on the Atlas key) */
export async function addLip(d: Deps & { id: string; model: LipModel; runId: string | null }): Promise<VoiceTry> {
  const t = findTry(await d.store.getJson<unknown>(voiceEngineIndexKey(d.ownerId), { strict: true }), d.id);
  if (!t) throw gone();
  if (!t.video) throw new VoiceTryError("This try has no video to lip-sync.", 400, "bad_request");
  if (t.voice.state !== "done" || !t.voice.audioUrl || !/^https:\/\//.test(t.voice.audioUrl)) throw new VoiceTryError("The voice step isn't done yet.", 409, "not_ready");
  const m = lipInfo(d.model);
  let job: string | null = null;
  if (d.model === "latentsync") {
    job = await startLatentSync(t.video, t.voice.audioUrl);
  } else {
    if (!d.runId) throw new VoiceTryError("The VEED run didn't start.", 400, "bad_request");
    const { data, error } = await d.admin.from("workflow_runs").select("id").eq("id", d.runId).eq("user_id", d.ownerId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new VoiceTryError(`Lip-sync (${m.name}): its run isn't yours.`, 400, "bad_request");
  }
  const take: LipTake = { id: randomUUID(), model: d.model, audioUrl: t.voice.audioUrl, state: "working", error: null, url: null, job, runId: d.model === "veed" ? d.runId : null, created_at: nowIso(d), finished_at: null };
  return save(d, t.id, (x) => withLip({ ...x, autoClaimed: true }, take));
}

export async function removeTry(d: Deps & { id: string }): Promise<void> {
  const key = voiceEngineIndexKey(d.ownerId);
  if (!findTry(await d.store.getJson<unknown>(key, { strict: true }), d.id)) throw gone();
  await d.store.updateJson<unknown>(key, (cur) => withoutTry(cur, d.id));
}
