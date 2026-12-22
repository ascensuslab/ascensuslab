/**
 * VB1 (2026-12-22) — how the camera moved between two frames of a clip, read from the background only (her pixels are
 * left out). It carries a finished piece of background from one frame to another, so the video editor never has to bend
 * it (cards.ts). Pure, no DOM: it runs in the reading worker and in the golden.
 *
 * Corners (Shi-Tomasi, the best of each cell so they cover the whole picture) → followed with pyramidal Lucas-Kanade →
 * a homography that most of them agree on (RANSAC, then least squares on the ones that do).
 */

/** a grey picture and its halvings, 0..255 */
export type Grey = { w: number; h: number; data: Float32Array };
export type Pyramid = Grey[];
/** 3 × 3, row by row; points in pixels of the grey picture */
export type Mat3 = readonly number[];

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function mul(a: Mat3, b: Mat3): Mat3 {
  const o = new Array<number>(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
}

export function invert(m: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  return [A / det, (c * h - b * i) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, (c * d - a * f) / det, C / det, (b * g - a * h) / det, (a * e - b * d) / det];
}

export function at(m: Mat3, x: number, y: number): [number, number] {
  const z = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / z, (m[3] * x + m[4] * y + m[5]) / z];
}

export function greyOf(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Grey {
  const data = new Float32Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114;
  return { w, h, data };
}

function half(g: Grey): Grey {
  const w = Math.max(1, g.w >> 1);
  const h = Math.max(1, g.h >> 1);
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const a = y * 2 * g.w;
    const b = Math.min(g.h - 1, y * 2 + 1) * g.w;
    for (let x = 0; x < w; x++) {
      const x0 = x * 2;
      const x1 = Math.min(g.w - 1, x0 + 1);
      data[y * w + x] = (g.data[a + x0] + g.data[a + x1] + g.data[b + x0] + g.data[b + x1]) / 4;
    }
  }
  return { w, h, data };
}

export function pyramid(g: Grey, levels = 4): Pyramid {
  const p = [g];
  while (p.length < levels && Math.min(p[p.length - 1].w, p[p.length - 1].h) >= 32) p.push(half(p[p.length - 1]));
  return p;
}

