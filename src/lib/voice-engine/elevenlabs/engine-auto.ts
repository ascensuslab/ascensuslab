// "Auto" engine of the phrase library. Rule of the reference setup:
//   • Eleven v4 = best for ENGLISH spoken with a NATIVE English accent (American, British…);
//   • Eleven v3 = best as soon as a foreign accent must be kept (English with a Japanese, Spanish, French accent…)
//     and for every language other than English.
// Auto = v4 ONLY if the line is in English (team US) AND the voice, at ElevenLabs, says "English" + a native English
// accent. Everything else, including "nothing filled in", = v3: never v4 on a guess.
// A forced choice (v4 or v3) is kept per creator AND per voice. Pure module, tested by test/engine-auto.test.ts.

export type LibraryEngine = "eleven_v4" | "eleven_v3";
/** Choice of the phrase library: Auto (default) or a forced engine. */
export type EngineChoice = "auto" | LibraryEngine;
export const ENGINE_CHOICES: EngineChoice[] = ["auto", "eleven_v4", "eleven_v3"];

/** What ElevenLabs says about a voice (GET /v2/voices): `labels` (language, accent) and `verified_languages`. */
export interface VoiceDetails {
  name?: string | null;
  labels?: Record<string, string | null | undefined> | null;
  verified_languages?: { language?: string | null; accent?: string | null; locale?: string | null }[] | null;
}

/** Accents taken as NATIVE English (normalized: lower case, no punctuation). */
export const NATIVE_ENGLISH_ACCENTS: Record<string, string> = {
  american: "American", us: "American", usa: "American", "united states": "American", "en us": "American", "general american": "American",
  "standard american": "American", "us southern": "American", southern: "American", "new york": "American", californian: "American",
  british: "British", uk: "British", gb: "British", "en gb": "British", england: "British", "standard british": "British",
  rp: "British", "received pronunciation": "British", london: "British", scottish: "Scottish", welsh: "Welsh",
  irish: "Irish", ie: "Irish", "en ie": "Irish",
  australian: "Australian", au: "Australian", "en au": "Australian",
  canadian: "Canadian", ca: "Canadian", "en ca": "Canadian",
  "new zealand": "New Zealand", nz: "New Zealand", kiwi: "New Zealand", "en nz": "New Zealand",
  "south african": "South African", "en za": "South African",
};

const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[_\-()/.,]+/g, " ").replace(/\s+/g, " ").trim();
/** "english", "en", "en-US", "English (American)" → English. */
const isEnglish = (s: unknown) => { const n = norm(s); return n === "en" || n.startsWith("en ") || n === "english" || n.startsWith("english "); };
const cap = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** Native English accent found in a text ("American", "en-US", "english (american)"), else null. */
export function nativeAccentOf(raw: unknown): string | null {
  const n = norm(raw);
  if (!n) return null;
  if (NATIVE_ENGLISH_ACCENTS[n]) return NATIVE_ENGLISH_ACCENTS[n];
  // "english american", "american english", "en us" inside a longer text.
  const stripped = n.replace(/\benglish\b/g, " ").replace(/\baccent\b/g, " ").replace(/\s+/g, " ").trim();
  if (stripped && NATIVE_ENGLISH_ACCENTS[stripped]) return NATIVE_ENGLISH_ACCENTS[stripped];
  return null;
}

export type AutoReason = "native-english" | "foreign-accent" | "not-english-voice" | "no-accent" | "no-details" | "line-not-english";
export interface AutoDecision {
  engine: LibraryEngine;
  reason: AutoReason;
  /** Accent read (native or foreign), for the line shown to the user. */
  accent: string | null;
}

/**
 * Engine chosen by Auto for a line (`lineLang`: the line's team, FR or US) said by a voice.
 * Sources read, in order: `verified_languages` (language + accent / locale verified by ElevenLabs),
 * then `labels.language` / `labels.accent`.
 */
