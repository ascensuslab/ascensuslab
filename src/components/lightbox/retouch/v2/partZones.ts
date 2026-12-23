/**
 * BP2 (2026-12-21): the Arms, Waist, Thighs, Hips, Breasts and Head zones from her body-part map (partMap.ts: FASHN + SCHP), pure. Each takes the pose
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
 * - Hips (Butt / Hips): the outline of her torso + thighs at the pose's hip line, arms and hands left out, × 1.18; on a
 *   turned or back view the butt box says which side sticks out.
 * - Breasts: BP1's breast boxes cut to her body on the map, then BP1's circles.
 * - Head (BP4, 2026-12-22): the box round ALL her hair and face down to the chin. The pose box is measured from her ears
 *   and stops at 1.45 × that, so on a turned face it ended in the middle of her hair and Head folded it there.
 */
import type { BodyAnalysis } from "./types";
import type { PartBox } from "./bodyParts";
import { chestFromParts } from "./detectSubject";
import { PART, type PartMap } from "./partMap";

type Arm = NonNullable<BodyAnalysis["arms"]["left"]>;
type Thigh = NonNullable<BodyAnalysis["thighs"]["left"]>;
type Waist = NonNullable<BodyAnalysis["waist"]>;
type Hips = NonNullable<BodyAnalysis["hips"]>;
type Head = NonNullable<BodyAnalysis["head"]>;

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

/**
 * her hips: the outline of her torso and thighs (her arms and hands left out: a hand on her hip is not her hip) on the
 * rows round the pose's hip line; its middle and half width × 1.18, the multiplier the pose zone used on her outline.
 * On a turned or back view the detector's butt box (BP1's parts) says which side sticks out.
 */
export function hipsFromMap(hips: Hips, map: PartMap, butt: { x0: number; x1: number } | null, view: BodyAnalysis["view"]): Hips {
  const { w, h, data } = map;
  const y0 = Math.max(0, Math.round((hips.cy - hips.ry * 0.25) * h));
  const y1 = Math.min(h - 1, Math.round((hips.cy + hips.ry * 0.25) * h));
  const centres: number[] = [];
  const halves: number[] = [];
  for (let y = y0; y <= y1; y++) {
    let l = -1;
    let r = -1;
    for (let x = 0; x < w; x++) {
      const id = data[y * w + x];
      if (id === PART.torso || id === PART.upperLeg) {
        if (l < 0) l = x;
        r = x;
      }
    }
    if (l >= 0 && r - l >= 3) {
      centres.push((l + r + 1) / 2 / w);
      halves.push((r - l + 1) / 2 / w);
    }
  }
  if (centres.length < Math.max(2, (y1 - y0 + 1) * 0.6)) return hips;
  const cx = quantile(centres, 0.5);
  const half = quantile(halves, 0.5);
  // read under half the pose zone's width = hidden behind something, not her hips
  if (half * 1.18 < hips.rx * 0.5) return hips;
  let backBias = hips.backBias;
  if (butt && (view === "back" || view === "side")) {
    backBias = Math.max(-1, Math.min(1, ((butt.x0 + butt.x1) / 2 - cx) / Math.max(0.04, half)));
  }
  return { ...hips, cx, rx: Math.max(0.08, half * 1.18), backBias };
}

/**
 * her breasts: the detector's breast boxes (BP1) cut to her body on the map (a box reaches past her outline into the
 * background), the circles on the cut boxes' middles (chestFromParts), BP1's size kept. No box → the chest as it was.
 */
export function chestFromMap(a: BodyAnalysis, map: PartMap): BodyAnalysis["chest"] {
  if (!a.chest || !a.shoulders || !a.parts?.length) return a.chest;
  const { w, h, data } = map;
  const cut: PartBox[] = [];
  for (const b of a.parts) {
    if (b.kind !== "breast") {
      cut.push(b);
      continue;
    }
    const ya = Math.max(0, Math.floor(b.y0 * h));
    const yb = Math.min(h - 1, Math.ceil(b.y1 * h) - 1);
    const xa = Math.max(0, Math.floor(b.x0 * w));
    const xb = Math.min(w - 1, Math.ceil(b.x1 * w) - 1);
    let l = w;
    let r = -1;
    let n = 0;
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) {
        if (data[y * w + x] !== PART.torso) continue;
        n++;
        if (x < l) l = x;
        if (x > r) r = x;
      }
    }
    // too little of her inside the box: the map can't say, keep the box
    if (n < (xb - xa + 1) * (yb - ya + 1) * 0.3 || r <= l) cut.push(b);
    else cut.push({ ...b, x0: Math.max(b.x0, l / w), x1: Math.min(b.x1, (r + 1) / w) });
  }
  const shCx = (a.shoulders.leftX + a.shoulders.rightX) / 2;
  const c = chestFromParts(cut, a.alpha, a.maskW, a.maskH, shCx, a.shoulders.y, a.legsBand?.hipY ?? null, a.chest.facingSide);
  // the circles move onto her body; their size stays BP1's (calibrated on the boxes as the detector draws them), so the
  // slider moves as much as before
  return c ? { ...c, rx: a.chest.rx, ry: a.chest.ry } : a.chest;
}

