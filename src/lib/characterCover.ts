// A character's CARD COVER (2026-12-13): the picture the /characters grid shows on her card — display only. It is made by
// scripts/character-covers.mts from her slot 01 (the neutral front face): her cut-out on ONE plain background, scaled and
// placed so every card has the same face size and the same eye line in the 3:4 frame. Stored as
// characters.settings.card_cover (a URL on our storage); her avatar, her slots and every other picture are untouched, and
// a card without a cover shows characterAvatar(c) as before. Pure: the grid and the script share it.

/** the one background every cover sits on — a neutral light grey that reads on the light glass and on the dark theme */
export const CARD_COVER_BG = "#e4e4e6";
/** the cover's size (3:4, the card's ratio; 1200 = thumb.ts's crisp width, so the grid's 2× variant is never enlarged) */
export const COVER_W = 1200;
export const COVER_H = 1600;
/** her face box's width as a share of the cover's width (Vision's face box) */
export const COVER_FACE = 0.76;
/** the eye line's height as a share of the cover's height, from the top (the middle of the two pupils) */
export const COVER_EYE = 0.375;

/** characters.settings.card_cover when it is a non-empty string, else null (the grid then shows today's picture) */
export function cardCoverOf(settings: unknown): string | null {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return null;
  const v = (settings as Record<string, unknown>).card_cover;
  return typeof v === "string" && v.trim() ? v : null;
}

/** what the script measured on her cut-out picture (pixels from the top-left) */
export type CoverSource = {
  w: number;
  h: number;
  /** the two pupils */
  eyes: { lx: number; ly: number; rx: number; ry: number };
  /** the face box's width */
  faceW: number;
  /** the edges where the picture's own frame cuts her (her hair or shoulders end in a straight line there), as the
   *  coordinate of that edge in the source: each must fall outside the cover, or the straight cut would show on the
   *  background. Absent = she does not touch that side (the background shows around her there). */
  cut: { top?: number; right?: number; bottom?: number; left?: number };
};

/** where the source goes in the cover: scaled by `scale`, its top-left at (`x`, `y`) (may be negative). `zoom` > 1 when the
 *  standard face size would have shown one of her cut edges, so she was enlarged just enough to hide it (her face is then
 *  larger than the others' — the script says so). */
export type CoverPlacement = { scale: number; x: number; y: number; zoom: number };

/** The standard placement: the face box COVER_FACE of the width, the pupils' middle at the centre line and COVER_EYE of
 *  the height; enlarged only as much as a cut edge needs. */
export function coverPlacement(src: CoverSource, W: number = COVER_W, H: number = COVER_H): CoverPlacement {
  const ex = (src.eyes.lx + src.eyes.rx) / 2;
  const ey = (src.eyes.ly + src.eyes.ry) / 2;
  const E = COVER_EYE * H;
  const s0 = (COVER_FACE * W) / src.faceW;
  // each cut edge must land on or past the cover's edge: the scale that puts it exactly there
  const need: number[] = [];
  const { top, right, bottom, left } = src.cut;
  if (left !== undefined) need.push(ex - left > 0 ? W / 2 / (ex - left) : Infinity);
  if (right !== undefined) need.push(right - ex > 0 ? W / 2 / (right - ex) : Infinity);
  if (top !== undefined) need.push(ey - top > 0 ? E / (ey - top) : Infinity);
  if (bottom !== undefined) need.push(bottom - ey > 0 ? (H - E) / (bottom - ey) : Infinity);
  const scale = Math.max(s0, ...need);
  if (!Number.isFinite(scale) || scale <= 0) throw new Error("the face sits on a cut edge: no placement hides it");
  return { scale, x: W / 2 - ex * scale, y: E - ey * scale, zoom: scale / s0 };
}
