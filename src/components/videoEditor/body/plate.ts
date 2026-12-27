/**
 * VB1 (2026-12-22) — the background behind her on a video, as finished pictures (one about every second: a "key") that are
 * carried to the frames between them. Pure, no DOM: it runs in the reading worker and in the golden.
 *
 * Behind her there is often real background: another frame of the same clip shows it, because she or the camera moved.
 * Every hole pixel of a key takes the pixel of the frame that fits best (`paintInto`), what no frame shows is closed softly
 * (`closeSoftly`) until the fill model has drawn it (read-worker.ts).
 *
 * Carrying: the camera's motion (camera.ts) says where a point of a frame lies in the key; near and far things move a
 * little differently and the light changes, so a coarse grid beside her holds what is left over (`leftOver`), steadied
 * over time (`steadyGrids`). Nothing is chosen frame by frame, so the background cannot flicker.
 */
import { at, type Grey, type Mat3 } from "./camera";

/** the grid's cells over the whole picture, and what each holds: dx, dy (pixels of the key at half size), then light r, g, b */
export const GRID = { w: 18, h: 32, n: 5 } as const;
export type Grid = Float32Array;

export type Rgba = { w: number; h: number; data: Uint8ClampedArray };

/** a value of a one-channel picture between its pixels (edges repeated) */
export function lerpAt(g: Grey, x: number, y: number): number {
  const cx = Math.min(g.w - 1.001, Math.max(0, x));
  const cy = Math.min(g.h - 1.001, Math.max(0, y));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const fx = cx - x0;
  const fy = cy - y0;
  const i = y0 * g.w + x0;
  return (g.data[i] * (1 - fx) + g.data[i + 1] * fx) * (1 - fy) + (g.data[i + g.w] * (1 - fx) + g.data[i + g.w + 1] * fx) * fy;
}

/** channel `c` of the grid at (u, v) in 0..1 */
export function gridAt(grid: Grid, u: number, v: number, c: number): number {
  const x = Math.min(GRID.w - 1.001, Math.max(0, u * (GRID.w - 1)));
  const y = Math.min(GRID.h - 1.001, Math.max(0, v * (GRID.h - 1)));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const i = (y0 * GRID.w + x0) * GRID.n + c;
  const r = GRID.w * GRID.n;
  return (grid[i] * (1 - fx) + grid[i + GRID.n] * fx) * (1 - fy) + (grid[i + r] * (1 - fx) + grid[i + r + GRID.n] * fx) * fy;
}

/** near points count most; far ones only where there is nothing near (the shares of the lab's best version) */
const REACH = [
  [24, 1],
  [64, 0.03],
  [200, 0.001],
] as const;
/** how much a reading counts by its distance, in steps of half a pixel (at 640 px on the long side) */
const COUNTS = Float32Array.from({ length: 1700 }, (_, i) => REACH.reduce((a, [s, share]) => a + share * Math.exp(-((i / 2) ** 2) / (2 * s * s)), 0));

/**
 * Scattered readings → the grid's channels from `c0` on. `pts` = [x, y] in pixels of a w × h picture, `vals` = `k` values
 * per point. A reading far from what its neighbours say is a wrong one and left out the second time.
 */
export function spread(grid: Grid, c0: number, pts: readonly number[], vals: readonly number[], k: number, w: number, h: number, wrong: number): void {
  const n = pts.length / 2;
  if (!n) return;
  const use = new Uint8Array(n).fill(1);
  const long = Math.max(w, h) / 640;
  const acc = new Float64Array(k);
  const steps = 2 / long;
  // columns apart from rows: the same for every row of the grid
  const dx2 = new Float32Array(GRID.w * n);
  for (let gx = 0; gx < GRID.w; gx++) for (let i = 0; i < n; i++) dx2[gx * n + i] = (pts[i * 2] - (gx / (GRID.w - 1)) * (w - 1)) ** 2;
  for (let pass = 0; pass < 2; pass++) {
    for (let gy = 0; gy < GRID.h; gy++) {
      for (let gx = 0; gx < GRID.w; gx++) {
        const y = (gy / (GRID.h - 1)) * (h - 1);
        let sum = 1e-9;
        acc.fill(0);
        for (let i = 0; i < n; i++) {
          if (!use[i]) continue;
          const dy = pts[i * 2 + 1] - y;
          const g = COUNTS[(Math.sqrt(dx2[gx * n + i] + dy * dy) * steps) | 0] || 0;
          sum += g;
          for (let c = 0; c < k; c++) acc[c] += g * vals[i * k + c];
        }
        const o = (gy * GRID.w + gx) * GRID.n + c0;
        for (let c = 0; c < k; c++) grid[o + c] = acc[c] / sum;
      }
    }
    if (pass) break;
    for (let i = 0; i < n; i++) {
      let off = 0;
      for (let c = 0; c < k; c++) off = Math.max(off, Math.abs(gridAt(grid, pts[i * 2] / (w - 1), pts[i * 2 + 1] / (h - 1), c0 + c) - vals[i * k + c]));
      if (off > wrong) use[i] = 0;
    }
  }
}

