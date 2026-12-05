// Expressive audio tags of Eleven v3 / v4 ([laughs], [whispers]…), the French tags written in the phrase library,
// and the helpers that read a tagged script. Values are part of the reference setup.

/** The v3 tags offered (ElevenLabs accepts others, in English between brackets; these cover a chat voice note). */
export const V3_TAGS = [
  "laughs", "giggles", "chuckles", "sighs", "exhales", "gasps", "whispers", "softly",
  "teasing", "playfully", "flirty", "excited", "happy", "sad", "surprised", "curious",
  "sarcastic", "seductive", "breathy", "hesitant", "pause",
] as const;

/** Tags written in French in the library texts → tags understood by Eleven v3. */
export const FRENCH_TAGS: readonly [RegExp, string][] = [
  [/\[souffle\]/gi, "[exhales]"],
  [/\[rire\]/gi, "[laughs]"],
  [/\[chuchoté\]/gi, "[whispers]"],
  [/\[gémissement léger\]/gi, "[moans softly]"],
];

/** Neutral token for the creator's first name inside library phrases. */
export const NAME_TOKEN = "{name}";

/**
 * Text ready for a creator's voice: French tags converted to v3 tags, and the name token replaced by the creator's
 * first name ("moi c'est {name}" → "moi c'est Mia"). Without a name, the token is removed.
 */
export function speakableText(text: string, creatorName: string | null | undefined): string {
  let out = text;
  for (const [re, tag] of FRENCH_TAGS) out = out.replace(re, tag);
  return out.split(NAME_TOKEN).join((creatorName ?? "").trim()).replace(/\s{2,}/g, " ").trim();
}

/** What is said, without the v3 expression tags ([flirty], [pause]…). */
export function spokenText(text: string): string {
  return text.replace(/\[[^\]]{1,30}\]/g, " ").replace(/\s+/g, " ").replace(/\s+([,.!?…])/g, "$1").trim();
}
