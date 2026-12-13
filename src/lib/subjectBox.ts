// SA1 (2026-12-13): where the person is in a picture — the box of its opaque pixels (a no-background copy's alpha), as
// fractions of the picture. Pure: no DOM, no sharp. The server reads the pixels (subjectBoxServer.ts → GET
// /api/characters/subject-box); the References sheet lines her figures up with it (components/characters/sheetFit.ts).
// A picture with no alpha (an original, a JPEG) is all subject: its box is the whole picture.

/** `ar` = the picture's width / height; `box` = [left, top, right, bottom] of the person, each 0–1 of the picture */
export type SubjectBox = { ar: number; box: readonly [number, number, number, number] };

/** the whole picture (no alpha, nothing opaque, or not measured) */
export const wholeBox = (ar: number): SubjectBox => ({ ar, box: [0, 0, 1, 1] });

/** an alpha above this (of 255) is the person — the same cut the references kit trims at (scripts/references/kit.py) */
export const ALPHA_CUT = 24;

const r4 = (x: number): number => Math.round(x * 1e4) / 1e4;

/** The opaque box of raw pixels (`channels` per pixel, the alpha last when there are 2 or 4). No alpha channel, or no
 *  pixel above the cut → the whole picture. */
export function alphaBox(data: Uint8Array | Uint8ClampedArray, width: number, height: number, channels: number, cut = ALPHA_CUT): SubjectBox {
  const ar = width > 0 && height > 0 ? width / height : 1;
  if (channels !== 2 && channels !== 4) return wholeBox(ar);
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * channels;
    for (let x = 0; x < width; x++) {
      if (data[row + x * channels + channels - 1] > cut) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
  }
  if (x1 < 0) return wholeBox(ar);
  return { ar, box: [r4(x0 / width), r4(y0 / height), r4((x1 + 1) / width), r4((y1 + 1) / height)] };
}

/** a SubjectBox read back from JSON (the route's answer), else null */
export function readSubjectBox(v: unknown): SubjectBox | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const ar = o.ar;
  const b = o.box;
  if (typeof ar !== "number" || !Number.isFinite(ar) || ar <= 0 || !Array.isArray(b) || b.length !== 4) return null;
  if (!b.every((x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1)) return null;
  const [x0, y0, x1, y1] = b as number[];
  return x1 > x0 && y1 > y0 ? { ar, box: [x0, y0, x1, y1] } : null;
}
