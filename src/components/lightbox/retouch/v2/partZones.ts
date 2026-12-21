/**
 * BP2 (2026-12-21): the Arms, Waist and Thighs zones from her body-part map (partMap.ts: FASHN + SCHP), pure. Each takes the pose
 * zone (placed from the pose points) and fits it to her real outline; a part the map did not find keeps the pose zone.
 * A map pixel counts only inside the editor's own cut-out of her (alpha ≥ 0.5), so the model's softer edge never spills
 * onto the background.
 *
 * - Arms: the capsule moves onto the middle of her arm and its radius becomes the arm's own half thickness, with
 *   `fit: true` (warpEngine then moves the whole arm evenly and stops just outside it). The pose guess was ~4× too wide,
 *   so Arms also squeezed her chest.
 * - Waist: her TORSO's middle and half width (median of the rows round the pose's waist line) × 1.15, the multiplier the
 *   pose zone used on her outline; her arms are their own parts, so a hanging arm no longer widens or shifts it.
 * - Thighs: each thigh's own middle and half width (median over the pose thigh's rows, × 1.15); its height stays the
 *   pose's hip → knee.
 */
import type { BodyAnalysis } from "./types";
import { PART, type PartMap } from "./partMap";

type Arm = NonNullable<BodyAnalysis["arms"]["left"]>;
type Thigh = NonNullable<BodyAnalysis["thighs"]["left"]>;
type Waist = NonNullable<BodyAnalysis["waist"]>;

/** the q-quantile (0..1) of a list, sorted copy */
function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
}

/** the map trimmed to her cut-out: a part id per pixel, or background where the editor's alpha says it is not her */
export function trimToCutout(map: PartMap, alpha: Float32Array | null, maskW: number, maskH: number): PartMap {
  if (!alpha || maskW <= 0 || maskH <= 0) return map;
  const { w, h, data } = map;
  const out = new Uint8Array(data.length);
  for (let y = 0; y < h; y++) {
    const my = Math.min(maskH - 1, Math.floor(((y + 0.5) / h) * maskH));
    for (let x = 0; x < w; x++) {
      const mx = Math.min(maskW - 1, Math.floor(((x + 0.5) / w) * maskW));
      out[y * w + x] = alpha[my * maskW + mx] >= 0.5 ? data[y * w + x] : PART.background;
    }
  }
  return { w, h, data: out };
}

/** an arm's capsule centred on her arm, its radius her arm's half thickness (height units, like warpEngine's d) */
export function armFromMap(arm: Arm, map: PartMap, aspect: number): Arm {
  const { w, h, data } = map;
  // the capsule in height units: X = u · aspect, Y = v
  const ax = (arm.x1 - arm.x0) * aspect;
  const ay = arm.y1 - arm.y0;
  const len = Math.hypot(ax, ay);
  if (len < 1e-3) return arm;
  const nx = -ay / len;
  const ny = ax / len;
  const reach = arm.r * 1.65; // the pose zone's own reach: arm pixels farther are the other arm
  const collect = (ids: readonly number[]) => {
    const s: number[] = [];
    for (let y = 0; y < h; y++) {
      const Y = (y + 0.5) / h - arm.y0;
      for (let x = 0; x < w; x++) {
        if (!ids.includes(data[y * w + x])) continue;
        const X = ((x + 0.5) / w - arm.x0) * aspect;
        const t = (X * ax + Y * ay) / (len * len);
        if (t < 0.12 || t > 0.95) continue;
        const d = X * nx + Y * ny; // signed distance from the shoulder → elbow line
        if (Math.abs(d) <= reach) s.push(d);
      }
    }
    return s;
  };
  let s = collect([PART.upperArm]);
  if (s.length < 30) s = collect([PART.upperArm, PART.lowerArm]);
  if (s.length < 30) return arm;
  // her arm is the band of pixels around the line; another arm or a forearm folded back lies apart
  const c0 = quantile(s, 0.5);
  const band = s.filter((d) => Math.abs(d - c0) <= reach * 0.5);
  if (band.length < 30) return arm;
  const lo = quantile(band, 0.03);
  const hi = quantile(band, 0.97);
  const c = (lo + hi) / 2;
  const half = (hi - lo) / 2 / 0.94; // the 3rd → 97th percentile spans 94 % of an even band
  if (half < 0.004) return arm;
  const du = (c * nx) / aspect;
  const dv = c * ny;
  return { x0: arm.x0 + du, y0: arm.y0 + dv, x1: arm.x1 + du, y1: arm.y1 + dv, r: Math.min(arm.r, Math.max(0.012, half)), fit: true };
}

