// DB1 (2026-12-12, docs/changes/2026-12-12-dubbing.md): the languages ElevenLabs Dubbing takes — PURE
// (scripts/dubbing-golden.mts). The dub endpoint Lab uses (POST /v1/dubbing, the one that renders the dubbed VIDEO) runs
// the Dubbing v1 model, whose languages are Eleven v3's and take the BASE tag only (no "es-MX"): the "Dubbing v1" table
// of https://elevenlabs.io/docs/help-center/product/dubbing/which-languages-are-supported-in-dubbing (read 2026-12-12).

export type DubLanguage = { code: string; name: string };

/** Every target language, A–Z by name. */
export const DUB_LANGUAGES: readonly DubLanguage[] = [
  { code: "af", name: "Afrikaans" },
  { code: "ar", name: "Arabic" },
  { code: "hy", name: "Armenian" },
  { code: "as", name: "Assamese" },
  { code: "ast", name: "Asturian" },
  { code: "az", name: "Azerbaijani" },
  { code: "be", name: "Belarusian" },
  { code: "bn", name: "Bengali" },
  { code: "bs", name: "Bosnian" },
  { code: "bg", name: "Bulgarian" },
  { code: "my", name: "Burmese" },
  { code: "yue", name: "Cantonese" },
  { code: "ca", name: "Catalan" },
  { code: "ceb", name: "Cebuano" },
  { code: "ny", name: "Chichewa" },
  { code: "zh", name: "Chinese" },
  { code: "hr", name: "Croatian" },
  { code: "cs", name: "Czech" },
  { code: "da", name: "Danish" },
  { code: "nl", name: "Dutch" },
  { code: "en", name: "English" },
  { code: "et", name: "Estonian" },
  { code: "fil", name: "Filipino" },
  { code: "fi", name: "Finnish" },
  { code: "fr", name: "French" },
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
  { code: "ga", name: "Irish" },
  { code: "it", name: "Italian" },
  { code: "ja", name: "Japanese" },
  { code: "jv", name: "Javanese" },
  { code: "kn", name: "Kannada" },
  { code: "kk", name: "Kazakh" },
  { code: "ko", name: "Korean" },
  { code: "ky", name: "Kyrgyz" },
  { code: "lv", name: "Latvian" },
  { code: "ln", name: "Lingala" },
  { code: "lt", name: "Lithuanian" },
  { code: "lb", name: "Luxembourgish" },
  { code: "mk", name: "Macedonian" },
  { code: "ms", name: "Malay" },
  { code: "ml", name: "Malayalam" },
  { code: "mt", name: "Maltese" },
  { code: "mi", name: "Maori" },
  { code: "mr", name: "Marathi" },
  { code: "mn", name: "Mongolian" },
  { code: "ne", name: "Nepali" },
  { code: "no", name: "Norwegian" },
  { code: "oc", name: "Occitan" },
  { code: "or", name: "Odia" },
  { code: "ps", name: "Pashto" },
  { code: "fa", name: "Persian" },
  { code: "pl", name: "Polish" },
  { code: "pt", name: "Portuguese" },
  { code: "pa", name: "Punjabi" },
  { code: "ro", name: "Romanian" },
  { code: "ru", name: "Russian" },
  { code: "sr", name: "Serbian" },
  { code: "sd", name: "Sindhi" },
  { code: "sk", name: "Slovak" },
  { code: "sl", name: "Slovenian" },
  { code: "so", name: "Somali" },
  { code: "es", name: "Spanish" },
  { code: "sw", name: "Swahili" },
  { code: "sv", name: "Swedish" },
  { code: "tl", name: "Tagalog" },
  { code: "tg", name: "Tajik" },
  { code: "ta", name: "Tamil" },
  { code: "te", name: "Telugu" },
  { code: "th", name: "Thai" },
  { code: "tr", name: "Turkish" },
  { code: "uk", name: "Ukrainian" },
  { code: "ur", name: "Urdu" },
  { code: "uz", name: "Uzbek" },
  { code: "vi", name: "Vietnamese" },
  { code: "cy", name: "Welsh" },
  { code: "yo", name: "Yoruba" },
];

/** The ones the agency uses most, shown first in the menus (in this order). */
export const COMMON_DUB_CODES: readonly string[] = ["en", "es", "fr", "pt", "de", "it", "ru", "ar", "ja", "ko", "zh", "hi"];

/** The target the menu opens on. */
export const DEFAULT_DUB_TARGET = "es";

const BY_CODE = new Map(DUB_LANGUAGES.map((l) => [l.code, l]));

/** True when `code` is one of DUB_LANGUAGES' codes (exact, lowercase). */
export const isDubLanguage = (code: unknown): code is string => typeof code === "string" && BY_CODE.has(code);

/** A language's name ("es" → "Spanish"); "auto" → "Auto-detect"; an unknown code → the code in capitals ("XX"). */
export function dubLanguageName(code: string | null | undefined): string {
  if (!code) return "Auto-detect";
  if (code === "auto") return "Auto-detect";
  const base = code.toLowerCase().split("-")[0];
  return BY_CODE.get(code.toLowerCase())?.name ?? BY_CODE.get(base)?.name ?? code.toUpperCase();
}

/** The menu's groups: Common (COMMON_DUB_CODES' order), then every language A–Z. */
export function dubLanguageGroups(): { group: string; items: DubLanguage[] }[] {
  const common = COMMON_DUB_CODES.map((c) => BY_CODE.get(c)).filter((l): l is DubLanguage => !!l);
  return [
    { group: "Common", items: common },
    { group: "All languages", items: [...DUB_LANGUAGES] },
  ];
}
