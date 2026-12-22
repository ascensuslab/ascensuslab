/**
 * BP4 (2026-12-22): the thin strip of background a smaller head, waist or arm uncovers, taken from the real background
 * just outside her outline, mirrored across it, at the picture's full size.
 *
 * MI-GAN paints the whole hole behind her from a 512 px square, so on leaves, branches or grass its strip looked blurred
 * beside the sharp picture, and in the narrow gap between her waist and her arm it could paint something that is not
 * there (a blue door on a grey wall). The mirror takes over exactly there and nowhere else:
 * - textured background: where the mirror's colours agree with MI-GAN's (as far as that texture varies by itself);
 * - a narrow gap between two parts of her with a plain background in it: that background goes on.
 * On a plain or a structured background (a wall, a boat, trees with sky above them) MI-GAN's strip stays: mirrored, it
 * showed as a halo round her head.
 *
 * Pure (no canvas), so the golden can run it.
 */

/** how deep the mirrored strip is, as a share of the picture's long side: whole up to FULL, gone at END */
export const RIM_FULL = 0.022;
export const RIM_END = 0.05;

export type RimMap = {
  w: number;
  h: number;
  /** where each hole pixel reads from, in the map's own pixels */
  sx: Float32Array;
  sy: Float32Array;
  /** 0..1: how much of the mirrored background to use there */
  weight: Float32Array;
};

/** distance (px) to the nearest pixel outside the hole, exact (Felzenszwalb & Huttenlocher), 0 outside */
export function distanceInside(hole: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e12;
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const d = new Float64Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = hole[i] ? INF : 0;
  const pass = (len: number, at: (q: number) => number) => {
    for (let q = 0; q < len; q++) f[q] = d[at(q)];
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      d[at(q)] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
  };
  for (let x = 0; x < w; x++) pass(h, (q) => q * w + x);
  for (let y = 0; y < h; y++) pass(w, (q) => y * w + q);
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(n, Math.sqrt(d[i]));
  return out;
}

/** the largest value within r px (a square), row by row then column by column */
function maxNear(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const a = new Float32Array(src.length);
  const b = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let m = 0;
      for (let q = Math.max(0, x - r); q <= Math.min(w - 1, x + r); q++) m = Math.max(m, src[y * w + q]);
      a[y * w + x] = m;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let m = 0;
      for (let q = Math.max(0, y - r); q <= Math.min(h - 1, y + r); q++) m = Math.max(m, a[q * w + x]);
      b[y * w + x] = m;
    }
  }
  return b;
}

/**
 * The hole to fill: her, and `r` px round her (loose hair). In a gap narrower than that ring (between her waist and her
 * arm) the middle of the gap stays background: swallowed whole, nothing said what is there and MI-GAN made it up.
 */
export function holeAround(her: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const notHer = new Uint8Array(w * h);
  for (let i = 0; i < notHer.length; i++) notHer[i] = her[i] ? 0 : 1;
  const d = distanceInside(notHer, w, h);
  const top = maxNear(d, w, h, r);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d[i] <= r && !(d[i] >= 2 && d[i] >= top[i] * 0.6) ? 1 : 0;
  return out;
}

/** a box blur of radius r, run twice (close to a Gaussian): the outline's small steps don't jitter the mirror */
function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  let a = Float32Array.from(src);
  let b = new Float32Array(src.length);
  const line = (len: number, at: (q: number) => number) => {
    let sum = 0;
    for (let q = -r; q <= r; q++) sum += a[at(Math.min(len - 1, Math.max(0, q)))];
    for (let q = 0; q < len; q++) {
      b[at(q)] = sum / (2 * r + 1);
      sum += a[at(Math.min(len - 1, q + r + 1))] - a[at(Math.max(0, q - r))];
    }
  };
  for (let p = 0; p < 2; p++) {
    for (let y = 0; y < h; y++) line(w, (q) => y * w + q);
    [a, b] = [b, a];
    for (let x = 0; x < w; x++) line(h, (q) => q * w + x);
    [a, b] = [b, a];
  }
  return a;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** a gap: the background between two parts of her, narrower than this share of the long side */
const GAP = 0.04;

/**
 * For every hole pixel near her outline, the background pixel its mirror image falls on (folded back and forth where the
 * background is narrow, so it never reads her), and how much of it to use. `rgba` = the picture, `fill` = MI-GAN's plate,
 * both at the map's size.
 */
