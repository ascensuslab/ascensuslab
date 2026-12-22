/**
 * The editor's mesh boxes (Mesh → Grid), and since MF1 (2026-12-22) their points on her.
 *
 * Bartolic, 12-22: "now that we have these accurate detections cant we make the mesh be better … put the point more accurately".
 * A box used to be an even grid laid over a zone, its points wherever the grid fell. A fitted box bends its columns to her
 * outline on her part map (partMap.ts): the left points stand on her left edge, the right ones on her right edge, the middle
 * ones half way, row by row; the rows stand where the part has something to pull (the waist's narrowest line, the hips' widest,
 * the breasts' middles). A box drawn by hand finds the edges that run through it the same way.
 *
 * And a point now takes the picture with it: the spline's weights are solved so that what lay under a point lies under it after
 * the drag (it used to come along by less than half), while the other points hold their place.
 *
 * Pure: numbers in, numbers out (scripts/edit-tool-golden.mts).
 */

import type { BodyAnalysis, MeshCage } from "./types";
import { PART, type PartMap } from "./partMap";
import { trimToCutout } from "./partZones";
import { breastOvals, VIEW_PARTS, viewIds } from "./partView";

export type CagePart = "head" | "breasts" | "waist" | "buttHips" | "thighs";

const newId = () => `cage-${Math.random().toString(36).slice(2, 8)}`;
const still = (cols: number, rows: number) => Array.from({ length: (cols + 1) * (rows + 1) }, () => [0, 0] as [number, number]);

/** an even box, 0..1 of the picture */
export function makeCage(label: string, x0: number, y0: number, x1: number, y1: number, cols = 4, rows = 4): MeshCage {
  const cx0 = Math.max(0.02, Math.min(0.88, Math.min(x0, x1)));
  const cy0 = Math.max(0.02, Math.min(0.88, Math.min(y0, y1)));
  const cx1 = Math.max(cx0 + 0.1, Math.min(0.98, Math.max(x0, x1)));
  const cy1 = Math.max(cy0 + 0.1, Math.min(0.98, Math.max(y0, y1)));
  return { id: newId(), label, x0: cx0, y0: cy0, x1: cx1, y1: cy1, cols, rows, offsets: still(cols, rows) };
}

/** where a point stands before it is dragged */
export function cageRest(cage: MeshCage, c: number, r: number): [number, number] {
  return [cage.xs?.[r]?.[c] ?? cage.x0 + (c / cage.cols) * (cage.x1 - cage.x0), cage.ys?.[r] ?? cage.y0 + (r / cage.rows) * (cage.y1 - cage.y0)];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** a curve through rising knots `xs` → 0, 1, 2 …, smooth and never turning back (Fritsch-Carlson) */
function rising(xs: readonly number[], x: number): number {
  const n = xs.length - 1;
  if (x <= xs[0]) return 0;
  if (x >= xs[n]) return n;
  let k = 0;
  while (k < n - 1 && x >= xs[k + 1]) k++;
  const step = (i: number) => 1 / Math.max(1e-6, xs[i + 1] - xs[i]);
  const slope = (i: number) => (i <= 0 ? step(0) : i >= n ? step(n - 1) : (2 * step(i - 1) * step(i)) / (step(i - 1) + step(i)));
  const h = xs[k + 1] - xs[k];
  const t = (x - xs[k]) / Math.max(1e-6, h);
  const m0 = slope(k) * h;
  const m1 = slope(k + 1) * h;
  return k + ((t ** 3 - 2 * t * t + t) * m0 + (3 * t * t - 2 * t ** 3) + (t ** 3 - t * t) * m1);
}

const basis = (d: number): number => {
  const a = Math.abs(d);
  if (a >= 2) return 0;
  if (a < 1) return (4 - 6 * a * a + 3 * a * a * a) / 6;
  const t = 2 - a;
  return (t * t * t) / 6;
};

/** the spline's own weights for values it must pass through, along one line of n + 1 points whose ends stay 0 */
function solveLine(values: number[]): number[] {
  const n = values.length;
  if (n < 3) return values;
  // (c[i−1] + 4 c[i] + c[i+1]) / 6 = v[i] inside; the ends are 0
  const cp = new Array<number>(n).fill(0);
  const dp = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const m = 4 - cp[i - 1];
    cp[i] = 1 / m;
    dp[i] = (6 * values[i] - dp[i - 1]) / m;
  }
  const out = new Array<number>(n).fill(0);
  for (let i = n - 2; i > 0; i--) out[i] = dp[i] - cp[i] * out[i + 1];
  return out;
}