/**
 * her head: the pose box widened to every head pixel (face, hair, hat) joined to her face, from the crown to halfway down
 * the neck's fade. The box never shrinks: a hat or earmuffs the map misses stay inside it. The chin and the point the head
 * scales about stay the pose's.
 */
export function headFromMap(head: Head, map: PartMap): Head {
  const { w, h, data } = map;
  const bottom = Math.min(h - 1, Math.floor((head.chinY + (head.neckEnd - head.chinY) * 0.5) * h));
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const add = (x: number, y: number) => {
    if (x < 0 || x >= w || y < 0 || y > bottom) return;
    const i = y * w + x;
    if (seen[i] || data[i] !== PART.head) return;
    seen[i] = 1;
    stack.push(i);
  };
  // from the middle of her face outwards, so someone else's head beside her is not hers
  for (let y = Math.floor((head.cy - head.ry * 0.4) * h); y <= (head.cy + head.ry * 0.4) * h; y++) {
    for (let x = Math.floor((head.cx - head.rx * 0.4) * w); x <= (head.cx + head.rx * 0.4) * w; x++) add(x, y);
  }
  let l = w;
  let r = -1;
  let t = h;
  let n = 0;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    const y = (i - x) / w;
    n++;
    if (x < l) l = x;
    if (x > r) r = x;
    if (y < t) t = y;
    add(x - 1, y);
    add(x + 1, y);
    add(x, y - 1);
    add(x, y + 1);
  }
  // under a third of the pose's head found = the map can't say
  if (n < Math.PI * head.rx * w * head.ry * h * 0.33) return head;
  const pad = 0.008;
  return {
    ...head,
    boxLeft: Math.max(0, Math.min(head.boxLeft, l / w - pad)),
    boxRight: Math.min(1, Math.max(head.boxRight, (r + 1) / w + pad)),
    boxTop: Math.max(0, Math.min(head.boxTop, t / h - pad)),
    cutTop: t <= 1,
  };
}

/** the zones the part map fits */
export type PartFit = Pick<BodyAnalysis, "head" | "arms" | "waist" | "thighs" | "hips" | "chest">;

/** Head, Arms, Waist, Thighs, Hips and the breasts fitted to the part map (trimmed to her cut-out); the rest as it was. */
export function zonesFromPartMap(a: BodyAnalysis, map: PartMap): PartFit {
  const m = trimToCutout(map, a.alpha, a.maskW, a.maskH);
  const aspect = a.width / Math.max(1, a.height);
  // the waist lies between the bust's lower edge and the hip line
  const top = a.chest ? a.chest.cy + a.chest.ry * 0.6 : 0;
  const hipY = a.legsBand?.hipY ?? 1;
  const bottom = hipY - (hipY - top) * 0.15;
  return {
    head: a.head ? headFromMap(a.head, m) : null,
    arms: {
      left: a.arms.left ? armFromMap(a.arms.left, m, aspect) : null,
      right: a.arms.right ? armFromMap(a.arms.right, m, aspect) : null,
    },
    waist: a.waist ? waistFromMap(a.waist, m, top, bottom) : null,
    thighs: thighsFromMap(a.thighs, m),
    hips: a.hips ? hipsFromMap(a.hips, m, bestButt(a), a.view) : null,
    chest: chestFromMap(a, m),
  };
}

/** the detector's best butt box inside the picture (BP1's parts), or null */
function bestButt(a: BodyAnalysis): { x0: number; x1: number } | null {
  let best: { x0: number; x1: number; score: number } | null = null;
  for (const p of a.parts ?? []) if (p.kind === "butt" && p.score >= 0.3 && (!best || p.score > best.score)) best = p;
  return best;
}
