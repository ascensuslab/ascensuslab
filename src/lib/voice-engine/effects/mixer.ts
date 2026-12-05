// Runs the effects: dry voice → mixed voice note. The reference mixer is local ffmpeg/ffprobe (any recent version,
// or 4.1 like the reference setup). If the mixer fails, the dry voice is kept and `failed` says so (the caller tells
// the user "the effects didn't work this time: the clean voice was kept").
// LAB CHANGE (2026-12-05, VENDORED.md "Lab changes" 2): ffmpeg / ffprobe run through `runBounded` (SIGKILL of the
// process group at the timeout, a clean error, capped output) instead of `execFile` (SIGTERM only: a frozen ffmpeg
// ignored it); a looping layer is rendered apart first (`renderLoop`) so the mix itself has no `-stream_loop` input.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FileStore } from "../ports";
import { newId } from "../ports";
import { lastLine, runBounded } from "../util/run";
import { ambienceDef, ambienceTakes, mixRecipe, parseEffects, type AmbienceManifest, type AudioEffects, type MixRecipe } from "./ambience";
import { MIX_MAX_OUTPUT_SECONDS, atrimSegments, buildMixArgs, floatWav, loopedLayerArgs, mixInputFromRecipe, mixTotal, parseShowinfo } from "./mix-args";

/** Mixes a dry voice (bytes) with a recipe; returns MP3 bytes. */
export interface AudioMixer {
  mix(dry: Uint8Array, recipe: MixRecipe): Promise<Uint8Array>;
}

/** Longest voice accepted by the mixer (seconds). */
export const MIX_MAX_VOICE_SECONDS = 300;
export const MIX_TIMEOUT_MS = 60_000;
/** One length measure (ffprobe, or Lab's ffmpeg probe). */
export const PROBE_TIMEOUT_MS = 20_000;

export class FfmpegMixer implements AudioMixer {
  readonly ffmpeg: string;
  readonly ffprobe: string;
  constructor(opts: { ffmpeg?: string; ffprobe?: string } = {}) {
    this.ffmpeg = opts.ffmpeg ?? process.env.FFMPEG_PATH ?? "ffmpeg";
    this.ffprobe = opts.ffprobe ?? process.env.FFPROBE_PATH ?? "ffprobe";
  }

  async duration(file: string): Promise<number> {
    const r = await runBounded(this.ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { timeoutMs: PROBE_TIMEOUT_MS });
    if (r.code !== 0) throw new Error(`ffprobe failed: ${lastLine(r.stderr)}`);
    return Number(r.stdout.trim());
  }