/** How far a box carries the picture at (u, v), forwards. */
export function cageMover(cage: MeshCage): (u: number, v: number) => [number, number] {
  const { cols, rows } = cage;
  const stride = cols + 1;
  const wx = new Float64Array(stride * (rows + 1));
  const wy = new Float64Array(stride * (rows + 1));
  for (const [axis, w] of [[0, wx], [1, wy]] as const) {
    const grid = Array.from({ length: rows + 1 }, (_, r) => solveLine(Array.from({ length: stride }, (_, c) => (c === 0 || c === cols ? 0 : (cage.offsets[r * stride + c]?.[axis] ?? 0)))));
    for (let c = 0; c < stride; c++) solveLine(grid.map((row, r) => (r === 0 || r === rows ? 0 : row[c]))).forEach((v, r) => (w[r * stride + c] = v));
  }
  const ys = Array.from({ length: rows + 1 }, (_, r) => cageRest(cage, 0, r)[1]);
  const xs = Array.from({ length: rows + 1 }, (_, r) => Array.from({ length: stride }, (_, c) => cageRest(cage, c, r)[0]));
  const line = new Array<number>(stride);
  return (u, v) => {
    if (u <= cage.x0 || u >= cage.x1 || v <= cage.y0 || v >= cage.y1) return [0, 0];
    const ny = rising(ys, v);
    let nx: number;
    if (cage.xs) {
      // the columns between two rows of points: a curve through the rows, each column right of the one before
      const r = Math.min(rows - 1, Math.floor(ny));
      const t = ny - r;
      for (let c = 0; c < stride; c++) {
        const p0 = xs[Math.max(0, r - 1)][c];
        const p1 = xs[r][c];
        const p2 = xs[r + 1][c];
        const p3 = xs[Math.min(rows, r + 2)][c];
        line[c] = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
        if (c) line[c] = Math.max(line[c], line[c - 1] + 0.002);
      }
      nx = rising(line, u);
    } else nx = ((u - cage.x0) / (cage.x1 - cage.x0)) * cols;
    let dx = 0;
    let dy = 0;
    for (let r = Math.max(0, Math.floor(ny) - 1); r <= Math.min(rows, Math.ceil(ny) + 1); r++) {
      const by = basis(ny - r);
      for (let c = Math.max(0, Math.floor(nx) - 1); c <= Math.min(cols, Math.ceil(nx) + 1); c++) {
        const w = by * basis(nx - c);
        dx += wx[r * stride + c] * w;
        dy += wy[r * stride + c] * w;
      }
    }
    // nothing moves at the box's border
    const edge = smooth(0, 0.7, Math.min(nx, cols - nx, ny, rows - ny));
    return [dx * edge, dy * edge];
  };
}

