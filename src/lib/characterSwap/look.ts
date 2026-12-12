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
  /** HD1 (2026-12-11): her one free description — when set, the templates' structural words are fixed (FIXED_SWAP_LOOK)
   *  and this sentence carries everything of hers ("" = none) */
  description: string;
  /** SW1 (2026-12-11): written without the old boxes (her description, or no look at all) — the templates' opening names
   *  what is actually sent (image 3 her bust, image 4 her body from all sides) and no white circle; false = a run made
   *  with the old boxes, written as it was */
  plain: boolean;
  /** Body match: "Images 3 and 4 are <body>: her shoulders, bust, waist, hips and thighs come only from them; …" */
  body: string;
  /** what her body pictures wear: "…; <clothes>, and the white circle only hides a face." */
  clothes: string;
};
export type LookKey = Exclude<keyof CharacterLook, "plain">;
/** a look as stored: only the fields she has (+ HD1: the engines her description is switched off for) */
export type StoredLook = Partial<Omit<CharacterLook, "plain">> & { off?: LookUse[] };

// ── HD1 (2026-12-11, Bartolic: "we only want her description please not 5 different text boxes") ──
// One free text per character (settings.look.description), optionally used per engine (settings.look.off lists the
// engines it is switched off for; none = used everywhere it is read). The old per-template fields stay readable for runs
// made before (their inputs carry them) and seed the description's first text (descriptionOf), but a new press sends
// only the description (pressLook).
export type LookUse = "swap" | "krea2" | "happywan";
export const LOOK_USES: readonly { key: LookUse; label: string; hint: string }[] = [
  { key: "swap", label: "Character swap", hint: "the Seedream swap prompt (pictures and video)" },
  { key: "krea2", label: "Krea 2", hint: "the Qwen3.8 Flash prompt writer" },
  // HW1 (2026-12-12): Motion control's HappyWan prompt (lib/happywan/model.ts hwPrompt: a "HER LOOK:" line)
  { key: "happywan", label: "Motion control", hint: "the HappyWan video prompt" },
];
export const DESCRIPTION_MAX = 1500;
const stripImgRef = (s: string) => s.replace(/,?\s*exactly as in image \d+\.?/gi, "").trim();
const sentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);
/** Her description: the stored one, else the old fields' words (her hair; Krea 2's character details) as a first text —
 *  saving the box makes it hers. "" = none. A description she emptied and saved is stored as "" and stays empty (wave 4
 *  A6, 12-12: it was dropped, so the old words came back as her description on the page and in every press). Pure. */
export function descriptionOf(stored: StoredLook | null | undefined, krea2Details?: string | null): string {
  if (typeof stored?.description === "string") return stored.description.trim();
  const parts: string[] = [];
  if (stored?.hair) parts.push(`Her hair is ${sentence(stripImgRef(stored.hair))}`);
  if (krea2Details?.trim()) parts.push(sentence(krea2Details.trim()));
  return parts.join(" ");
}
/** is her description used by `engine` (not switched off on her page). Pure. */
export const descriptionOn = (stored: StoredLook | null | undefined, engine: LookUse): boolean => !stored?.off?.includes(engine);
/** what a NEW press sends as `look` for `engine`: her description alone (also Neon's "write that she is …" in the video
 *  swap), or null when she has none or it is switched off there. Pure. */
export function pressLook(stored: StoredLook | null | undefined, engine: LookUse, krea2Details?: string | null): StoredLook | null {
  if (!descriptionOn(stored, engine)) return null;
  const d = descriptionOf(stored, krea2Details);
  if (!d) return null;
  return engine === "swap" ? { description: d, describe: d } : { description: d };
}
/** the templates' structural words when she is written by her description (no per-character boxes) */
export const FIXED_SWAP_LOOK: Pick<CharacterLook, "figure" | "body" | "clothes" | "age"> = {
  figure: "her body shape and her bust",
  body: "her body",
  clothes: "the clothes in them are never worn and never appear",
  age: "She is an adult woman in her early twenties.",
};

/** Aria's: the reel's ARIA_LOOK + the two words of the templates' Aria headers */
export const ARIA_SWAP_LOOK: CharacterLook = {
  ...ARIA_LOOK,
  description: "",
  plain: false,
  body: "her body and her very large bust",
  clothes: "the grey clothes in them are never worn and never appear",
};

/** a look with no words of her own: neutral structure, nothing of hers (the hair sentence is left out) */
export const NO_SWAP_LOOK: CharacterLook = {
  ...NO_LOOK,
  description: "",
  plain: true,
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
  // an empty one is kept: she emptied it (descriptionOf — the old words never seed it again)
  if (typeof v.description === "string") out.description = v.description.trim().slice(0, DESCRIPTION_MAX);
  const off = Array.isArray(v.off) ? LOOK_USES.map((u) => u.key).filter((k) => (v.off as unknown[]).includes(k)) : [];
  if (off.length) out.off = off;
  return Object.keys(out).length ? out : null;
}

/** a look to write, checked: an object of text fields (an empty one is left out; nothing left = null, which clears
 *  it). Pure. */
export function checkLook(v: unknown): { ok: true; look: StoredLook | null } | { ok: false; error: string } {
  if (!isObj(v)) return { ok: false, error: "Her look must be an object of text fields." };
  const unknown = Object.keys(v).filter((k) => !(LOOK_KEYS as readonly string[]).includes(k) && k !== "description" && k !== "off");
  if (unknown.length) return { ok: false, error: `Her look has no field ${unknown.map((k) => `"${k}"`).join(", ")} (its fields: ${LOOK_KEYS.join(", ")}).` };
  for (const k of LOOK_KEYS) {
    const x = v[k];
    if (x !== undefined && x !== null && typeof x !== "string") return { ok: false, error: `Her look's ${k} must be text.` };
    if (typeof x === "string" && x.trim().length > LOOK_FIELD_MAX) return { ok: false, error: `Her look's ${k} is too long (at most ${LOOK_FIELD_MAX} characters).` };
  }
  if (v.description !== undefined && v.description !== null && typeof v.description !== "string") return { ok: false, error: "Her description must be text." };
  if (typeof v.description === "string" && v.description.trim().length > DESCRIPTION_MAX) return { ok: false, error: `Her description is too long (at most ${DESCRIPTION_MAX} characters).` };
  if (v.off !== undefined && v.off !== null && !Array.isArray(v.off)) return { ok: false, error: "Her description's switches must be a list." };
  return { ok: true, look: readStoredLook(v) };
}

/** the look the prompts use: each field hers, else NO_SWAP_LOOK's (readLook's rule, which also derives the video's hair). Pure. */
export function lookOf(v: unknown): CharacterLook {
  const o = isObj(v) ? v : {};
  const description = typeof o.description === "string" ? o.description.trim() : "";
  // HD1: written by her description — the structure fixed, nothing from the old boxes
  if (description) return { ...NO_SWAP_LOOK, ...FIXED_SWAP_LOOK, describe: typeof o.describe === "string" ? o.describe.trim() : "", description, plain: true };
  const s = (k: "body" | "clothes") => (typeof o[k] === "string" && (o[k] as string).trim() ? (o[k] as string).trim() : NO_SWAP_LOOK[k]);
  // SW1: a look with any old box (hair, figure, body, clothes, age) = a run made with them, written as it was
  const legacy = LOOK_FIELDS.some((f) => f.swap && typeof o[f.key] === "string" && (o[f.key] as string).trim());
  return { ...readLook(v), body: s("body"), clothes: s("clothes"), description: "", plain: !legacy };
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
