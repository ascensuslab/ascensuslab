// SV5 (2026-12-06, Adam): an outfit EXTRACTED from a photo ("Extract this outfit as if worn by an invisible person. White
// background.", "Product photography of the exact outfit … invisible ghost mannequin … e-commerce catalog style") is no
// final content: it belongs in the Library, in the character's Clean folder. The Studio's Save on such a try becomes "Save
// to Library" (studio/play/session/SaveToLibrary.tsx). This file says which tries those are. PURE (the golden drives it).
//
// The rule, conservative (an ordinary "Elena wearing a red dress at the beach" is never one):
//   a garment word (outfit · garment · clothing · clothes · apparel) AND one of
//     - a body-less cue: an invisible person / body / wearer / model / mannequin, a ghost mannequin, hollow, a flat lay,
//       a packshot, no person / model / body, without a person, remove the person / model / woman …
//     - "extract" / "isolate" with the garment as its object (≤ 3 words apart, either order: "extract this outfit",
//       "the outfit isolated") — "extract her face and put her in the outfit" is not one
//     - a product cue (product photo / photography / shot / image, e-commerce, catalog) while nobody is said to wear or
//       model it ("Elena wearing this outfit, e-commerce catalog style" is a person's picture)
//   A white background alone never decides it (a person in a white outfit on a white background is content).
//   The template's name counts as well: the same rule, or "ghost mannequin" alone ("Outfit extraction", "Extract outfit").

const GARMENT = /\b(?:outfits?|garments?|clothing|clothes|apparel)\b/i;
const GARMENT_WORD = "(?:outfits?|garments?|clothing|clothes|apparel)";

const BODYLESS: readonly RegExp[] = [
  /\binvisible\s+(?:person|people|body|bodies|wearer|model|mannequin|man|woman|human|figure)\b/i,
  /\bghost(?:ed)?[\s-]*mannequin\b/i,
  /\bhollow\b/i,
  /\bflat[\s-]*lay\b/i,
  /\bpack[\s-]*shot\b/i,
  /\bno\s+(?:person|people|model|body|human|humans|one|mannequin)\b/i,
  /\bwithout\s+(?:a\s+|the\s+|any\s+)?(?:person|people|model|body|human|wearer)\b/i,
  /\bremov(?:e|ed|ing)\s+(?:the\s+|her\s+|his\s+|any\s+)?(?:person|people|model|body|woman|girl|man|human|wearer)\b/i,
];

/** "extract" / "isolate" with the garment as its object, at most 3 words apart, either order */
const EXTRACT: readonly RegExp[] = [
  new RegExp(`\\b(?:extract|isolat)\\w*\\s+(?:[\\w'’-]+\\s+){0,3}${GARMENT_WORD}\\b`, "i"),
  new RegExp(`\\b${GARMENT_WORD}\\s+(?:[\\w'’-]+\\s+){0,3}(?:extract|isolat)\\w*\\b`, "i"),
];

const PRODUCT: readonly RegExp[] = [
  /\bproduct\s+(?:photo|photos|photograph|photography|shot|shots|image|images|picture|pictures)\b/i,
  /\be[\s-]?commerce\b/i,
  /\bcatalog(?:ue)?\b/i,
];

/** someone wears or models it — a person's picture, whatever the style */
const WORN = /\b(?:wearing|wears|wore|dressed\s+in|modell?ing|modell?ed\s+by|posing|poses|on\s+(?:a\s+)?model)\b/i;

const any = (rs: readonly RegExp[], s: string): boolean => rs.some((r) => r.test(s));

/** the rule on one text (a prompt, or a template's name) */
function textIsExtraction(text: string): boolean {
  const s = text.replace(/\s+/g, " ").trim();
  if (!s || !GARMENT.test(s)) return false;
  if (any(BODYLESS, s) || any(EXTRACT, s)) return true;
  return any(PRODUCT, s) && !WORN.test(s);
}

/** Is this try an outfit extraction (a garment as a product shot, nobody in it)? Its prompt, and its template's name when
 *  it has one. Pure. */
export function isOutfitExtraction(prompt: string | null | undefined, templateName?: string | null): boolean {
  if (typeof prompt === "string" && textIsExtraction(prompt)) return true;
  if (typeof templateName === "string" && templateName.trim()) {
    const name = templateName.trim();
    return textIsExtraction(name) || /\bghost[\s-]*mannequin\b/i.test(name);
  }
  return false;
}

/** The words of the Save-to-Library popover and its toast (one place: the golden reads them). */
export const OUTFIT_SAVE_WORDS = {
  button: "Save to Library",
  buttonN: (n: number) => `Save ${n} to Library`,
  buttonTip: "This try extracts an outfit: save it to the Library, in her Clean folder",
  buttonTipN: (n: number) => `These tries extract outfits: save the ${n === 1 ? "picked try" : `${n} picked tries`} to the Library, in her Clean folder`,
  title: "Save to Library",
  folder: "Folder",
  save: "Save",
  saveTip: "Copy the picture into the Library and put it in this folder (the try stays as it is)",
  instead: "Save to folders instead…",
  insteadTip: "Open the usual Saved folder picker instead",
  done: "Saved to the Library",
  // RD1c: the toast while the save runs (the popover closed at once)
  saving: "Saving to the Library…",
  open: "Open",
  failed: "Not saved to the Library",
  reading: "Reading the Library…",
  noCharacters: "No characters yet: make one first, or save to folders instead.",
  // RD1: the raw photos the extraction was made from move to her Raw › Done (the toast says so, with Undo)
  rawDone: (n: number) => (n === 1 ? "Raw photo moved to Done" : `${n} raw photos moved to Done`),
  undo: "Undo",
  rawBack: (n: number) => (n === 1 ? "Raw photo moved back to Raw" : `${n} raw photos moved back to Raw`),
  rawBackFailed: "The raw photo could not be moved back",
} as const;

/** "Library › Anna › Clean › gym girl" — the destination line (`path` = her link path: "clean", "clean/gym girl"). */
export function outfitDestination(name: string | null, path: string): string {
  const parts = path.split("/").filter(Boolean);
  const words = parts.map((p, i) => (i === 0 ? (p === "clean" ? "Clean" : p === "raw" ? "Raw" : p) : p));
  return ["Library", name || "her", ...words].join(" › ");
}
