/**
 * Which squares of a picture the background fill reads (BP5, 2026-12-22). LaMa takes 512 × 512, so the hole she leaves is
 * covered by squares cut from the picture at the finest scale that needs at most `most` of them, from the top (her head)
 * down. Neighbours overlap: a later square sees the earlier one's fill as background, so the fills join without a seam.
 *
 * Pure (no DOM): the golden runs it as it is.
 */
export type Tile = { x: number; y: number; side: number };
export type Box = { x0: number; y0: number; x1: number; y1: number };

/** how much two neighbours share, as a part of the square */
export const OVERLAP = 0.25;

/** the smallest box round every marked pixel, null when nothing is marked */
export function boxOf(mark: Uint8Array, w: number, h: number): Box | null {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mark[y * w + x]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

/** the starts of the squares along one side of the picture that cover from..to */
function starts(from: number, to: number, side: number, full: number): number[] {
  const need = to - from;
  const n = need <= side ? 1 : Math.ceil((need - side) / (side * (1 - OVERLAP))) + 1;
  const clamp = (v: number) => Math.max(0, Math.min(full - side, Math.round(v)));
  if (n === 1) return [clamp((from + to - side) / 2)];
  return Array.from({ length: n }, (_, i) => clamp(from + ((need - side) * i) / (n - 1)));
}

export function fillTiles(hole: Box, w: number, h: number, most = 3): Tile[] {
  const short = Math.min(w, h);
  // room round her: a square needs real background on both sides to continue it
  const pad = short * 0.12;
  const x0 = Math.max(0, hole.x0 - pad);
  const y0 = Math.max(0, hole.y0 - pad);
  const x1 = Math.min(w, hole.x1 + pad);
  const y1 = Math.min(h, hole.y1 + pad);
  let tiles: Tile[] = [];
  for (let k = 0.55; ; k += 0.05) {
    const side = Math.round(Math.min(short, Math.max(short * k, Math.min(x1 - x0, y1 - y0))));
    tiles = starts(y0, y1, side, h).flatMap((y) => starts(x0, x1, side, w).map((x) => ({ x, y, side })));
    if (tiles.length <= most || side >= short) return tiles;
  }
}

/** What a square gives to the plate: an edge that cuts the hole is left to the neighbour, which overlaps it. */
export function pasteBox(t: Tile, tiles: readonly Tile[], w: number, h: number): Box {
  const rim = (t.side * OVERLAP) / 3;
  return {
    x0: t.x > 0 && tiles.some((q) => q.x < t.x) ? t.x + rim : t.x,
    y0: t.y,
    x1: t.x + t.side < w && tiles.some((q) => q.x > t.x) ? t.x + t.side - rim : t.x + t.side,
    y1: t.y + t.side < h && tiles.some((q) => q.y > t.y) ? t.y + t.side - rim : t.y + t.side,
  };
}

/** The part of the hole that shows now (1 = shows, w × h): where she was, moved away, and nothing of her came instead.
 *  `field` = the warp (warpEngine.ts): a pixel shows what is at its own place plus the field's shift there (0..1). */
export function uncovered(hole: Uint8Array, w: number, h: number, field: { w: number; h: number; data: Float32Array }, alpha: Float32Array, maskW: number, maskH: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    const fy = Math.min(field.h - 1, Math.floor(v * field.h));
    for (let x = 0; x < w; x++) {
      if (!hole[y * w + x]) continue;
      const u = (x + 0.5) / w;
      const f = (fy * field.w + Math.min(field.w - 1, Math.floor(u * field.w))) * 2;
      const du = field.data[f];
      const dv = field.data[f + 1];
      if (Math.abs(du) * w < 0.5 && Math.abs(dv) * h < 0.5) continue;
      const mx = Math.max(0, Math.min(maskW - 1, Math.floor((u + du) * maskW)));
      const my = Math.max(0, Math.min(maskH - 1, Math.floor((v + dv) * maskH)));
      if (alpha[my * maskW + mx] < 0.95) out[y * w + x] = 1;
    }
  }
  return out;
}

/** The squares (their places in `boxes`) still to fill so that everything that shows is filled, from her head down. */
export function squaresFor(shows: Uint8Array, w: number, h: number, boxes: readonly Box[], done: ReadonlySet<number>): number[] {
  const left = shows.slice();
  const take = (b: Box): number => {
    let n = 0;
    for (let y = Math.max(0, Math.floor(b.y0)); y < Math.min(h, Math.ceil(b.y1)); y++) {
      for (let x = Math.max(0, Math.floor(b.x0)); x < Math.min(w, Math.ceil(b.x1)); x++) {
        n += left[y * w + x];
        left[y * w + x] = 0;
      }
    }
    return n;
  };
  for (const i of done) take(boxes[i]);
  // a few stray pixels are not worth a run
  return boxes.map((_, i) => i).filter((i) => !done.has(i) && take(boxes[i]) > 12);
}
