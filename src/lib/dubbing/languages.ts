// DB1 → DB2 (2026-12-12, docs/changes/2026-12-12-dubbing.md): the languages ElevenLabs Dubbing v2 takes — PURE
// (scripts/dubbing-golden.mts). Lab dubs with the Dubbing v2 model (POST /v1/dubbing/project, model_id "dubbing_v2"),
// whose codes are BCP-47 tags, a region-qualified one only for the listed dialects ("en-US", "es-MX"): the "Dubbing v2"
// table of https://elevenlabs.io/docs/help-center/product/dubbing/which-languages-are-supported-in-dubbing (read
// 2026-12-12; 108 tags = 94 languages + their dialects). The dialects' names are ours (the page lists tags only), in the
// site's own words where it has them ("American English").
// The SOURCE ("Spoken in") is the base language only: ElevenLabs ignores a region subtag there (transcription is per
// language), so the source menu lists no dialect.

export type DubLanguage = { code: string; name: string };

/** Every target language and dialect, A–Z by name. */
export const DUB_LANGUAGES: readonly DubLanguage[] = [
  { code: "af", name: "Afrikaans" },
  { code: "ak", name: "Akan" },
  { code: "sq", name: "Albanian" },
  { code: "en-US", name: "American English" },
  { code: "am", name: "Amharic" },
  { code: "ar", name: "Arabic" },
  { code: "es-AR", name: "Argentine Spanish" },
  { code: "hy", name: "Armenian" },
  { code: "as", name: "Assamese" },
  { code: "en-AU", name: "Australian English" },
  { code: "az", name: "Azerbaijani" },
  { code: "eu", name: "Basque" },
  { code: "be", name: "Belarusian" },
  { code: "bs", name: "Bosnian" },
  { code: "pt-BR", name: "Brazilian Portuguese" },
  { code: "en-GB", name: "British English" },
  { code: "bg", name: "Bulgarian" },
  { code: "my", name: "Burmese" },
  { code: "en-CA", name: "Canadian English" },
  { code: "fr-CA", name: "Canadian French" },
  { code: "yue", name: "Cantonese" },
  { code: "ca", name: "Catalan" },
  { code: "ceb", name: "Cebuano" },
  { code: "es-CL", name: "Chilean Spanish" },
  { code: "zh", name: "Chinese" },
  { code: "zh-TW", name: "Chinese (Taiwan)" },
  { code: "hr", name: "Croatian" },
  { code: "cs", name: "Czech" },
  { code: "da", name: "Danish" },
  { code: "dgo", name: "Dogri" },
  { code: "nl", name: "Dutch" },
  { code: "ar-EG", name: "Egyptian Arabic" },
  { code: "en", name: "English" },
  { code: "et", name: "Estonian" },
  { code: "pt-PT", name: "European Portuguese" },
  { code: "fil", name: "Filipino" },
  { code: "fi", name: "Finnish" },
  { code: "fr", name: "French" },
  { code: "fr-FR", name: "French (France)" },
  { code: "gl", name: "Galician" },
  { code: "ka", name: "Georgian" },
  { code: "de", name: "German" },
  { code: "el", name: "Greek" },
  { code: "gu", name: "Gujarati" },
  { code: "ha", name: "Hausa" },
  { code: "he", name: "Hebrew" },
  { code: "hi", name: "Hindi" },
  { code: "hu", name: "Hungarian" },
  { code: "is", name: "Icelandic" },
  { code: "id", name: "Indonesian" },
  { code: "it", name: "Italian" },
  { code: "ja", name: "Japanese" },
  { code: "jv", name: "Javanese" },
  { code: "kn", name: "Kannada" },
  { code: "kk", name: "Kazakh" },
  { code: "ki", name: "Kikuyu" },
  { code: "rw", name: "Kinyarwanda" },
  { code: "rn", name: "Kirundi" },
  { code: "ko", name: "Korean" },
  { code: "ky", name: "Kyrgyz" },
  { code: "lv", name: "Latvian" },
  { code: "lt", name: "Lithuanian" },
  { code: "lg", name: "Luganda" },
  { code: "mk", name: "Macedonian" },
  { code: "ms", name: "Malay" },
  { code: "ml", name: "Malayalam" },
  { code: "cmn", name: "Mandarin Chinese" },
  { code: "mr", name: "Marathi" },
  { code: "es-MX", name: "Mexican Spanish" },
  { code: "mn", name: "Mongolian" },
  { code: "ne", name: "Nepali" },
  { code: "no", name: "Norwegian" },
  { code: "fa", name: "Persian" },
  { code: "pl", name: "Polish" },
  { code: "pt", name: "Portuguese" },
  { code: "pa", name: "Punjabi" },
  { code: "ro", name: "Romanian" },
  { code: "ru", name: "Russian" },
  { code: "nso", name: "Sepedi" },
  { code: "st", name: "Sesotho" },
  { code: "sd", name: "Sindhi" },
  { code: "sk", name: "Slovak" },
  { code: "sl", name: "Slovenian" },
  { code: "es", name: "Spanish" },
  { code: "es-ES", name: "Spanish (Spain)" },
  { code: "su", name: "Sundanese" },
  { code: "sw", name: "Swahili" },
  { code: "ss", name: "Swati" },
  { code: "sv", name: "Swedish" },
  { code: "tg", name: "Tajik" },
  { code: "ta", name: "Tamil" },
  { code: "te", name: "Telugu" },
  { code: "th", name: "Thai" },
  { code: "bo", name: "Tibetan" },
  { code: "ts", name: "Tsonga" },
  { code: "tn", name: "Tswana" },
  { code: "tr", name: "Turkish" },
  { code: "uk", name: "Ukrainian" },
  { code: "ur", name: "Urdu" },
  { code: "ug", name: "Uyghur" },
  { code: "uz", name: "Uzbek" },
  { code: "ve", name: "Venda" },
  { code: "vi", name: "Vietnamese" },
  { code: "war", name: "Waray" },
  { code: "cy", name: "Welsh" },
  { code: "wo", name: "Wolof" },
  { code: "yo", name: "Yoruba" },
  { code: "zu", name: "Zulu" },
];

