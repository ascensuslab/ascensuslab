// One vocal PER VOICE, for each phrase and each creator: switching back to a voice finds its vocals already made,
// without regenerating them. Pure module, tested by test/library.test.ts.
//
// File library/audio/<creator>.json = Record<lineId, StoredLineAudio>:
//   • the entry itself = the "head" vocal (the last written), IN THE OLDER SHAPE: an older reader still finds a
//     complete vocal there, with ITS previous version (same voice);
//   • `voices` = the vocals of the OTHER voices of this line, by voice key. Always written (even empty): its presence
//     marks an entry in the newer shape.
// Voice key: the ElevenLabs voice id; "original" for a real recording of the creator (no voice); "unknown" for a
// generated vocal without a known voice.
//
// Reading the older shape (TOLERANT READ: nothing is rewritten until the line is written):
//   • the entry's vocal is stored under its voice;
//   • a `previous` made with ANOTHER voice becomes that voice's vocal (lines already regenerated once with a new
//     voice); a `previous` of the same voice stays the previous version.
// Why: a data file written by an older version must stay readable after any upgrade or rollback; a read never
// rewrites, so a bug in the reader can never destroy data.
import type { GenSettings } from "../elevenlabs/settings";
import type { AudioEffects } from "../effects/ambience";

export interface LibraryAudio {
  /** Store key of the final audio. */
  audioKey: string;
  /** Text of the line at recording / generation time ("stale" when the line changed since). */
  text: string;
  kind: "original" | "generated";
  voiceId: string | null;
  /** Voice name at generation time: still names it if the voice disappears. */
  voiceName?: string | null;
  createdAt: string;
  by: string;
  /** Generation settings and effects. */
  settings?: GenSettings | null;
  effects?: AudioEffects | null;
  /** Dry voice (no effects), kept apart: effects can be re-applied without a new generation. */
  dryKey?: string | null;
  /** Script actually said when the line was rewritten "out loud" before the voice; absent/null = the written text was said. */
  spoken?: string | null;
  /** Who wrote `spoken`: the primary model or the backup. */
  spokenBy?: "primary" | "backup" | null;
  /** Free field for your delivery tool (uploaded to the platform, media id, status…). */
  marks?: Record<string, unknown> | null;
  /** Previous version WITH THE SAME VOICE, kept at regeneration to pick the best. */
  previous?: Omit<LibraryAudio, "previous"> | null;
}

/** Entry of the file: the head vocal (older shape) + the vocals of the other voices. */
export interface StoredLineAudio extends LibraryAudio {
  voices?: Record<string, LibraryAudio> | null;
}

/** A line, read: its vocals by voice key, and the key of the head vocal (the last written). */
export interface LineVocals {
  head: string;
  vocals: Record<string, LibraryAudio>;
}

/** Minimal shape read by the display helpers. */
export interface VocalsLike { head: string; vocals: Record<string, { createdAt: string }> }

export const ORIGINAL_KEY = "original";
export const UNKNOWN_KEY = "unknown";

/** Voice key of a vocal. */
export function vocalKey(a: Pick<LibraryAudio, "kind" | "voiceId">): string {
  if (a.kind === "original") return ORIGINAL_KEY;
  return (typeof a.voiceId === "string" && a.voiceId.trim()) || UNKNOWN_KEY;
}

const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const isVocal = (v: unknown): v is LibraryAudio => isObj(v) && ((typeof v.audioKey === "string" && Boolean(v.audioKey)) || (typeof v.url === "string" && Boolean(v.url)));
const stamp = (a: { createdAt: string }) => Date.parse(a.createdAt) || 0;
/** The vocal without its previous version (to make it another one's `previous`). */
export function withoutPrevious(a: LibraryAudio): Omit<LibraryAudio, "previous"> {
  const { previous: _p, ...rest } = a as StoredLineAudio;
  delete (rest as { voices?: unknown }).voices;
  return rest;
}

/**
 * Tolerant read of one entry of the file (older or newer shape). null = nothing readable.
 * Never modifies the object received.
 */
export function readLine(raw: unknown): LineVocals | null {
  if (!isObj(raw)) return null;
  const vocals: Record<string, LibraryAudio> = {};
  const { voices, ...headRaw } = raw as unknown as StoredLineAudio;
  let head: string | null = null;
  if (isVocal(headRaw)) {
    head = vocalKey(headRaw);
    vocals[head] = { ...headRaw };
  }
  if (isObj(voices)) {
    for (const v of Object.values(voices)) {
      if (!isVocal(v)) continue;
      const k = vocalKey(v);
      if (!vocals[k]) vocals[k] = { ...v };
    }
  }
  // Older shape: a previous version made with ANOTHER voice becomes that voice's vocal.
  for (const k of Object.keys(vocals)) {
    const v = vocals[k];
    const p = v.previous;
    if (!isVocal(p)) continue;
    const pk = vocalKey(p);
    if (pk === k) continue;
    if (!vocals[pk]) {
      vocals[pk] = { ...p, previous: null };
      vocals[k] = { ...v, previous: null };
    } else if (!vocals[pk].previous && stamp(p) <= stamp(vocals[pk])) {
      // This voice already has a newer vocal: the old one becomes its previous version.
      vocals[pk] = { ...vocals[pk], previous: { ...p } };
      vocals[k] = { ...v, previous: null };
    }
    // Otherwise (never seen): the version stays where it is, nothing is lost.
  }
  const keys = Object.keys(vocals);
  if (!keys.length) return null;
  if (!head || !vocals[head]) head = keys.sort((a, b) => stamp(vocals[b]) - stamp(vocals[a]))[0];
  return { head, vocals };
}

