// RV1a (2026-12-05, docs/VOICE.md): an account's RealVoice history — PURE (scripts/voice-golden.mts). One JSON
// document per account in the voice store (`generations/<owner>/voice/index.json`, keys.ts), updated with the store's
// atomic updateJson; newest first, the last VOICE_HISTORY_MAX lines. No table: RV1 asks for no migration.
import { isVoiceId } from "@/lib/voice/keys";

export const VOICE_HISTORY_MAX = 200;

export type VoiceLine = {
  id: string;
  characterId: string;
  voiceId: string;
  /** what was typed */
  text: string;
  /** what she actually says (the rewrite), or the typed text when the rewrite was off */
  spoken: string;
  preset: "voice_note" | "video" | "dry";
  /** the place under the voice (a catalogue id), null when none (dry) */
  place: string | null;
  placeAuto: boolean;
  /** the ElevenLabs engine that spoke ("eleven_v3" | "eleven_v4") */
  engine: string;
  chars: number;
  seconds: number;
  created_at: string;
  /** the person who made it (the session's actor id) */
  by: string;
};

const isLine = (v: unknown): v is VoiceLine => {
  const r = v as Partial<VoiceLine> | null;
  return !!r && typeof r === "object" && isVoiceId(r.id) && typeof r.characterId === "string" && typeof r.created_at === "string";
};

/** The stored document → its lines (a bad row dropped; anything else → []). */
export function readHistory(raw: unknown): VoiceLine[] {
  return Array.isArray(raw) ? raw.filter(isLine) : [];
}

/** The history with `line` added in front (a repeat of its id replaced), capped at VOICE_HISTORY_MAX. */
export function withLine(cur: unknown, line: VoiceLine): VoiceLine[] {
  return [line, ...readHistory(cur).filter((l) => l.id !== line.id)].slice(0, VOICE_HISTORY_MAX);
}

/** The lines of one character (all when `characterId` is empty), newest first. */
export function historyFor(cur: unknown, characterId?: string | null): VoiceLine[] {
  const all = readHistory(cur).slice().sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
  return characterId ? all.filter((l) => l.characterId === characterId) : all;
}
