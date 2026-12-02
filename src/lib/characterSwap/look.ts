// Her look (CSW6, 2026-12-01): the words the Character swap prompt writes her with, kept per character in
// characters.settings.look (a jsonb column the characters already have — no migration). The owner's two templates
// (docs/character-swap/A-pose-match.md, B-body-match.md) differ per character only in these words: her hair, what her
// body pictures give (Pose match: "her body shape and her bust"; Body match: "her body"), what the body pictures wear
// (grey clothes or white underwear) and the closing age line. The reel's look (src/lib/reels/prompts.ts ReelLook) is
// the same idea, so a character's look is a ReelLook plus the two words the templates add; its reel-only fields
// (describe, hairVideo, tattoos) are stored for the reel recipes and not read by the swap.
// A field she has none of is never another character's (12-02: Elena's video swap got Aria's hair that way): her own
// words (hair, the reel's three) are left out of the prompt, the structural ones are neutral (NO_SWAP_LOOK).
// Pure: the routes, the Studio, the character page, the seed script and the golden read it.
import { ARIA_LOOK, NO_LOOK, readLook, type ReelLook } from "@/lib/reels/prompts";

export type CharacterLook = ReelLook & {
  /** Body match: "Images 3 and 4 are <body>: her shoulders, bust, waist, hips and thighs come only from them; …" */
  body: string;
  /** what her body pictures wear: "…; <clothes>, and the white circle only hides a face." */
  clothes: string;
};
export type LookKey = keyof CharacterLook;
/** a look as stored: only the fields she has */
export type StoredLook = Partial<CharacterLook>;

/** Aria's: the reel's ARIA_LOOK + the two words of the templates' Aria headers */
export const ARIA_SWAP_LOOK: CharacterLook = {
  ...ARIA_LOOK,
  body: "her body and her very large bust",
  clothes: "the grey clothes in them are never worn and never appear",
};

/** a look with no words of her own: neutral structure, nothing of hers (the hair sentence is left out) */
export const NO_SWAP_LOOK: CharacterLook = {
  ...NO_LOOK,
  body: "her body",
  clothes: "the clothes in them are never worn and never appear",
};

/** the fields, in the order the character page shows them; `swap` = the Character swap prompt reads it */
export const LOOK_FIELDS: readonly { key: LookKey; label: string; hint: string; swap: boolean }[] = [
  { key: "hair", label: "Hair", hint: "Her hair is …", swap: true },
  { key: "figure", label: "Pose match", hint: "Images 3 and 4 give only …", swap: true },
  { key: "body", label: "Body match", hint: "Images 3 and 4 are …", swap: true },
  { key: "clothes", label: "Her body pictures", hint: "… , and the white circle only hides a face.", swap: true },
  { key: "age", label: "Age", hint: "The closing line", swap: true },
  { key: "describe", label: "Video swap: Neon writes her as", hint: "… instead write that she is …", swap: false },
  { key: "hairVideo", label: "Video swap: her hair", hint: "Her hair is … (the video)", swap: false },
  { key: "tattoos", label: "Video swap: tattoos", hint: "Tattoos: …", swap: false },
];
export const LOOK_KEYS: readonly LookKey[] = LOOK_FIELDS.map((f) => f.key);
/** the longest a field may be */
export const LOOK_FIELD_MAX = 600;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** a stored look → its known, non-empty fields (trimmed); none → null. Pure. */
export function readStoredLook(v: unknown): StoredLook | null {
  if (!isObj(v)) return null;
  const out: StoredLook = {};
  for (const k of LOOK_KEYS) {
    const x = v[k];
    if (typeof x === "string" && x.trim()) out[k] = x.trim().slice(0, LOOK_FIELD_MAX);
  }
  return Object.keys(out).length ? out : null;
}

/** a look to write, checked: an object of text fields (an empty one is left out; nothing left = null, which clears
 *  it). Pure. */
export function checkLook(v: unknown): { ok: true; look: StoredLook | null } | { ok: false; error: string } {
  if (!isObj(v)) return { ok: false, error: "Her look must be an object of text fields." };
  const unknown = Object.keys(v).filter((k) => !(LOOK_KEYS as readonly string[]).includes(k));
  if (unknown.length) return { ok: false, error: `Her look has no field ${unknown.map((k) => `"${k}"`).join(", ")} (its fields: ${LOOK_KEYS.join(", ")}).` };
  for (const k of LOOK_KEYS) {
    const x = v[k];
    if (x !== undefined && x !== null && typeof x !== "string") return { ok: false, error: `Her look's ${k} must be text.` };
    if (typeof x === "string" && x.trim().length > LOOK_FIELD_MAX) return { ok: false, error: `Her look's ${k} is too long (at most ${LOOK_FIELD_MAX} characters).` };
  }
  return { ok: true, look: readStoredLook(v) };
}

/** the look the prompts use: each field hers, else NO_SWAP_LOOK's (readLook's rule, which also derives the video's hair). Pure. */
export function lookOf(v: unknown): CharacterLook {
  const o = isObj(v) ? v : {};
  const s = (k: "body" | "clothes") => (typeof o[k] === "string" && (o[k] as string).trim() ? (o[k] as string).trim() : NO_SWAP_LOOK[k]);
  return { ...readLook(v), body: s("body"), clothes: s("clothes") };
}

/** The four characters of the templates (docs/character-swap/*.md, the HEADER sections), by name — what
 *  scripts/seed-character-looks.mts writes. Only the fields the templates give: the reel-only ones are Aria's alone. */
const WHITE: Pick<CharacterLook, "figure" | "body" | "clothes" | "age"> = {
  figure: "her body shape and her bust",
  body: "her body",
  clothes: "the white underwear in them is never worn and never appears",
  age: ARIA_LOOK.age,
};
/** The owner, 2026-12-01 12:12Z: "remove the middle parting thing from all": the seeded looks are the templates' words
 *  without " with a middle parting" (the templates' .md files stay as tested; ARIA_SWAP_LOOK keeps them for the goldens). */
const NO_PARTING = / with a middle parting/g;
const noParting = (l: StoredLook): StoredLook =>
  Object.fromEntries(Object.entries(l).map(([k, v]) => [k, typeof v === "string" ? v.replace(NO_PARTING, "") : v])) as StoredLook;
export const SEED_LOOKS: Readonly<Record<"aria" | "isa" | "elena" | "katzu", StoredLook>> = {
  aria: noParting({ ...ARIA_SWAP_LOOK }),
  isa: { hair: "long, straight and golden blonde, exactly as in image 2", ...WHITE },
  elena: { hair: "long, straight and auburn copper-brown, exactly as in image 2", ...WHITE },
  katzu: { hair: "long, straight, sleek and black, exactly as in image 2", ...WHITE },
};