/** Writing a line: the head vocal in the older shape + `voices` (always present). */
export function writeLine(e: LineVocals): StoredLineAudio {
  const head = e.vocals[e.head] ? e.head : Object.keys(e.vocals)[0];
  const voices: Record<string, LibraryAudio> = {};
  for (const [k, v] of Object.entries(e.vocals)) if (k !== head) voices[k] = v;
  return { ...e.vocals[head], voices };
}

/** The whole file, read. Unreadable entries are left aside (never rewritten here). */
export function readAll(raw: unknown): Record<string, LineVocals> {
  const out: Record<string, LineVocals> = {};
  if (!isObj(raw)) return out;
  for (const [id, v] of Object.entries(raw)) {
    const e = readLine(v);
    if (e) out[id] = e;
  }
  return out;
}

/** Does the file already hold at least one entry in the newer shape? */
export function isNewFormat(raw: unknown): boolean {
  return isObj(raw) && Object.values(raw).some((v) => isObj(v) && "voices" in v);
}

/**
 * New version of a vocal (generation, effects, redo): stored under ITS voice, as head.
 * The version before, of THE SAME VOICE, becomes `previous`; the other voices' vocals do not move.
 */
export function putNewVersion(e: LineVocals | null, v: LibraryAudio): LineVocals {
  const k = vocalKey(v);
  const vocals = { ...(e?.vocals ?? {}) };
  const before = vocals[k];
  vocals[k] = { ...v, previous: before ? withoutPrevious(before) : null };
  return { head: k, vocals };
}

/** "Keep this one": swaps a vocal and its previous version (same voice). */
export function swapPrevious(e: LineVocals, key: string): LineVocals {
  const cur = e.vocals[key];
  if (!cur?.previous) throw new Error("No previous version for this line.");
  const next = { ...cur.previous, previous: withoutPrevious(cur) } as LibraryAudio;
  const vocals = { ...e.vocals };
  const nk = vocalKey(next);
  if (nk === key) vocals[key] = next;
  // Version of another voice (never in the newer shape): it becomes its voice's vocal.
  else if (!vocals[nk]) { vocals[nk] = { ...cur.previous, previous: null } as LibraryAudio; vocals[key] = { ...cur, previous: null }; }
  else throw new Error("No previous version for this line.");
  return { head: e.head, vocals };
}

/** Changes a few fields of a vocal (delivery marks), without touching the others. */
export function patchVocal(e: LineVocals, key: string, patch: Partial<LibraryAudio>): LineVocals {
  if (!e.vocals[key]) return e;
  return { head: e.head, vocals: { ...e.vocals, [key]: { ...e.vocals[key], ...patch } } };
}

/**
 * The vocal targeted by an action (upload, mark, effects, swap): the requested key if the line has a vocal under
 * it, else the head vocal.
 */
export function resolveKey(e: VocalsLike | null | undefined, requested?: string | null): string | null {
  if (!e) return null;
  if (requested && e.vocals[requested]) return requested;
  return e.vocals[e.head] ? e.head : Object.keys(e.vocals)[0] ?? null;
}

/**
 * The vocal SHOWN for a line when the voice chosen for the creator is `chosen`:
 *   • a real recording of the creator always wins (it depends on no voice);
 *   • else the chosen voice's vocal, or nothing ("to generate with this voice");
 *   • no voice chosen (creator without a linked voice): the head vocal.
 */
export function shownKey(e: VocalsLike | null | undefined, chosen: string | null | undefined): string | null {
  if (!e) return null;
  if (e.vocals[ORIGINAL_KEY]) return ORIGINAL_KEY;
  if (!chosen) return resolveKey(e, null);
  return e.vocals[chosen] ? chosen : null;
}

/** The other vocals of the line (other voices), newest first. */
export function otherKeys(e: VocalsLike | null | undefined, shown: string | null): string[] {
  if (!e) return [];
  return Object.keys(e.vocals).filter((k) => k !== shown).sort((a, b) => stamp(e.vocals[b]) - stamp(e.vocals[a]));
}

/** Voices (keys of generated vocals) present in a creator's lines. */
export function voicesUsed(all: Record<string, VocalsLike>): Set<string> {
  const out = new Set<string>();
  for (const e of Object.values(all)) for (const k of Object.keys(e.vocals)) if (k !== ORIGINAL_KEY) out.add(k);
  return out;
}

/** One vocal per line for voice `chosen` (readers that want one vocal only). */
export function shownMap(all: Record<string, LineVocals>, chosen: string | null): Record<string, LibraryAudio> {
  const out: Record<string, LibraryAudio> = {};
  for (const [id, e] of Object.entries(all)) {
    const k = shownKey(e, chosen);
    if (k) out[id] = e.vocals[k];
  }
  return out;
}