/** what the camera's motion alone leaves over between points `p` of a frame and where they were found, `q`, in the key */
export function leftOver(p: Float32Array, q: Float32Array, m: Mat3, skip: Uint8Array | null, w: number, h: number): { pts: number[]; off: number[] } {
  const pts: number[] = [];
  const off: number[] = [];
  for (let i = 0; i < p.length; i += 2) {
    if (!Number.isFinite(q[i])) continue;
    const qx = Math.round(q[i]);
    const qy = Math.round(q[i + 1]);
    if (qx < 0 || qy < 0 || qx >= w || qy >= h || (skip && skip[qy * w + qx])) continue;
    const [x, y] = at(m, p[i], p[i + 1]);
    const dx = q[i] - x;
    const dy = q[i + 1] - y;
    if (Math.abs(dx) > 16 || Math.abs(dy) > 16) continue;
    pts.push(p[i], p[i + 1]);
    off.push(dx, dy);
  }
  return { pts, off };
}

/** the grids of one key over its frames, in order, steadied (Gaussian, `s` frames) */
export function steadyGrids(grids: readonly Grid[], s = 1.6): Grid[] {
  const R = Math.ceil(3 * s);
  return grids.map((g, i) => {
    const out = new Float32Array(g.length);
    let sum = 0;
    for (let k = Math.max(0, i - R); k <= Math.min(grids.length - 1, i + R); k++) {
      const a = Math.exp(-0.5 * ((k - i) / s) ** 2);
      sum += a;
      const q = grids[k];
      for (let j = 0; j < out.length; j++) out[j] += a * q[j];
    }
    for (let j = 0; j < out.length; j++) out[j] /= sum;
    return out;
  });
}

/** a key being painted: `rgba` = its frame, `hole` = her and a ring round her (at half size), `cost` per pixel of `box` */
export type Key = {
  frame: number;
  rgba: Rgba;
  grey: Grey;
  hole: Uint8Array;
  /** the hole's box in pixels of `rgba` */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  cost: Float32Array;
};

export function keyOf(frame: number, rgba: Rgba, grey: Grey, hole: Uint8Array): Key {
  let x0 = grey.w;
  let y0 = grey.h;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < grey.h; y++) {
    for (let x = 0; x < grey.w; x++) {
      if (!hole[y * grey.w + x]) continue;
      if (x < x0) x0 = x;
      if (x >= x1) x1 = x + 1;
      if (y < y0) y0 = y;
      if (y >= y1) y1 = y + 1;
    }
  }
  if (x1 <= x0) x0 = y0 = x1 = y1 = 0;
  const kx = rgba.w / grey.w;
  const ky = rgba.h / grey.h;
  const b = { x0: Math.floor(x0 * kx), y0: Math.floor(y0 * ky), x1: Math.min(rgba.w, Math.ceil(x1 * kx)), y1: Math.min(rgba.h, Math.ceil(y1 * ky)) };
  return { frame, rgba, grey, hole, ...b, cost: new Float32Array(Math.max(0, (b.x1 - b.x0) * (b.y1 - b.y0))).fill(Infinity) };
}

/**
 * The real background another frame shows behind her, into the key: only hole pixels, only where she is not in the other
 * frame either, and only where no better frame has painted. `back` = key → frame (at half size), `grid` = its left over
 * (dx, dy in the frame, at half size). Returns the share of the ring's readings that fit, for the tests.
 */