/** DB3 · The target menu's order = ElevenLabs' own Dubbing page, "Choose languages" (elevenlabs.io, read 2026-12-12, 104
 *  entries): the four English dialects, then A–Z by base name, a language's dialects right after it in the site's order.
 *  "French (France)" → fr-FR, "Mandarin" → cmn. Not mapped: "Tagalog" (no v2 tag in DUB_LANGUAGES). Ours the site
 *  doesn't list (en, fil, fr, pt, es) follow at the end, A–Z by name. */
export const ELEVENLABS_DUB_ORDER: readonly string[] = [
  "en-US", "en-AU", "en-CA", "en-GB",
  "af", "ak", "sq", "am", "ar", "ar-EG", "hy", "as", "az", "eu", "be", "bs", "bg", "my", "ca", "yue", "ceb", "zh", "zh-TW",
  "hr", "cs", "da", "dgo", "nl", "et", "fi", "fr-FR", "fr-CA", "gl", "ka", "de", "el", "gu", "ha", "he", "hi", "hu", "is",
  "id", "it", "ja", "jv", "kn", "kk", "ki", "rw", "rn", "ko", "ky", "lv", "lt", "lg", "mk", "ms", "ml", "cmn", "mr", "mn",
  "ne", "no", "fa", "pl", "pt-PT", "pt-BR", "pa", "ro", "ru", "nso", "st", "sd", "sk", "sl", "es-ES", "es-AR", "es-CL",
  "es-MX", "su", "sw", "ss", "sv", "tg", "ta", "te", "th", "bo", "ts", "tn", "tr", "uk", "ur", "ug", "uz", "ve", "vi", "war",
  "cy", "wo", "yo", "zu",
];

/** The target the menu opens on: American English, the target Adam picks on elevenlabs.io (2026-12-12). */
export const DEFAULT_DUB_TARGET = "en-US";

const BY_CODE = new Map(DUB_LANGUAGES.map((l) => [l.code, l]));
/** the source menu's languages: the base tags only */
export const DUB_SOURCE_LANGUAGES: readonly DubLanguage[] = DUB_LANGUAGES.filter((l) => !l.code.includes("-"));
const SOURCE_CODES = new Set(DUB_SOURCE_LANGUAGES.map((l) => l.code));
/** Every target language in the menu's order: ELEVENLABS_DUB_ORDER, then the rest of DUB_LANGUAGES A–Z (nothing lost). */
export const DUB_TARGET_LANGUAGES: readonly DubLanguage[] = [
  ...ELEVENLABS_DUB_ORDER.map((c) => BY_CODE.get(c)).filter((l): l is DubLanguage => !!l),
  ...DUB_LANGUAGES.filter((l) => !ELEVENLABS_DUB_ORDER.includes(l.code)),
];

/** True when `code` is one of DUB_LANGUAGES' tags (exact, as listed: "en-US", "es"). */
export const isDubLanguage = (code: unknown): code is string => typeof code === "string" && BY_CODE.has(code);
/** True when `code` is a source language (a base tag of DUB_LANGUAGES). */
export const isDubSourceLanguage = (code: unknown): code is string => typeof code === "string" && SOURCE_CODES.has(code);

/** The base language of a tag ("en-US" → "en"). */
export const baseLanguage = (code: string): string => code.split("-")[0].toLowerCase();

let names: Intl.DisplayNames | null | undefined;
const displayName = (code: string): string | null => {
  try {
    if (names === undefined) names = new Intl.DisplayNames(["en"], { type: "language" });
    const n = names?.of(code);
    return n && n.toLowerCase().split(" ")[0] !== baseLanguage(code) ? n : null; // an unknown tag comes back as itself ("xx (QQ)")
  } catch {
    return null;
  }
};

/** A language's name ("en-US" → "American English"); "auto" / empty → "Auto-detect". A tag v2 doesn't list (a Dubbing
 *  v1 dub of the history, "ast") → its English name (Intl), else the base's, else the tag in capitals. */
export function dubLanguageName(code: string | null | undefined): string {
  if (!code || code === "auto") return "Auto-detect";
  const hit = BY_CODE.get(code) ?? BY_CODE.get(code.toLowerCase());
  if (hit) return hit.name;
  return displayName(code) ?? BY_CODE.get(baseLanguage(code))?.name ?? code.toUpperCase();
}

/** The menu's groups: one flat list — the target menu in ElevenLabs' order (DUB_TARGET_LANGUAGES), the source menu
 *  the base languages A–Z. */
export function dubLanguageGroups(kind: "target" | "source" = "target"): { group: string; items: DubLanguage[] }[] {
  if (kind === "source") return [{ group: "All languages", items: [...DUB_SOURCE_LANGUAGES] }];
  return [{ group: "All languages", items: [...DUB_TARGET_LANGUAGES] }];
}
