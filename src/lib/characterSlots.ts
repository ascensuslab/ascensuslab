/** The 18 reference slots (docs/CHARACTER_REFERENCES.md). The number means the same picture for every character.
 *  Client-safe constants only: the page, the Studio's pickers, the server writers and the MCP all read them.
 *
 *  In the data a slot is `character_assets.slot` (1–18; null = an extra). The KIND of a slotted picture follows the slot
 *  (there are only four kinds): 01 is the face ★, 08 is the body ★, every other slot is an `extra` whose label is the
 *  slot's fixed name — so every job that takes "her main face / body" takes 01 / 08, and the other sixteen ride
 *  wherever an extra rides. One picture per slot; a second take is an extra. */

export type SlotFamily = "face" | "body" | "expression";
/** which empty-slot mannequin a slot shows (public/figures/mannequin/NN.webp — MQ1 2026-12-13, was the flat NN-shape /
 *  NN-tone drawings); 16 renders cover the 18 (03 = 02 mirrored, 09 = 10 mirrored) — MQ2: 14 has its own (the smile) */
export type SlotSize = "head" | "bust" | "half" | "full";
/** the small stroke mark after an expression slot's number (all five share the face-front drawing) */
export type SlotMark = "smile" | "left" | "right" | "down" | "upaway";

export type SlotDef = {
  n: number;
  /** two digits, as drawn under the tile */
  nn: string;
  /** hover title / aria-label / an extra's label when the picture leaves the slot — never drawn on the sheet */
  name: string;
  family: SlotFamily;
  size: SlotSize;
  figure: number;
  mirror: boolean;
  mark?: SlotMark;
};

const def = (n: number, name: string, family: SlotFamily, size: SlotSize, figure: number, mirror = false, mark?: SlotMark): SlotDef =>
  ({ n, nn: String(n).padStart(2, "0"), name, family, size, figure, mirror, ...(mark ? { mark } : {}) });

export const SLOT_COUNT = 18;

export const SLOTS: readonly SlotDef[] = [
  def(1, "Face front", "face", "head", 1),
  def(2, "Left profile", "face", "head", 2),
  def(3, "Right profile", "face", "head", 2, true),
  def(4, "Face from above", "face", "head", 4),
  def(5, "Face from below", "face", "head", 5),
  def(6, "Bust-up", "body", "bust", 6),
  def(7, "Half body", "body", "half", 7),
  def(8, "Body front", "body", "full", 8),
  def(9, "Body left side", "body", "full", 10, true),
  def(10, "Body right side", "body", "full", 10),
  def(11, "Body back", "body", "full", 11),
  def(12, "Relaxed, hand on hip", "body", "full", 12),
  def(13, "Relaxed, looking aside", "body", "full", 13),
  // MQ1: 15–18 have their own mannequin (the head and eyes turned left / right, down, up and away); MQ2: 14 too (the smile)
  def(14, "Soft smile", "expression", "head", 14, false, "smile"),
  def(15, "Eyes to the left", "expression", "head", 15, false, "left"),
  def(16, "Eyes to the right", "expression", "head", 16, false, "right"),
  def(17, "Eyes down", "expression", "head", 17, false, "down"),
  def(18, "Looking up and away", "expression", "head", 18, false, "upaway"),
];

/** the sheet at 1440: the heads row = her head turning, then the expressions; the floor row */
export const SLOT_ROWS_DESKTOP = {
  heads: [3, 4, 1, 5, 2],
  expressions: [16, 17, 14, 18, 15],
  floor: [6, 7, 10, 8, 9, 11, 12, 13],
} as const;
/** the sheet at 390: 5 · 5 · 4 · 4 */
export const SLOT_ROWS_PHONE: readonly (readonly number[])[] = [[3, 4, 1, 5, 2], [16, 17, 14, 18, 15], [10, 8, 9, 11], [6, 7, 12, 13]];
/** the order her slotted pictures are listed in outside her page (the Studio's pickers): faces, bodies, expressions */
export const SLOT_PAGE_ORDER: readonly number[] = [3, 4, 1, 5, 2, 6, 7, 10, 8, 9, 11, 12, 13, 16, 17, 14, 18, 15];
/** the five slots her turn is made from */
export const TURN_SLOTS: readonly number[] = [1, 8, 9, 10, 11];
/** the slot that is her face ★ (and her avatar) · the slot that is her body ★ */
export const FACE_SLOT = 1;
export const BODY_SLOT = 8;
/** the slot that is her bust-up (Motion control's default bust, OF9) */
export const BUST_UP_SLOT = 6;
/** the slot that is her knee-up (07 "Half body": head to mid-thigh, the framing of her old grey swap body) — every
 *  engine's default body picture since KU1 (the owner, 2026-12-15: "I want the default to be the knee-up instead of the
 *  full body for the third image") */
export const KNEE_UP_SLOT = 7;

export function isSlot(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= SLOT_COUNT;
}
export function slotDef(n: number): SlotDef | null {
  return isSlot(n) ? SLOTS[n - 1] : null;
}
/** "04 · Face from above" — an empty or filled slot's title */
export function slotTitle(n: number): string {
  const s = slotDef(n);
  return s ? `${s.nn} · ${s.name}` : "";
}
/** the kind a slotted picture is stored as (see the header) */
export function slotRole(n: number): "face" | "body" | "extra" {
  return n === FACE_SLOT ? "face" : n === BODY_SLOT ? "body" : "extra";
}
/** a slotted picture is the ★ of its kind only in 01 and 08 */
export function slotIsDefault(n: number): boolean {
  return n === FACE_SLOT || n === BODY_SLOT;
}

/** the name rule: a leading number from 1 to 18 names the slot — "01.png", "1.jpg", "07-half.webp". No number, a number
 *  above 18, or digits glued to more digits or letters ("100.png", "1a.png") → null (Extras). */
export function slotOfFileName(fileName: string): number | null {
  const base = (fileName.split(/[\\/]/).pop() ?? "").trim();
  const m = /^0*(\d{1,2})(?![0-9A-Za-z])/.exec(base);
  if (!m) return null;
  const n = Number(m[1]);
  return isSlot(n) ? n : null;
}

/** the label a picture gets when it lands in Extras under a slot's name: "Face front", else "Face front 2", "… 3" */
export function nextSlotLabel(name: string, taken: readonly string[]): string {
  const have = new Set(taken.map((t) => t.trim().toLowerCase()));
  if (!have.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) if (!have.has(`${name} ${i}`.toLowerCase())) return `${name} ${i}`;
}

/** the three templates made from her slots, in the order drawn. Each is one picture on white, put together from her
 *  no-background pictures by scripts/references/kit.py: her three bodies front · side · back cut just above the knee;
 *  her face from the front; a 2 × 2 of soft smile · three-quarter view / left profile · right profile (the three-quarter
 *  view is an extra, not a slot, so `faces` lists 14, 02, 03 only). `slots` = what "missing" and the numbers under the
 *  name read; `ar` = the picture's width / height when its stored file's name does not say it
 *  (slotsModel.templateRatioOf). Older template keys may still sit in `characters.templates`; every key not listed here
 *  is ignored. */
export const SLOT_TEMPLATES: readonly { key: string; name: string; slots: readonly number[]; ar: number }[] = [
  { key: "bodies", name: "Bodies", slots: [8, 9, 11], ar: 1.2 },
  { key: "face-front", name: "Face", slots: [1], ar: 0.77 },
  { key: "faces", name: "Faces", slots: [14, 2, 3], ar: 0.8 },
];