export function paintInto(key: Key, src: Rgba, srcGrey: Grey, her: Uint8Array, back: Mat3, grid: Grid, distance: number): boolean {
  const { grey, hole, rgba } = key;
  const kx = rgba.w / grey.w;
  const ky = rgba.h / grey.h;
  // the ring round the hole: does the other frame look the same there, and how much lighter or darker is it
  let n = 0;
  let mean = 0;
  const ring: number[] = [];
  const light = [0, 0, 0];
  const hx0 = Math.max(0, Math.floor(key.x0 / kx) - 12);
  const hx1 = Math.min(grey.w, Math.ceil(key.x1 / kx) + 12);
  const hy0 = Math.max(0, Math.floor(key.y0 / ky) - 12);
  const hy1 = Math.min(grey.h, Math.ceil(key.y1 / ky) + 12);
  const near = (x: number, y: number): boolean => {
    for (const [a, b] of [[-10, 0], [10, 0], [0, -10], [0, 10]] as const) {
      const qx = x + a;
      const qy = y + b;
      if (qx >= 0 && qy >= 0 && qx < grey.w && qy < grey.h && hole[qy * grey.w + qx]) return true;
    }
    return false;
  };
  for (let y = hy0; y < hy1; y += 3) {
    for (let x = hx0; x < hx1; x += 3) {
      if (hole[y * grey.w + x] || !near(x, y)) continue;
      const [bx, by] = at(back, x, y);
      const sx = bx + gridAt(grid, x / (grey.w - 1), y / (grey.h - 1), 0);
      const sy = by + gridAt(grid, x / (grey.w - 1), y / (grey.h - 1), 1);
      if (!(sx >= 0 && sy >= 0 && sx <= grey.w - 1 && sy <= grey.h - 1)) continue;
      if (her[Math.round(sy) * grey.w + Math.round(sx)]) continue;
      const d = grey.data[y * grey.w + x] - lerpAt(srcGrey, sx, sy);
      ring.push(d);
      mean += d;
      const a = (Math.round(y * ky) * rgba.w + Math.round(x * kx)) * 4;
      const b = (Math.min(src.h - 1, Math.round(sy * ky)) * src.w + Math.min(src.w - 1, Math.round(sx * kx))) * 4;
      for (let c = 0; c < 3; c++) light[c] += rgba.data[a + c] - src.data[b + c];
      n++;
    }
  }
  if (n < 24) return false;
  mean /= n;
  const err = ring.reduce((s, d) => s + Math.abs(d - mean), 0) / n;
  const cost = err + Math.abs(mean) * 0.25 + distance * 0.25;
  const add = light.map((v) => v / n);
  const W = key.x1 - key.x0;
  const D = src.data;
  for (let y = key.y0; y < key.y1; y++) {
    const hy = Math.min(grey.h - 1, Math.floor(y / ky));
    for (let x = key.x0; x < key.x1; x++) {
      const c = (y - key.y0) * W + x - key.x0;
      if (key.cost[c] <= cost) continue;
      const hx = Math.min(grey.w - 1, Math.floor(x / kx));
      if (!hole[hy * grey.w + hx]) continue;
      const gx = (x + 0.5) / kx - 0.5;
      const gy = (y + 0.5) / ky - 0.5;
      const z = back[6] * gx + back[7] * gy + back[8];
      const u = gx / (grey.w - 1);
      const v = gy / (grey.h - 1);
      const sx = (back[0] * gx + back[1] * gy + back[2]) / z + gridAt(grid, u, v, 0);
      const sy = (back[3] * gx + back[4] * gy + back[5]) / z + gridAt(grid, u, v, 1);
      if (!(sx >= 0 && sy >= 0 && sx <= grey.w - 1 && sy <= grey.h - 1)) continue;
      if (her[Math.round(sy) * grey.w + Math.round(sx)]) continue;
      const px = Math.min(src.w - 1.001, Math.max(0, (sx + 0.5) * kx - 0.5));
      const py = Math.min(src.h - 1.001, Math.max(0, (sy + 0.5) * ky - 0.5));
      const ix = Math.floor(px);
      const iy = Math.floor(py);
      const fx = px - ix;
      const fy = py - iy;
      const s = (iy * src.w + ix) * 4;
      const r = src.w * 4;
      const o = (y * rgba.w + x) * 4;
      for (let k = 0; k < 3; k++) {
        rgba.data[o + k] = (D[s + k] * (1 - fx) + D[s + 4 + k] * fx) * (1 - fy) + (D[s + r + k] * (1 - fx) + D[s + r + 4 + k] * fx) * fy + add[k];
      }
      key.cost[c] = cost;
    }
  }
  return true;
}