export function rimMap(hole: Uint8Array, rgba: Uint8ClampedArray, fill: Uint8ClampedArray, w: number, h: number): RimMap {
  const n = w * h;
  const long = Math.max(w, h);
  const end = RIM_END * long;
  const px = (share: number) => Math.max(1, Math.round(long * share));
  const d = distanceInside(hole, w, h);
  const soft = blur(d, w, h, px(0.006));
  const sx = new Float32Array(n);
  const sy = new Float32Array(n);
  const weight = new Float32Array(n);
  const gap = new Float32Array(n);
  const got = new Float32Array(n);
  const bgAt = (x: number, y: number) => {
    const X = Math.round(x);
    const Y = Math.round(y);
    if (X < 0 || X >= w || Y < 0 || Y >= h) return -1;
    return hole[Y * w + X] ? -2 : Y * w + X;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      sx[i] = x;
      sy[i] = y;
      if (!hole[i] || d[i] >= end) continue;
      // the way out of the hole: down the (softened) distance
      let nx = soft[y * w + Math.max(0, x - 1)] - soft[y * w + Math.min(w - 1, x + 1)];
      let ny = soft[Math.max(0, y - 1) * w + x] - soft[Math.min(h - 1, y + 1) * w + x];
      const len = Math.hypot(nx, ny);
      if (len < 1e-3) continue;
      nx /= len;
      ny /= len;
      // the outline on that ray (the softened way out can need a little more than d), then the background's length on it
      let o = d[i];
      const most = d[i] * 1.6 + 4;
      while (o < most && bgAt(x + nx * o, y + ny * o) < 0) o += 0.5;
      if (o >= most) continue;
      let r = 0;
      let next = bgAt(x + nx * (o + 1), y + ny * (o + 1));
      while (r < end && next >= 0) {
        r++;
        next = bgAt(x + nx * (o + r + 1), y + ny * (o + r + 1));
      }
      const L = Math.max(1, r);
      let m = o % (2 * L);
      if (m > L) m = 2 * L - m;
      sx[i] = x + nx * (o + m);
      sy[i] = y + ny * (o + m);
      got[i] = 1;
      if (next === -2) gap[i] = 1 - smooth(GAP * 0.75 * long, GAP * long, r);
    }
  }

  // the mirror and MI-GAN, both softened, beside how much the background varies by itself just outside her
  const lum = (a: Uint8ClampedArray, i: number) => 0.299 * a[i * 4] + 0.587 * a[i * 4 + 1] + 0.114 * a[i * 4 + 2];
  const bg = new Float32Array(n);
  const l1 = new Float32Array(n);
  const l2 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (hole[i]) continue;
    const v = lum(rgba, i);
    bg[i] = 1;
    l1[i] = v;
    l2[i] = v * v;
  }
  const near = px(0.012);
  const kBg = blur(bg, w, h, near);
  const k1 = blur(l1, w, h, near);
  const k2 = blur(l2, w, h, near);
  const diff = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const varies = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!got[i]) continue;
    const j = Math.max(0, Math.min(h - 1, Math.round(sy[i]))) * w + Math.max(0, Math.min(w - 1, Math.round(sx[i])));
    for (let c = 0; c < 3; c++) diff[c][i] = rgba[j * 4 + c] - fill[i * 4 + c];
    const k = Math.max(1e-6, kBg[j]);
    varies[i] = Math.sqrt(Math.max(0, k2[j] / k - (k1[j] / k) ** 2));
  }
  const kGot = blur(got, w, h, near);
  const [dr, dg, db] = diff.map((v) => blur(v, w, h, near));
  const off = new Float32Array(n);
  for (let i = 0; i < n; i++) if (got[i]) off[i] = Math.hypot(dr[i], dg[i], db[i]) / Math.max(1e-6, kGot[i]);
  // decided over a wider stretch of her outline, so the strip does not switch back and forth between the two
  const wide = px(0.03);
  const kWide = blur(got, w, h, wide);
  const offWide = blur(off, w, h, wide);
  const texWide = blur(varies, w, h, wide);
  const texNear = blur(varies, w, h, near);
  for (let i = 0; i < n; i++) {
    if (!got[i]) continue;
    const k = Math.max(1e-6, kWide[i]);
    const texture = texWide[i] / k;
    const agrees = smooth(14, 26, texture) * (1 - smooth(texture * 0.7, texture * 1.2 + 1, offWide[i] / k));
    const plainGap = gap[i] * (1 - smooth(12, 22, texNear[i] / Math.max(1e-6, kGot[i])));
    weight[i] = Math.max(plainGap, agrees) * (1 - smooth(RIM_FULL * long, end, d[i]));
  }
  return { w, h, sx, sy, weight };
}

/**
 * Lays the mirrored strip over `plate` (the filled background, RGBA, W × H), reading `orig` (the picture, same size).
 * The map is smaller than the picture; what it says is stretched between its pixels, the colours come at full size.
 */
export function layRim(plate: Uint8ClampedArray, orig: Uint8ClampedArray, W: number, H: number, map: RimMap): void {
  const { w, h, sx, sy, weight } = map;
  const kx = w / W;
  const ky = h / H;
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(h - 1, (y + 0.5) * ky - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(h - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(w - 1, (x + 0.5) * kx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(w - 1, x0 + 1);
      const tx = fx - x0;
      const a = y0 * w + x0;
      const b = y0 * w + x1;
      const c = y1 * w + x0;
      const e = y1 * w + x1;
      const wa = (1 - tx) * (1 - ty) * weight[a];
      const wb = tx * (1 - ty) * weight[b];
      const wc = (1 - tx) * ty * weight[c];
      const we = tx * ty * weight[e];
      const k = wa + wb + wc + we;
      if (k < 0.004) continue;
      // the source as an offset from the map pixel, so a full-size pixel keeps its own place
      const ox = ((sx[a] - x0) * wa + (sx[b] - x1) * wb + (sx[c] - x0) * wc + (sx[e] - x1) * we) / k / kx;
      const oy = ((sy[a] - y0) * wa + (sy[b] - y0) * wb + (sy[c] - y1) * wc + (sy[e] - y1) * we) / k / ky;
      const px = Math.max(0, Math.min(W - 1, x + ox));
      const py = Math.max(0, Math.min(H - 1, y + oy));
      const X0 = Math.floor(px);
      const Y0 = Math.floor(py);
      const X1 = Math.min(W - 1, X0 + 1);
      const Y1 = Math.min(H - 1, Y0 + 1);
      const ux = px - X0;
      const uy = py - Y0;
      const p = (y * W + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const v =
          (orig[(Y0 * W + X0) * 4 + ch] * (1 - ux) + orig[(Y0 * W + X1) * 4 + ch] * ux) * (1 - uy) +
          (orig[(Y1 * W + X0) * 4 + ch] * (1 - ux) + orig[(Y1 * W + X1) * 4 + ch] * ux) * uy;
        plate[p + ch] = plate[p + ch] * (1 - k) + v * k;
      }
    }
  }
}