/** her waist: her torso's middle and half width on the rows round the pose's waist line (cy ± ry / 2), 0..1 units */
export function waistFromMap(waist: Waist, map: PartMap, top: number, bottom: number): Waist {
  const { w, h, data } = map;
  const y0 = Math.max(0, Math.round(Math.max(top, waist.cy - waist.ry * 0.5) * h));
  const y1 = Math.min(h - 1, Math.round(Math.min(bottom, waist.cy + waist.ry * 0.5) * h));
  if (y1 - y0 < 2) return waist;
  const centres: number[] = [];
  const halves: number[] = [];
  for (let y = y0; y <= y1; y++) {
    // her torso's two outer edges on this row (a hand or a forearm in front of her lies between them)
    let l = -1;
    let r = -1;
    for (let x = 0; x < w; x++) {
      if (data[y * w + x] === PART.torso) {
        if (l < 0) l = x;
        r = x;
      }
    }
    if (l >= 0 && r - l >= 3) {
      centres.push((l + r + 1) / 2 / w);
      halves.push((r - l + 1) / 2 / w);
    }
  }
  if (centres.length < (y1 - y0 + 1) * 0.6) return waist;
  const rx = quantile(halves, 0.5) * 1.15;
  // a torso the map reads at under half the pose zone's width is hidden (a hand, a dog), not her waist
  if (rx < waist.rx * 0.4) return waist;
  return { ...waist, cx: quantile(centres, 0.5), rx: Math.max(0.03, rx) };
}

/** a leg pixel, thigh or lower leg: the pose's hip → knee rows decide it is her thigh (a parser can call a patch of
 * thigh "lower leg") */
const isLeg = (id: number) => id === PART.upperLeg || id === PART.lowerLeg;

/** both thighs: per pose thigh, her thigh's middle and half width over its rows (the runs of leg pixels round it) */
export function thighsFromMap(thighs: BodyAnalysis["thighs"], map: PartMap): BodyAnalysis["thighs"] {
  const { w, h, data } = map;
  const L = thighs.left;
  const R = thighs.right;
  const fit = (t: Thigh, other: Thigh | null): Thigh => {
    // from just under the hip (her butt sits above on a turned body) to above the knee
    const ya = Math.max(0, Math.round((t.cy - t.ry * 0.5) * h));
    const yb = Math.min(h - 1, Math.round((t.cy + t.ry * 0.8) * h));
    const px = t.cx * w;
    // when the thighs touch, one run holds both: split it halfway between the two pose thighs
    const mid = other ? ((t.cx + other.cx) / 2) * w : null;
    const centres: number[] = [];
    const halves: number[] = [];
    for (let y = ya; y <= yb; y++) {
      let bestL = -1;
      let bestR = -1;
      let bestD = Infinity;
      let x = 0;
      while (x < w) {
        if (!isLeg(data[y * w + x])) {
          x++;
          continue;
        }
        let e = x;
        while (e + 1 < w && isLeg(data[y * w + e + 1])) e++;
        let l = x;
        let r = e;
        if (mid !== null && l < mid && r > mid) {
          if (px < mid) r = Math.floor(mid);
          else l = Math.ceil(mid);
        }
        const d = px < l ? l - px : px > r ? px - r : 0;
        if (d < bestD) {
          bestD = d;
          bestL = l;
          bestR = r;
        }
        x = e + 1;
      }
      if (bestL >= 0 && bestD <= 0.06 * w && bestR - bestL >= 2) {
        centres.push((bestL + bestR + 1) / 2 / w);
        halves.push((bestR - bestL + 1) / 2 / w);
      }
    }
    if (centres.length < Math.max(4, (yb - ya + 1) * 0.4)) return t;
    const rx = quantile(halves, 0.5) * 1.15;
    // a thigh read at under half the pose zone's width is hidden behind something, not her thigh
    if (rx < t.rx * 0.5) return t;
    return { ...t, cx: quantile(centres, 0.5), rx };
  };
  return { left: L ? fit(L, R) : null, right: R ? fit(R, L) : null };
}

/** Arms, Waist and Thighs fitted to the part map (trimmed to her cut-out); the rest of the analysis as it was. */
export function zonesFromPartMap(a: BodyAnalysis, map: PartMap): Pick<BodyAnalysis, "arms" | "waist" | "thighs"> {
  const m = trimToCutout(map, a.alpha, a.maskW, a.maskH);
  const aspect = a.width / Math.max(1, a.height);
  // the waist lies between the bust's lower edge and the hip line
  const top = a.chest ? a.chest.cy + a.chest.ry * 0.6 : 0;
  const hipY = a.legsBand?.hipY ?? 1;
  const bottom = hipY - (hipY - top) * 0.15;
  return {
    arms: {
      left: a.arms.left ? armFromMap(a.arms.left, m, aspect) : null,
      right: a.arms.right ? armFromMap(a.arms.right, m, aspect) : null,
    },
    waist: a.waist ? waistFromMap(a.waist, m, top, bottom) : null,
    thighs: thighsFromMap(a.thighs, m),
  };
}