/** Points that can be followed: the strongest corner of each cell, never where `skip` is set (her). [x, y, x, y, …] */
export function corners(g: Grey, skip: Uint8Array | null, cell = 20, margin = 10): Float32Array {
  const { w, h, data } = g;
  const out: number[] = [];
  const strength: number[] = [];
  for (let cy = margin; cy + cell <= h - margin; cy += cell) {
    for (let cx = margin; cx + cell <= w - margin; cx += cell) {
      let best = 0;
      let bx = 0;
      let by = 0;
      for (let y = cy; y < cy + cell; y += 2) {
        for (let x = cx; x < cx + cell; x += 2) {
          if (skip && skip[y * w + x]) continue;
          let xx = 0;
          let yy = 0;
          let xy = 0;
          for (let j = -2; j <= 2; j++) {
            const r = (y + j) * w + x;
            for (let i = -2; i <= 2; i++) {
              const gx = data[r + i + 1] - data[r + i - 1];
              const gy = data[r + i + w] - data[r + i - w];
              xx += gx * gx;
              yy += gy * gy;
              xy += gx * gy;
            }
          }
          const s = (xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
          if (s > best) {
            best = s;
            bx = x;
            by = y;
          }
        }
      }
      if (best > 0) {
        out.push(bx, by);
        strength.push(best);
      }
    }
  }
  // flat cells (sky, a plain wall) have nothing to hold on to
  const floor = Math.max(60, Math.max(0, ...strength) * 0.002);
  const kept: number[] = [];
  strength.forEach((s, i) => {
    if (s >= floor) kept.push(out[i * 2], out[i * 2 + 1]);
  });
  return Float32Array.from(kept);
}

const R = 7;

/** Follows points from `a` into `b` (Lucas-Kanade, coarse to fine), from where `guess` expects them. Lost ones are NaN. */
export function follow(a: Pyramid, b: Pyramid, pts: Float32Array, guess: Mat3 = IDENTITY): Float32Array {
  const n = pts.length / 2;
  const out = new Float32Array(pts.length).fill(NaN);
  const side = 2 * R + 1;
  const T = new Float32Array(side * side);
  const GX = new Float32Array(side * side);
  const GY = new Float32Array(side * side);
  const levels = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const [gx0, gy0] = at(guess, pts[i * 2], pts[i * 2 + 1]);
    let dx = (gx0 - pts[i * 2]) / 2 ** (levels - 1);
    let dy = (gy0 - pts[i * 2 + 1]) / 2 ** (levels - 1);
    let ok = true;
    let err = 0;
    for (let l = levels - 1; l >= 0; l--) {
      const A = a[l];
      const B = b[l];
      const px = (pts[i * 2] + 0.5) / 2 ** l - 0.5;
      const py = (pts[i * 2 + 1] + 0.5) / 2 ** l - 0.5;
      const inside = px - R > 1 && py - R > 1 && px + R < A.w - 2 && py + R < A.h - 2;
      if (inside) {
        const x0 = Math.floor(px);
        const y0 = Math.floor(py);
        const fx = px - x0;
        const fy = py - y0;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;
        let xx = 0;
        let yy = 0;
        let xy = 0;
        let k = 0;
        const s = (q: number) => A.data[q] * w00 + A.data[q + 1] * w10 + A.data[q + A.w] * w01 + A.data[q + A.w + 1] * w11;
        for (let j = -R; j <= R; j++) {
          for (let m = -R; m <= R; m++, k++) {
            const q = (y0 + j) * A.w + x0 + m;
            T[k] = s(q);
            GX[k] = (s(q + 1) - s(q - 1)) / 2;
            GY[k] = (s(q + A.w) - s(q - A.w)) / 2;
            xx += GX[k] * GX[k];
            yy += GY[k] * GY[k];
            xy += GX[k] * GY[k];
          }
        }
        const det = xx * yy - xy * xy;
        if (det > 1) {
          for (let it = 0; it < 12; it++) {
            const qx = px + dx;
            const qy = py + dy;
            if (!(qx - R > 1 && qy - R > 1 && qx + R < B.w - 2 && qy + R < B.h - 2)) {
              if (l === 0) ok = false;
              break;
            }
            const u0 = Math.floor(qx);
            const v0 = Math.floor(qy);
            const u = qx - u0;
            const v = qy - v0;
            const a00 = (1 - u) * (1 - v);
            const a10 = u * (1 - v);
            const a01 = (1 - u) * v;
            const a11 = u * v;
            let bx = 0;
            let by = 0;
            k = 0;
            err = 0;
            for (let j = -R; j <= R; j++) {
              for (let m = -R; m <= R; m++, k++) {
                const q = (v0 + j) * B.w + u0 + m;
                const d = T[k] - (B.data[q] * a00 + B.data[q + 1] * a10 + B.data[q + B.w] * a01 + B.data[q + B.w + 1] * a11);
                bx += d * GX[k];
                by += d * GY[k];
                err += Math.abs(d);
              }
            }
            const sx = (yy * bx - xy * by) / det;
            const sy = (xx * by - xy * bx) / det;
            dx += sx;
            dy += sy;
            if (sx * sx + sy * sy < 0.0009) break;
          }
        } else if (l === 0) ok = false;
      } else if (l === 0) ok = false;
      if (!ok || !Number.isFinite(dx + dy)) {
        ok = false;
        break;
      }
      if (l > 0) {
        dx *= 2;
        dy *= 2;
      }
    }
    if (ok && err / (side * side) < 14) {
      out[i * 2] = pts[i * 2] + dx;
      out[i * 2 + 1] = pts[i * 2 + 1] + dy;
    }
  }
  return out;
}

