// RV1a (2026-12-05, docs/VOICE.md): where a RealVoice line is kept in the voice store — PURE (scripts/voice-golden.mts).
//   generations/<owner>/voice/<id>.mp3   the line as she says it (the engine's own id: base36 time + random)
//   generations/<owner>/voice/index.json the account's history (last VOICE_HISTORY_MAX, newest first)
// The owner id is sanitized before it enters a key (CLAUDE.md: user ids in storage paths are sanitized).

/** The account id as a key segment: letters, digits, "-" and "_" only, at most 80 (a UUID passes unchanged). */
export function ownerSegment(ownerId: string): string {
  const s = String(ownerId ?? "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
  return s && !/^_+$/.test(s) ? s : "x";
}

/** The folder of an account's voice lines. */
export const voicePrefix = (ownerId: string): string => `generations/${ownerSegment(ownerId)}/voice`;
/** The account's history document. */
export const voiceIndexKey = (ownerId: string): string => `${voicePrefix(ownerId)}/index.json`;
/** One line's MP3. */
export const voiceFileKey = (ownerId: string, id: string): string => `${voicePrefix(ownerId)}/${id}.mp3`;

/** A line id as the routes take it (the engine's newId(): lowercase base36, no prefix). */
export const isVoiceId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]{6,40}$/.test(v);

/** The id of a stored line from its key (`…/voice/<id>.mp3`), or null when the key is not one of `ownerId`'s lines. */
export function voiceIdOfKey(ownerId: string, key: string): string | null {
  const pre = `${voicePrefix(ownerId)}/`;
  if (!key.startsWith(pre) || !key.endsWith(".mp3")) return null;
  const id = key.slice(pre.length, -".mp3".length);
  return isVoiceId(id) ? id : null;
}