export function autoEngine(voice: VoiceDetails | null | undefined, lineLang: "FR" | "US" | string | null | undefined): AutoDecision {
  if (lineLang !== "US") return { engine: "eleven_v3", reason: "line-not-english", accent: null };
  if (!voice) return { engine: "eleven_v3", reason: "no-details", accent: null };
  // 1. Languages verified by ElevenLabs.
  for (const v of voice.verified_languages ?? []) {
    if (!v || !isEnglish(v.language ?? v.locale)) continue;
    const native = nativeAccentOf(v.accent) ?? (v.locale && norm(v.locale) !== "en" ? nativeAccentOf(v.locale) : null);
    if (native) return { engine: "eleven_v4", reason: "native-english", accent: native };
    if (norm(v.accent)) return { engine: "eleven_v3", reason: "foreign-accent", accent: cap(norm(v.accent)) };
  }
  // 2. The voice's labels.
  const labels = voice.labels ?? {};
  const lang = labels.language;
  const accent = labels.accent;
  if (norm(lang) && !isEnglish(lang)) return { engine: "eleven_v3", reason: "not-english-voice", accent: null };
  const native = nativeAccentOf(accent);
  if (native) return { engine: "eleven_v4", reason: "native-english", accent: native };
  if (norm(accent)) return { engine: "eleven_v3", reason: "foreign-accent", accent: cap(norm(accent)) };
  // English without an accent, or nothing at all: unknown = v3.
  return { engine: "eleven_v3", reason: norm(lang) ? "no-accent" : "no-details", accent: null };
}

/** The engine to use: the forced choice, else Auto. */
export function engineFor(choice: EngineChoice | null | undefined, voice: VoiceDetails | null | undefined, lineLang: string | null | undefined): LibraryEngine {
  return choice === "eleven_v4" || choice === "eleven_v3" ? choice : autoEngine(voice, lineLang).engine;
}

/** Choice read from a stored setting: unknown or retired engines become Auto; forced v4 and v3 stay forced. */
export function choiceOf(raw: unknown): EngineChoice {
  return raw === "eleven_v4" || raw === "eleven_v3" ? raw : "auto";
}

/** Line shown under the choice ({voice} / {accent} are replaced by the caller). */
export function autoReasonText(d: AutoDecision): string {
  switch (d.reason) {
    case "native-english": return "Auto: Eleven v4 — {voice} speaks English with a native accent ({accent})";
    case "foreign-accent": return "Auto: Eleven v3 — this voice keeps a foreign accent ({accent})";
    case "not-english-voice": return "Auto: Eleven v3 — this voice doesn't speak English natively";
    case "line-not-english": return "Auto: Eleven v3 — these lines aren't in English";
    case "no-accent": return "Auto: Eleven v3 — no accent set on this voice in ElevenLabs";
    default: return "Auto: Eleven v3 — no language or accent set on this voice in ElevenLabs";
  }
}

/** Forced choices, kept per creator AND per voice (key "creator|voiceId"): forcing v4 for one voice never
 *  spills onto another voice or another creator. Auto = no entry. */
export type ForcedEngines = Record<string, LibraryEngine>;
export const forcedKey = (creator: string, voiceId: string) => `${creator.trim().toLowerCase()}|${voiceId}`;

/** Choice for a creator and a voice. */
export function choiceFor(forced: unknown, creator: string, voiceId: string | null | undefined): EngineChoice {
  if (!voiceId || !forced || typeof forced !== "object" || Array.isArray(forced)) return "auto";
  return choiceOf((forced as Record<string, unknown>)[forcedKey(creator, voiceId)]);
}

/** New set of forced choices; "auto" removes the entry. */
export function withChoice(forced: unknown, creator: string, voiceId: string, choice: EngineChoice): ForcedEngines {
  const base: ForcedEngines = {};
  if (forced && typeof forced === "object" && !Array.isArray(forced)) {
    for (const [k, v] of Object.entries(forced as Record<string, unknown>)) if (v === "eleven_v4" || v === "eleven_v3") base[k] = v;
  }
  const key = forcedKey(creator, voiceId);
  if (choice === "auto") delete base[key];
  else base[key] = choice;
  return base;
}