  /** LAB CHANGE (VENDORED.md "Lab changes" 1): a looping layer → the WAV the CRM's `-stream_loop -1` + `atrim` would
   *  feed its mix, made without a never-ending input (mix-args.ts `loopedLayerArgs`). Loop count: enough copies of the
   *  take for `total` + 3 (the looped timestamps overlap), ×3 if the trim's end isn't reached; each run under the
   *  process-group timeout. */
  async renderLoop(file: string, offset: number, total: number, dir: string, n: number, deadline: number): Promise<string> {
    const raw = join(dir, `loop-${n}.f32`);
    const take = await this.duration(file).catch(() => 0);
    const first = take > 0.5 ? Math.min(200, Math.ceil(total / take) + 3) : 8;
    const tries = [first, Math.min(600, first * 3)];
    for (const loops of tries) {
      const left = deadline - Date.now();
      if (left <= 0) throw new Error("mix timed out");
      const r = await runBounded(this.ffmpeg, loopedLayerArgs(file, offset, loops, raw), { timeoutMs: left, maxOutput: 32 * 1024 * 1024 });
      if (r.code !== 0) throw new Error(`ffmpeg loop failed (${r.code ?? r.signal}): ${lastLine(r.stderr)}`);
      const frames = parseShowinfo(r.stderr);
      const bytes = await readFile(raw);
      const all = new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4));
      if (!frames.length || frames.reduce((a, f) => a + f.n, 0) !== all.length) throw new Error("ffmpeg loop: frames and samples disagree");
      const { segments, ended } = atrimSegments(frames, total);
      if (!ended && loops !== tries[tries.length - 1]) continue;
      const kept = new Float32Array(segments.reduce((a, [, c]) => a + c, 0));
      let at = 0;
      for (const [start, count] of segments) { kept.set(all.subarray(start, start + count), at); at += count; }
      const wav = join(dir, `loop-${n}.wav`);
      await writeFile(wav, floatWav(kept));
      await rm(raw, { force: true });
      return wav;
    }
    throw new Error("ffmpeg loop: unreachable");
  }

  async mix(dry: Uint8Array, recipe: MixRecipe): Promise<Uint8Array> {
    const dir = await mkdtemp(join(tmpdir(), "voice-mix-"));
    try {
      const voice = join(dir, "voice.audio");
      await writeFile(voice, dry);
      const voiceDuration = await this.duration(voice);
      if (!(voiceDuration > 0) || voiceDuration > MIX_MAX_VOICE_SECONDS) throw new Error("voice duration");
      const out = join(dir, "out.mp3");
      // As `mixVoiceNote` (functions-video/index.js:1362-1393): ≤ 5 layers, lufs || −42, offset || 0, loop !== false.
      const deadline = Date.now() + MIX_TIMEOUT_MS;
      const input = mixInputFromRecipe(recipe, voice, voiceDuration, out);
      const total = mixTotal(input);
      if (!(total > 0 && total <= MIX_MAX_OUTPUT_SECONDS)) throw new Error("mix duration");
      let n = 0;
      for (const l of input.layers ?? []) {
        if (!l.loop) continue;
        l.file = await this.renderLoop(l.file, l.offset, total, dir, n++, deadline);
        l.rendered = true;
      }
      const args = buildMixArgs(input);
      const r = await runBounded(this.ffmpeg, args, { timeoutMs: Math.max(1, deadline - Date.now()) });
      if (r.code !== 0) throw new Error(`ffmpeg mix failed (${r.code ?? r.signal}): ${lastLine(r.stderr)}`);
      return new Uint8Array(await readFile(out));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

/** Where the ambience manifest lives in the store. */
export const AMBIENCE_MANIFEST_KEY = "voices/ambience.json";

export async function loadAmbience(store: FileStore): Promise<AmbienceManifest> {
  return (await store.getJson<AmbienceManifest>(AMBIENCE_MANIFEST_KEY).catch(() => null)) ?? {};
}

export interface EffectsResult {
  audio: Uint8Array;
  /** Store key of the dry voice (kept apart), null without effects. */
  dryKey: string | null;
  effects: AudioEffects | null;
  failed: boolean;
}

/** Dry voice → with effects. The dry voice is stored apart; if the mixer fails, the dry voice is kept and `failed` says so. */
export async function applyEffects(deps: { store: FileStore; mixer: AudioMixer | null }, dry: Uint8Array, raw: unknown, prefix = "voices/notes"): Promise<EffectsResult> {
  const fx = parseEffects(raw);
  if (!fx) return { audio: dry, dryKey: null, effects: null, failed: false };
  const dryKey = `${prefix}/dry-${newId()}.mp3`;
  await deps.store.putBytes(dryKey, dry, "audio/mpeg");
  if (!deps.mixer) return { audio: dry, dryKey, effects: null, failed: true };
  try {
    const recipe = mixRecipe(fx, await loadAmbience(deps.store), (k) => deps.store.locate(k));
    return { audio: await deps.mixer.mix(dry, recipe), dryKey, effects: fx, failed: false };
  } catch {
    return { audio: dry, dryKey, effects: null, failed: true };
  }
}

/** Re-renders effects from an existing dry voice (no new generation, zero ElevenLabs credit). null if the mixer failed. */
export async function renderEffects(deps: { store: FileStore; mixer: AudioMixer | null }, dry: Uint8Array, fx: AudioEffects): Promise<Uint8Array | null> {
  if (!deps.mixer) return null;
  try {
    return await deps.mixer.mix(dry, mixRecipe(fx, await loadAmbience(deps.store), (k) => deps.store.locate(k)));
  } catch {
    return null;
  }
}

/** Generates the missing takes of an ambience with ElevenLabs sound effects (paid: about 11 credits per second, not
 *  verified). Take n follows `ambienceTakes` (main prompt `variants` times, then the `alts`), as CRM
 *  lib/voice-ambience.ts:53-61 (`buildAmbience`). The production takes are NOT made here: import them for free with
 *  scripts/import-ambience.ts. */
export async function buildAmbience(deps: { store: FileStore; soundEffect: (text: string, o: { durationSeconds: number; promptInfluence: number; loop: boolean }) => Promise<ArrayBuffer> }, id: string, force = false): Promise<string[]> {
  const def = ambienceDef(id);
  if (!def) throw new Error("Unknown ambience.");
  const takes = ambienceTakes(def);
  const cur = force ? [] : (await deps.store.getJson<AmbienceManifest>(AMBIENCE_MANIFEST_KEY, { strict: true }) ?? {})[id] ?? [];
  const keys = [...cur];
  for (let n = keys.length; n < takes.length; n++) {
    const audio = await deps.soundEffect(takes[n] ?? def.prompt, { durationSeconds: def.seconds, promptInfluence: def.influence, loop: def.loop });
    const key = `voices/ambience/${id}-${n + 1}-${Date.now().toString(36)}.mp3`;
    await deps.store.putBytes(key, audio, "audio/mpeg");
    keys.push(key);
  }
  await deps.store.updateJson<AmbienceManifest>(AMBIENCE_MANIFEST_KEY, (m) => ({ ...(m ?? {}), [id]: keys }));
  return keys;
}
