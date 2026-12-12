// AU1 (2026-12-12, Bartolic: "there should just be an easy way to add voice audio files, which are the voices from
// characters, to the drop pictures or media files box … it should accept them for modes that accept audio … applicable
// to every video model that's listed there that has audio as input"): the Studio's sounds. An audio file dropped on the
// bar (or one of her agency voices, copied to our storage) sits in the pictures' box as a tile of its own, numbered
// apart (aud1, aud2… — the prompt's @aud1 is written @Audio1 for a video model), and goes into the model's audio input
// when the model has one (Seedance / HappyWan / Vidu / Magi `reference_audios`, Wan 2.5-2.7 `audio`, the avatars'
// `audio` / `audio_url`…). The list is the draft's `sounds`, apart from its pictures. Pure.

import type { FieldSpec } from "@/lib/models/types";
import { isOwnStorageUrl } from "@/lib/media";

/** a sound in the bar: our storage only. `off`: kept on the page, left out of the try (as a picture's). `voiceId`: one of
 *  the agency's voices (her voice), so it is not added twice. */
export type StudioSound = { url: string; label: string; from: string; off?: true; voiceId?: string };

/** at most this many sounds on the page */
export const SOUNDS_MAX = 20;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** a stored list read back (the draft, a try's stamp): our storage only, each once, at most SOUNDS_MAX */
export function readSounds(v: unknown): StudioSound[] {
  if (!Array.isArray(v)) return [];
  const out: StudioSound[] = [];
  for (const s of v) {
    if (out.length >= SOUNDS_MAX) break;
    if (!isObj(s) || !isOwnStorageUrl(s.url) || out.some((x) => x.url === s.url)) continue;
    const voiceId = str(s.voiceId).trim().slice(0, 80);
    out.push({ url: s.url, label: str(s.label).slice(0, 80) || "Sound", from: str(s.from).slice(0, 80), ...(s.off === true ? { off: true as const } : {}), ...(voiceId ? { voiceId } : {}) });
  }
  return out;
}

/** the sounds a try sends: the ones not left out, in order */
export const usedSounds = (list: readonly StudioSound[]): StudioSound[] => list.filter((s) => !s.off);

/** a sound in or out of the try (it stays on the page either way) */
export function soundUsed(s: StudioSound, on: boolean): StudioSound {
  const { off, ...rest } = s;
  void off;
  return on ? rest : { ...rest, off: true };
}

/** each ticked sound's tag in order ("aud1", "aud2"…); left-out ones get "" */
export function soundTagsOf(list: readonly { off?: boolean }[]): string[] {
  let n = 0;
  return list.map((s) => (s.off ? "" : `aud${++n}`));
}

/** the model's audio input: a shown file field that takes audio — never a list of voice ids (Kling's `voice_ids`) */
export const soundFieldOf = (fields: readonly FieldSpec[]): FieldSpec | null =>
  fields.find((f) => !f.hidden && f.accept === "audio" && (f.kind === "upload" || f.kind === "uploads") && !/voice_?ids?$/i.test(f.name)) ?? null;

/** how many sounds the model takes (0 = none; Infinity = a list without a cap) */
export function soundRoomOf(fields: readonly FieldSpec[]): number {
  const f = soundFieldOf(fields);
  return !f ? 0 : f.kind === "upload" ? 1 : (f.maxItems ?? Infinity);
}

/** the ticked sounds into the model's audio input: one file → its URL, a list → the URLs (or the list's objects, with
 *  their kind "audio" where the schema names one). None ticked → nothing. Pure. */
export function placeSounds(fields: readonly FieldSpec[], sounds: readonly { url: string }[]): { ok: true; name: string | null; value: unknown } | { ok: false; error: string } {
  if (!sounds.length) return { ok: true, name: null, value: null };
  const f = soundFieldOf(fields);
  if (!f) return { ok: false, error: "This model takes no audio: untick the sound." };
  const room = soundRoomOf(fields);
  if (sounds.length > room) return { ok: false, error: `This model takes at most ${room} sound${room === 1 ? "" : "s"}; ${sounds.length} are ticked.` };
  if (f.kind === "upload") return { ok: true, name: f.name, value: sounds[0].url };
  const io = f.itemObject;
  return { ok: true, name: f.name, value: io ? sounds.map((s) => ({ [io.urlKey]: s.url, ...(io.typeKey ? { [io.typeKey]: "audio" } : {}) })) : sounds.map((s) => s.url) };
}

/** the count line's part for sounds ("Sounds 1 of 10"); "" when the model takes none */
export function soundsLine(fields: readonly FieldSpec[], used: number): string {
  const room = soundRoomOf(fields);
  return room === 0 ? "" : `Sounds ${used}${Number.isFinite(room) ? ` of ${room}` : ""}`;
}

const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|oga|flac|opus)(?:[?#]|$)/i;
/** a URL whose file is a sound by its extension (a run's inputs read back without a stamp) */
export const isSoundUrl = (url: string): boolean => AUDIO_EXT.test(url);