// Language of a TYPED line, for the Auto engine of the chatters' "Voice note" card (Adam, 28/11/2026: v4 only for
// English said by a voice with a native English accent, v3 for the rest). CAUTIOUS guess: "en" only when it is
// clearly English (small English function words, no French / Spanish / other function word, no accented letter nor
// other alphabet); else null, so v3 — never v4 on a guess. Expressive tags ([laughs], [whispers]…) are ignored.
// Copy of CRM lib/voice-engine-auto.ts:134-177 (commit b585ac0), word lists and rule unchanged.
export const EN_WORDS = new Set([
  "the", "you", "your", "youre", "you're", "yours", "i", "im", "i'm", "ill", "i'll", "i've", "ive", "i'd", "it", "its", "it's", "is", "are", "am", "was", "were",
  "and", "to", "of", "for", "with", "what", "whats", "what's", "that", "thats", "that's", "this", "these", "those", "my", "mine", "so", "just", "want", "wanna", "gonna", "gotta",
  "got", "get", "do", "does", "did", "don't", "dont", "doesn't", "didn't", "can", "can't", "cant", "could", "will", "won't", "would", "wouldn't", "should", "know", "like",
  "love", "really", "here", "there", "how", "why", "when", "where", "who", "have", "has", "had", "be", "been", "not", "all", "now", "see", "tonight", "today", "babe", "baby",
  "honey", "u", "ur", "r", "lol", "omg", "hey", "hi", "hello", "yeah", "yes", "let's", "lets", "we", "our", "they", "them", "he", "she", "him", "her", "us", "some", "something",
  "about", "from", "at", "if", "but", "or", "too", "much", "more", "very", "think", "make", "send", "show", "tell", "miss", "missed", "cute", "sexy", "hot", "good", "thank", "thanks",
  "please", "sorry", "doing", "going", "come", "coming", "said", "say", "feel", "night", "morning", "pic", "pics", "video", "wait", "only", "one", "back",
]);
export const OTHER_WORDS = new Set([
  // French
  "je", "tu", "il", "elle", "nous", "vous", "ils", "elles", "les", "des", "est", "et", "une", "un", "pas", "que", "qui", "pour", "avec", "mais", "ou", "mon", "ma", "mes",
  "ton", "ta", "tes", "ce", "cette", "ces", "moi", "toi", "oui", "non", "bien", "tres", "bebe", "coucou", "salut", "merci", "trop", "ca", "suis", "es", "sont", "fait", "veux",
  "dans", "sur", "le", "la", "de", "du", "au", "aux", "cheri", "envie", "voir", "quoi", "comment", "aussi", "encore", "ici", "demain", "soir", "bisous",
  // Spanish, Portuguese, Italian, German
  "el", "los", "las", "por", "para", "con", "una", "uno", "estoy", "eres", "quiero", "tengo", "mi", "te", "se", "lo", "muy", "hola", "gracias", "pero", "como", "si",
  "amor", "guapo", "eu", "voce", "nao", "muito", "obrigado", "obrigada", "ciao", "sono", "ich", "und", "nicht", "ist", "das", "der", "mich", "dich",
]);

/** "en" when the line is clearly English, else null (unknown language = v3). */
export function guessLineLanguage(text: string | null | undefined): "en" | null {
  const plain = String(text ?? "").replace(/\[[^\]]*\]/g, " ").replace(/[’‘`]/g, "'").toLowerCase();
  // A letter outside a-z (é, ñ, ç, Cyrillic, Japanese…): surely not English.
  if (/(?![a-z])\p{L}/u.test(plain)) return null;
  const words = plain.match(/[a-z]+(?:'[a-z]+)*/g) ?? [];
  if (!words.length) return null;
  let en = 0, other = 0;
  for (const w of words) {
    // French / Italian elisions: "c'est", "j'ai", "l'amour", "qu'il".
    if (/^(?:[cjldmnst]|qu)'/.test(w)) { other++; continue; }
    if (OTHER_WORDS.has(w)) other++;
    else if (EN_WORDS.has(w)) en++;
  }
  if (en < 2) return null;
  if (other === 0) return "en";
  return en >= 3 && en >= other * 4 ? "en" : null;
}
