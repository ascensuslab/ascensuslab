// RV1a (2026-12-05, docs/VOICE.md): an account's RealVoice history — PURE (scripts/voice-golden.mts). One JSON
// document per account in the voice store (`generations/<owner>/voice/index.json`, keys.ts), updated with the store's
// atomic updateJson; newest first, the last VOICE_HISTORY_MAX lines. No table: RV1 asks for no migration.
import { isVoiceId } from "@/lib/voice/keys";

export const VOICE_HISTORY_MAX = 200;

/** VE-3 (OP5a 2026-12-07): the lines one person may make in any 24 hours (ElevenLabs + the rewrite run on the agency's
 *  keys). The busiest person-day so far (production, read 12-07): 9 lines, 729 characters — the default is over 5× that.
 *  `VOICE_DAILY_LINES` (a whole number ≥ 1) overrides it; anything else → the default. */
export const VOICE_DAILY_LINES_DEFAULT = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

export function voiceDailyLines(env: Record<string, string | undefined>): number {
  const n = Number(env.VOICE_DAILY_LINES);
  return Number.isInteger(n) && n >= 1 ? n : VOICE_DAILY_LINES_DEFAULT;
}

export const VOICE_CAP_CODE = "voice_daily_cap";

/** Why one more line by `by` is refused now (null = go), counted from the account's kept history:
 *   - this person's lines in the last 24 h reached `cap`;
 *   - the history is full (VOICE_HISTORY_MAX) and its OLDEST kept line is under 24 h old: the account made that many
 *     lines in a day, so no one's count can be trusted past it — refused for everyone until a day has passed.
 *  The second rule is what makes the first exact: while it holds back, every line of the last 24 h is still kept. PURE. */
export function voiceCapRefusal(cur: unknown, by: string, now: number, cap: number): string | null {
  const lines = readHistory(cur);
  const since = now - DAY_MS;
  const at = (l: VoiceLine) => Date.parse(l.created_at);
  if (lines.length >= VOICE_HISTORY_MAX && lines.every((l) => at(l) > since)) {
    return `This account made ${VOICE_HISTORY_MAX} voice lines in the last 24 hours — the daily limit. Nothing was made or paid; try again later.`;
  }
  const mine = lines.filter((l) => l.by === by && at(l) > since).length;
  if (mine >= cap) {
    return `You made ${mine} voice lines in the last 24 hours — the daily limit is ${cap}. Nothing was made or paid; try again later.`;
  }
  return null;
}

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
