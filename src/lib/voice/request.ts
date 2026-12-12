// RV1a (2026-12-05, docs/VOICE.md): POST /api/voice/say's body, checked before anything is read or paid — PURE
// (scripts/voice-golden.mts). Every refusal is a short sentence the UI can show as it is.
import { ambienceDef } from "@/lib/voice-engine/effects/ambience";
import { isOutputPreset, type OutputPreset } from "@/lib/voice-engine/effects/presets";
import { MAX_TEXT } from "@/lib/voice-engine/library/library";
import type { EngineChoice } from "@/lib/voice-engine/elevenlabs/engine-auto";

/** The longest line (the engine's cap: a voice note is at most 1 500 characters, before and after the rewrite). */
export const VOICE_MAX_CHARS = MAX_TEXT;
export const VOICE_ENGINES: readonly EngineChoice[] = ["auto", "eleven_v3", "eleven_v4"];

export type SayBody = {
  characterId: string;
  voiceId: string | null;
  text: string;
  preset: OutputPreset;
  /** "auto" or a place id; null for "dry" (no scene) */
  place: string | null;
  engine: EngineChoice;
  spoken: boolean;
  /** VE1: the voice may be any agency voice, not only one of hers (the Voice engine; the say route never sets it) */
  anyVoice?: boolean;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Obj = Record<string, unknown>;

/** A place one may ask for: a catalogue id that is not the phone handling. */
export const isAskablePlace = (id: string): boolean => {
  const def = ambienceDef(id);
  return !!def && def.kind !== "handling";
};

export function readSayBody(raw: unknown): SayBody | { error: string } {
  const b: Obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Obj) : {};
  const characterId = typeof b.characterId === "string" && UUID_RE.test(b.characterId) ? b.characterId.toLowerCase() : null;
  if (!characterId) return { error: "Pick a character." };

  let voiceId: string | null = null;
  if (b.voiceId !== undefined && b.voiceId !== null && b.voiceId !== "") {
    if (typeof b.voiceId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(b.voiceId.trim())) return { error: "That voice isn't one of hers." };
    voiceId = b.voiceId.trim();
  }

  if (typeof b.text !== "string" || !b.text.trim()) return { error: "Write what she says." };
  const text = b.text.trim();
  if (text.length > VOICE_MAX_CHARS) return { error: `A line is at most ${VOICE_MAX_CHARS.toLocaleString("en-US")} characters (this one has ${text.length.toLocaleString("en-US")}).` };

  if (!isOutputPreset(b.preset)) return { error: "Output must be voice_note, video or dry." };
  const preset = b.preset;

  let place: string | null = null;
  if (preset !== "dry") {
    const p = b.place === undefined || b.place === null || b.place === "" ? "auto" : b.place;
    if (typeof p !== "string" || (p !== "auto" && !isAskablePlace(p))) return { error: "Unknown place." };
    place = p;
  }

  const e = b.engine === undefined || b.engine === null || b.engine === "" ? "auto" : b.engine;
  if (typeof e !== "string" || !(VOICE_ENGINES as readonly string[]).includes(e)) return { error: "Engine must be auto, eleven_v3 or eleven_v4." };

  if (b.spoken !== undefined && typeof b.spoken !== "boolean") return { error: "spoken must be true or false." };
  return { characterId, voiceId, text, preset, place, engine: e as EngineChoice, spoken: b.spoken !== false };
}