/** least squares over the points `use` picks (weights equal), the last entry fixed at 1; null when they don't settle it */
function solve(p: Float32Array, q: Float32Array, use: readonly number[]): Mat3 | null {
  // coordinates round 0 and near 1, so the numbers stay well behaved
  let mx = 0;
  let my = 0;
  let nx = 0;
  let ny = 0;
  for (const i of use) {
    mx += p[i * 2];
    my += p[i * 2 + 1];
    nx += q[i * 2];
    ny += q[i * 2 + 1];
  }
  mx /= use.length;
  my /= use.length;
  nx /= use.length;
  ny /= use.length;
  let sp = 0;
  let sq = 0;
  for (const i of use) {
    sp += Math.hypot(p[i * 2] - mx, p[i * 2 + 1] - my);
    sq += Math.hypot(q[i * 2] - nx, q[i * 2 + 1] - ny);
  }
  sp = use.length / (sp || 1);
  sq = use.length / (sq || 1);
  const M = Array.from({ length: 8 }, () => new Float64Array(9));
  const row = new Float64Array(9);
  const add = () => {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 9; c++) M[r][c] += row[r] * row[c];
  };
  for (const i of use) {
    const x = (p[i * 2] - mx) * sp;
    const y = (p[i * 2 + 1] - my) * sp;
    const u = (q[i * 2] - nx) * sq;
    const v = (q[i * 2 + 1] - ny) * sq;
    row.set([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    add();
    row.set([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    add();
  }
  for (let c = 0; c < 8; c++) {
    let best = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[best][c])) best = r;
    if (Math.abs(M[best][c]) < 1e-10) return null;
    [M[c], M[best]] = [M[best], M[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k < 9; k++) M[r][k] -= f * M[c][k];
    }
  }
  const s = M.map((r, i) => r[8] / r[i]);
  const H: Mat3 = [s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], 1];
  const T1: Mat3 = [sp, 0, -mx * sp, 0, sp, -my * sp, 0, 0, 1];
  const T2: Mat3 = [1 / sq, 0, nx, 0, 1 / sq, ny, 0, 0, 1];
  const m = mul(mul(T2, H), T1);
  return m.map((v) => v / m[8]);
}

export type Motion = { m: Mat3; /** the share of the followed points that move with it, 0..1 */ agree: number; points: number };

/** The camera's motion from pairs of points (NaN = lost): p → q. null = nothing to hold on to. */
export function motionOf(p: Float32Array, q: Float32Array, tolerance = 1.2): Motion | null {
  const live: number[] = [];
  for (let i = 0; i < p.length / 2; i++) if (Number.isFinite(q[i * 2]) && Number.isFinite(q[i * 2 + 1])) live.push(i);
  if (live.length < 12) return null;
  // the same draws every time: the same clip gives the same result
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const agreeing = (m: Mat3, tol: number) =>
    live.filter((i) => {
      const [x, y] = at(m, p[i * 2], p[i * 2 + 1]);
      return Math.hypot(x - q[i * 2], y - q[i * 2 + 1]) < tol;
    });
  let best: number[] = [];
  for (let t = 0; t < 160 && best.length < live.length * 0.97; t++) {
    const pick = new Set<number>();
    while (pick.size < 4) pick.add(live[Math.floor(rnd() * live.length) % live.length]);
    const m = solve(p, q, [...pick]);
    if (!m) continue;
    const a = agreeing(m, tolerance);
    if (a.length > best.length) best = a;
  }
  if (best.length < 8) return null;
  let m = solve(p, q, best);
  if (!m) return null;
  const again = agreeing(m, tolerance);
  if (again.length >= 8) {
    m = solve(p, q, again) ?? m;
    best = again;
  }
  return { m, agree: best.length / live.length, points: live.length };
}