/** her edges on one row of the map (0..1): the first and the last pixel of the part, between `lo` and `hi` */
function edgesOn(m: PartMap, on: (id: number) => boolean, v: number, lo: number, hi: number): [number, number] | null {
  const y = Math.floor(v * m.h);
  if (y < 0 || y >= m.h) return null;
  let l = -1;
  let r = -1;
  for (let x = Math.max(0, Math.floor(lo * m.w)); x < Math.min(m.w, hi * m.w); x++) {
    if (!on(m.data[y * m.w + x])) continue;
    if (l < 0) l = x;
    r = x + 1;
  }
  return r - l < 4 ? null : [l / m.w, r / m.w];
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** the same, steadied over the rows round it */
function edgesAt(m: PartMap, on: (id: number) => boolean, v: number, lo = 0, hi = 1): [number, number] | null {
  const runs = [-3, -2, -1, 0, 1, 2, 3].map((d) => edgesOn(m, on, v + d / m.h, lo, hi)).filter((r) => r !== null);
  return runs.length < 3 ? null : [median(runs.map((r) => r[0])), median(runs.map((r) => r[1]))];
}

/** the box round rows of points: `inner` = the points of each inner row, left to right */
function fitted(label: string, top: number, inner: { y: number; xs: number[] }[], bottom: number, room: number): MeshCage {
  const x0 = Math.min(...inner.map((r) => r.xs[0])) - room;
  const x1 = Math.max(...inner.map((r) => r.xs[r.xs.length - 1])) + room;
  const all = inner.map((r) => [x0, ...r.xs, x1]);
  const xs = [all[0], ...all, all[all.length - 1]];
  const cols = xs[0].length - 1;
  const rows = xs.length - 1;
  return { id: newId(), label, x0, y0: top, x1, y1: bottom, cols, rows, xs, ys: [top, ...inner.map((r) => r.y), bottom], offsets: still(cols, rows) };
}

const TRUNK = (id: number) => id === PART.torso || id === PART.upperLeg;

/** the row between `a` and `b` where her trunk is narrowest (or widest); the middle when the end rows win, as on a dress */
function turningRow(m: PartMap, a: number, b: number, widest: boolean): number {
  let best = (a + b) / 2;
  let bestW = widest ? -1 : 9;
  const n = 24;
  let at = -1;
  for (let i = 0; i <= n; i++) {
    const v = a + ((b - a) * i) / n;
    const e = edgesAt(m, TRUNK, v);
    if (!e) continue;
    const w = e[1] - e[0];
    if (widest ? w > bestW : w < bestW) {
      bestW = w;
      best = v;
      at = i;
    }
  }
  return at <= 1 || at >= n - 1 ? (a + b) / 2 : best;
}

/** A box with its points on this part of her, or null when the map does not show it. */
export function fitCage(part: CagePart, a: BodyAnalysis, map: PartMap): MeshCage | null {
  const m = trimToCutout(map, a.alpha, a.maskW, a.maskH);
  const sides = (y: number, e: [number, number]) => ({ y, xs: [e[0], (e[0] + e[1]) / 2, e[1]] });
  if (part === "waist" && a.waist) {
    const { cy, ry } = a.waist;
    const mid = turningRow(m, cy - ry * 0.7, cy + ry * 0.7, false);
    const rows = [mid - ry * 0.75, mid, mid + ry * 0.75].map((y) => ({ y, e: edgesAt(m, TRUNK, y) }));
    if (rows.some((r) => !r.e)) return null;
    const w = rows[1].e![1] - rows[1].e![0];
    return fitted("Waist", mid - ry * 1.6, rows.map((r) => sides(r.y, r.e!)), mid + ry * 1.6, w * 0.34);
  }
  if (part === "buttHips" && a.hips) {
    const { cy, ry } = a.hips;
    const mid = turningRow(m, cy - ry * 0.5, cy + ry * 0.6, true);
    const rows = [mid - ry * 0.75, mid, mid + ry * 0.7].map((y) => ({ y, e: edgesAt(m, TRUNK, y) }));
    if (rows.some((r) => !r.e)) return null;
    const w = rows[1].e![1] - rows[1].e![0];
    return fitted("Butt / Hips", mid - ry * 1.5, rows.map((r) => sides(r.y, r.e!)), mid + ry * 1.5, w * 0.3);
  }
  if (part === "head" && a.head) {
    const hd = a.head;
    const on = (id: number) => id === PART.head;
    // her own hair, not another head beside her
    const lo = hd.boxLeft - 0.01;
    const hi = hd.boxRight + 0.01;
    let top = -1;
    for (let y = 0; y < m.h && top < 0; y++) if (y / m.h < hd.chinY && edgesOn(m, on, (y + 0.5) / m.h, lo, hi)) top = y / m.h;
    if (top < 0) return null;
    const H = hd.chinY - top;
    const rows = [0.24, 0.58, 0.92].map((t) => ({ y: top + H * t, e: edgesAt(m, on, top + H * t, lo, hi) }));
    if (H < 0.02 || rows.some((r) => !r.e)) return null;
    const w = rows[1].e![1] - rows[1].e![0];
    return fitted("Head", top - H * 0.22, rows.map((r) => sides(r.y, r.e!)), Math.max(hd.chinY + H * 0.25, Math.min(hd.neckEnd, hd.chinY + H * 0.5)), w * 0.34);
  }
  if (part === "breasts") {
    const ovals = breastOvals(a).sort((p, q) => p.cx - q.cx);
    if (ovals.length < 2) return null;
    const [l, r] = ovals;
    const cy = (l.cy + r.cy) / 2;
    const ry = Math.max(l.ry, r.ry);
    const rows = [-0.72, 0, 0.72].map((t) => {
      const y = cy + ry * t;
      const half = Math.sqrt(1 - t * t);
      const body = edgesAt(m, (id) => id === PART.torso, y);
      // her breasts' sides: the ovals', never past her own outline
      let x0 = l.cx - l.rx * half;
      let x1 = r.cx + r.rx * half;
      if (body && body[0] < l.cx - l.rx * 0.3 && body[1] > r.cx + r.rx * 0.3) {
        x0 = Math.max(x0, body[0]);
        x1 = Math.min(x1, body[1]);
      }
      const between = (l.cx + l.rx + r.cx - r.rx) / 2;
      return { y, xs: [x0, (x0 + between) / 2, between, (between + x1) / 2, x1] };
    });
    if (rows.some((row) => row.xs.some((x, i) => i > 0 && x - row.xs[i - 1] < 0.008))) return null;
    return fitted("Breasts", cy - ry * 1.6, rows, cy + ry * 1.6, (l.rx + r.rx) * 0.45);
  }
  if (part === "thighs" && a.hips) {
    const on = (id: number) => id === PART.upperLeg;
    let knee = 0;
    let n = 0;
    for (let y = m.h - 1; y >= 0 && !knee; y--) {
      n = 0;
      for (let x = 0; x < m.w; x++) if (on(m.data[y * m.w + x])) n++;
      if (n >= 4) knee = (y + 1) / m.h;
    }
    const top = a.hips.cy + a.hips.ry * 0.3;
    const H = knee - top;
    if (H < 0.06) return null;
    const cx = a.thighs.left && a.thighs.right ? (a.thighs.left.cx + a.thighs.right.cx) / 2 : a.hips.cx;
    const rows = [0.2, 0.5, 0.8].map((t) => {
      const y = top + H * t;
      let l = -1;
      let r = -1;
      const row = Math.min(m.h - 1, Math.floor(y * m.h)) * m.w;
      for (let x = 0; x < m.w; x++) if (on(m.data[row + x])) {
        if (l < 0) l = x;
        r = x + 1;
      }
      // between her legs: the middle of the gap, or of the two where they touch
      const mid = clamp(cx * m.w, l + (r - l) * 0.35, l + (r - l) * 0.65);
      let gap = mid;
      let open = 0;
      for (let x = l + 2; x < r - 2; x++) {
        let e = x;
        while (e < r && !on(m.data[row + e])) e++;
        if (e - x > open && Math.abs((e + x) / 2 - mid) < (r - l) * 0.22) {
          open = e - x;
          gap = (e + x) / 2;
        }
        x = Math.max(x, e);
      }
      const x0 = l / m.w;
      const x1 = r / m.w;
      const g = clamp(gap / m.w, x0 + (x1 - x0) * 0.25, x1 - (x1 - x0) * 0.25);
      return { y, xs: [x0, (x0 + g) / 2, g, (g + x1) / 2, x1], ok: l >= 0 && r - l > 8 };
    });
    if (rows.some((r) => !r.ok)) return null;
    return fitted("Thighs", top - H * 0.12, rows, Math.min(1.05, knee + H * 0.06), (rows[1].xs[4] - rows[1].xs[0]) * 0.24);
  }
  return null;
}

/** The picture's own place shown at (u, v) now: what the edits so far did to it (warpEngine's field). */
export type ShownFrom = (u: number, v: number) => [number, number];

/** A fitted box moved to where the edits so far put her outline: the map is the untouched picture's. */
export function carryCage(cage: MeshCage, from: ShownFrom): MeshCage {
  if (!cage.xs || !cage.ys) return cage;
  // where the place (u, v) went: x with from(x) = (u, v), step by step
  const to = (u: number, v: number): [number, number] => {
    let x = u;
    let y = v;
    for (let k = 0; k < 6; k++) {
      const [fu, fv] = from(x, y);
      x += u - fu;
      y += v - fv;
    }
    return [x, y];
  };
  const { cols, rows } = cage;
  const inner = cage.xs.slice(1, -1).map((row, i) => {
    const pts = row.slice(1, -1).map((x) => to(x, cage.ys![i + 1]));
    return { xs: pts.map((p) => p[0]), y: pts.reduce((t, p) => t + p[1], 0) / pts.length };
  });
  const rises = inner.every((r, i) => (i === 0 || r.y > inner[i - 1].y + 0.004) && r.xs.every((x, c) => c === 0 || x > r.xs[c - 1] + 0.004));
  if (!rises) return cage;
  const room = Math.min(...cage.xs.slice(1, -1).map((r) => r[1])) - cage.x0;
  const x0 = Math.min(...inner.map((r) => r.xs[0])) - room;
  const x1 = Math.max(...inner.map((r) => r.xs[cols - 2])) + room;
  const y0 = inner[0].y - (cage.ys[1] - cage.y0);
  const y1 = inner[rows - 2].y + (cage.y1 - cage.ys[rows - 1]);
  const all = inner.map((r) => [x0, ...r.xs, x1]);
  return { ...cage, x0, x1, y0, y1, xs: [all[0], ...all, all[all.length - 1]], ys: [y0, ...inner.map((r) => r.y), y1] };
}

/** A box drawn by hand on the picture as it is shown: its middle points take her edges where they run through it. Both edges
 *  inside: they get the outer points; one: the middle ones; none: the even grid it was. Its name = the part that fills most
 *  of it. */
export function fitDrawn(x0: number, y0: number, x1: number, y1: number, a: BodyAnalysis | null, map: PartMap | null, from: ShownFrom = (u, v) => [u, v]): MeshCage {
  const even = makeCage("Region", x0, y0, x1, y1);
  if (!a || !map) return even;
  const m = viewIds(a, map);
  /** her part shown at (u, v) now, 0 = not her */
  const idAt = (u: number, v: number): number => {
    const [fu, fv] = from(u, v);
    return m.data[clamp(Math.floor(fv * m.h), 0, m.h - 1) * m.w + clamp(Math.floor(fu * m.w), 0, m.w - 1)];
  };
  const seen = new Array<number>(VIEW_PARTS.length + 2).fill(0);
  for (let i = 0; i < 40; i++) for (let k = 0; k < 40; k++) seen[idAt(even.x0 + ((i + 0.5) / 40) * (even.x1 - even.x0), even.y0 + ((k + 0.5) / 40) * (even.y1 - even.y0))]++;
  const top = seen.slice(1, VIEW_PARTS.length + 1).reduce((b, n, i, all) => (n > all[b] ? i : b), 0);
  const label = seen[top + 1] > 0 ? VIEW_PARTS[top].label : "Region";
  const W = even.x1 - even.x0;
  const near = W * 0.2; // a point closer to the box's border than this could not move
  const xs = Array.from({ length: even.rows + 1 }, (_, r) => {
    const y = even.y0 + (r / even.rows) * (even.y1 - even.y0);
    // every place she starts or ends inside the box on this row
    const cuts: number[] = [];
    const step = 1 / m.w;
    let was = idAt(even.x0 + near, y) > 0;
    for (let u = even.x0 + near + step; u <= even.x1 - near; u += step) {
      const is = idAt(u, y) > 0;
      if (is !== was) cuts.push(u - step / 2);
      was = is;
    }
    const [l, r2] = [cuts[0], cuts[cuts.length - 1]];
    const pts = cuts.length >= 2 && r2 - l > W * 0.2 ? [l, (l + r2) / 2, r2] : cuts.length ? [(even.x0 + l) / 2, l, (l + even.x1) / 2] : null;
    return pts ? [even.x0, ...pts, even.x1] : null;
  });
  if (!xs.slice(1, -1).some(Boolean)) return { ...even, label };
  const flat = Array.from({ length: even.cols + 1 }, (_, c) => even.x0 + (c / even.cols) * W);
  return { ...even, label, xs: xs.map((r) => r ?? flat) };
}