/** the key's hole pixels no frame could show, 1 per pixel of its box */
export function unseen(key: Key): Uint8Array {
  const { grey, hole, rgba } = key;
  const kx = rgba.w / grey.w;
  const ky = rgba.h / grey.h;
  const W = key.x1 - key.x0;
  const out = new Uint8Array(key.cost.length);
  for (let y = key.y0; y < key.y1; y++) {
    const hy = Math.min(grey.h - 1, Math.floor(y / ky));
    for (let x = key.x0; x < key.x1; x++) {
      const c = (y - key.y0) * W + x - key.x0;
      if (key.cost[c] === Infinity && hole[hy * grey.w + Math.min(grey.w - 1, Math.floor(x / kx))]) out[c] = 1;
    }
  }
  return out;
}

/**
 * Closes the pixels of `rest` (1 per pixel of the box) from what is round them: averages of ever larger squares, taken back
 * down (push-pull). Soft, but without an edge, and done in a few milliseconds.
 */
export function closeSoftly(rgba: Rgba, rest: Uint8Array, box: { x0: number; y0: number; x1: number; y1: number }): void {
  // a margin of real pixels round the box to start from
  const m = 24;
  const X = Math.max(0, box.x0 - m);
  const Y = Math.max(0, box.y0 - m);
  const w0 = Math.min(rgba.w, box.x1 + m) - X;
  const h0 = Math.min(rgba.h, box.y1 + m) - Y;
  if (w0 <= 0 || h0 <= 0) return;
  const W = box.x1 - box.x0;
  type Level = { w: number; h: number; d: Float32Array };
  const base: Level = { w: w0, h: h0, d: new Float32Array(w0 * h0 * 4) };
  const inRest = (x: number, y: number) => x >= box.x0 && x < box.x1 && y >= box.y0 && y < box.y1 && rest[(y - box.y0) * W + x - box.x0] === 1;
  for (let y = 0; y < h0; y++) {
    for (let x = 0; x < w0; x++) {
      if (inRest(x + X, y + Y)) continue;
      const o = (y * w0 + x) * 4;
      const s = ((y + Y) * rgba.w + x + X) * 4;
      base.d[o] = rgba.data[s];
      base.d[o + 1] = rgba.data[s + 1];
      base.d[o + 2] = rgba.data[s + 2];
      base.d[o + 3] = 1;
    }
  }
  const levels = [base];
  while (Math.max(levels[levels.length - 1].w, levels[levels.length - 1].h) > 2) {
    const a = levels[levels.length - 1];
    const w = (a.w + 1) >> 1;
    const h = (a.h + 1) >> 1;
    const d = new Float32Array(w * h * 4);
    for (let y = 0; y < a.h; y++) {
      for (let x = 0; x < a.w; x++) {
        const s = (y * a.w + x) * 4;
        const o = ((y >> 1) * w + (x >> 1)) * 4;
        for (let k = 0; k < 4; k++) d[o + k] += a.d[s + k];
      }
    }
    for (let i = 0; i < d.length; i += 4) {
      const n = d[i + 3];
      if (n > 1) for (let k = 0; k < 4; k++) d[i + k] /= n;
    }
    levels.push({ w, h, d });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const a = levels[l];
    const b = levels[l + 1];
    for (let y = 0; y < a.h; y++) {
      const v = Math.max(0, Math.min(b.h - 1, (y + 0.5) / 2 - 0.5));
      const y0 = Math.floor(v);
      const y1 = Math.min(b.h - 1, y0 + 1);
      const fy = v - y0;
      for (let x = 0; x < a.w; x++) {
        const o = (y * a.w + x) * 4;
        const have = a.d[o + 3];
        if (have >= 1) continue;
        const u = Math.max(0, Math.min(b.w - 1, (x + 0.5) / 2 - 0.5));
        const x0 = Math.floor(u);
        const x1 = Math.min(b.w - 1, x0 + 1);
        const fx = u - x0;
        for (let k = 0; k < 3; k++) {
          const c = (b.d[(y0 * b.w + x0) * 4 + k] * (1 - fx) + b.d[(y0 * b.w + x1) * 4 + k] * fx) * (1 - fy) + (b.d[(y1 * b.w + x0) * 4 + k] * (1 - fx) + b.d[(y1 * b.w + x1) * 4 + k] * fx) * fy;
          a.d[o + k] = have * a.d[o + k] + (1 - have) * c;
        }
        a.d[o + 3] = 1;
      }
    }
  }
  for (let y = box.y0; y < box.y1; y++) {
    for (let x = box.x0; x < box.x1; x++) {
      if (!rest[(y - box.y0) * W + x - box.x0]) continue;
      const s = ((y - Y) * w0 + x - X) * 4;
      const o = (y * rgba.w + x) * 4;
      for (let k = 0; k < 3; k++) rgba.data[o + k] = base.d[s + k];
    }
  }
}
