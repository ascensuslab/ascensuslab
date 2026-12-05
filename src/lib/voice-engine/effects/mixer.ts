// Runs the effects: dry voice → mixed voice note. The reference mixer is local ffmpeg/ffprobe (any recent version,
// or 4.1 like the reference setup). If the mixer fails, the dry voice is kept and `failed` says so (the caller tells
// the user "the effects didn't work this time: the clean voice was kept").
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { FileStore } from "../ports";
import { newId } from "../ports";
import { ambienceDef, ambienceTakes, mixRecipe, parseEffects, type AmbienceManifest, type AudioEffects, type MixRecipe } from "./ambience";
import { buildMixArgs, mixInputFromRecipe } from "./mix-args";

const run = promisify(execFile);

/** Mixes a dry voice (bytes) with a recipe; returns MP3 bytes. */
export interface AudioMixer {
  mix(dry: Uint8Array, recipe: MixRecipe): Promise<Uint8Array>;
}

/** Longest voice accepted by the mixer (seconds). */
export const MIX_MAX_VOICE_SECONDS = 300;
export const MIX_TIMEOUT_MS = 60_000;

export class FfmpegMixer implements AudioMixer {
  readonly ffmpeg: string;
  readonly ffprobe: string;
  constructor(opts: { ffmpeg?: string; ffprobe?: string } = {}) {
    this.ffmpeg = opts.ffmpeg ?? process.env.FFMPEG_PATH ?? "ffmpeg";
    this.ffprobe = opts.ffprobe ?? process.env.FFPROBE_PATH ?? "ffprobe";
  }

  async duration(file: string): Promise<number> {
    const { stdout } = await run(this.ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
    return Number(String(stdout).trim());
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
      await run(this.ffmpeg, buildMixArgs(mixInputFromRecipe(recipe, voice, voiceDuration, out)), { maxBuffer: 8 * 1024 * 1024, timeout: MIX_TIMEOUT_MS });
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
