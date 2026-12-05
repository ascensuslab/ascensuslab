// Retouch (fx) — pipeline temporel de l'analyse (spec §6.5) : des mesures brutes par
// échantillon aux canaux FXA1 lissés. Zéro-phase, PAR PLAN (rien ne traverse une coupe),
// déterministe au bit près (mêmes entrées → mêmes Float32Array).
//   1. poids = présence × visibilité (invalide sous 0.3) ;
//   2. Hampel ± 0.15 s (planchers : 5 V pour les positions, 2 % pour les largeurs relatives) ;
//   3. trous ≤ 0.5 s comblés en PCHIP, plus longs tenus (le gate y tombe à 0 ; largeurs des
//      membres et rayon de la tête y vont à 0 : rien ne bouge sur une mesure périmée) ;
//   4. gaussienne pondérée normalisée (σ du tableau de la spec), réflexion impaire pour les
//      positions, paire pour les poids ; formes lissées RELATIVEMENT au corps (÷ T, ÷ longueur
//      du segment), visage dans son repère (÷ IOD, Savitzky-Golay), puis remis à l'échelle
//      lissée ; formes mesurées 1 échantillon sur 3, rééchantillonnées en PCHIP ensuite ;
//   5. décisions (vues, jambes, pieds hors cadre, présence) : Schmitt + confirmation + durée
//      minimale, puis fondu en cosinus surélevé de 0.3 s (pas ≤ 1/9 par échantillon à 30 Hz) ;
//      les GATES (corps, visage) montent À L'INTÉRIEUR de la série valide (jamais de retouche
//      sur une position tenue d'avant un trou), sauf au bord d'un plan.
// Les lignes du fond du plan arrêtent ensuite les marges (règle PE, en douceur près des bouts).

import {
  FACE_N, LIMB_N, LIMB_SAMPLES, POSE, POSE_N, TOR_DT, TOR_N, TOR_T0, V_LONG,
  type FxAnalysisLevel, type FxaChannelId,
} from "../types";
import {
  closeGaps, crossfade, dwellMerge, fillGaps, gaussSmooth, hampel, medianFilter, medianStep, pchipResample, runMax, runMin, samplesFor,
  savgol, schmitt, smoothstep, weightedMedian, type Arr,
} from "../math/smooth";
import type { RawFace } from "./face";
import type { Kinematics, Shape } from "./measure";
import { POS_MAX, POS_MIN } from "./measure";

/** Mesures brutes d'un échantillon. */
export interface RawSampleRec {
  t: number;
  face: RawFace | null;
  /** Niveau corps : cinématique (null = pas de pose). */
  kin: Kinematics | null;
  /** Échantillon de forme : forme mesurée (null = ratée). */
  shape: Shape | null;
  shapeTried: boolean;
}

export interface TemporalInput {
  level: FxAnalysisLevel;
  /** Espace V. */
  W: number;
  H: number;
  /** Grand côté de la source (px) : hauteur du visage en pixels pour le gate. */
  srcLong: number;
  ts: Float64Array;
  samples: RawSampleRec[];
  shots: { k0: number; k1: number }[];
  /** Lignes du fond par plan (V, à plat [x, y0, y1, pente]…). */
  lines: number[][];
  /** Photo : une décision directe, aucun filtre temporel. */
  still?: boolean;
}

export interface TemporalOutput {
  channels: Partial<Record<FxaChannelId, Float32Array>>;
  /** Part des échantillons avec gate > 0.5 (corps) ; faceGate > 0.5 (visage). */
  coverage: number;
  faceCoverage: number;
}

/* ─────────────── Réglages (spec §6.5) ─────────────── */

const HAMPEL_WIN = 0.15;
const POS_FLOOR = 5;
const REL_FLOOR = 0.02;
const MAX_GAP = 0.5;
const FILLED_W = 0.05;
const XFADE = 0.3;

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** Raccourcis de rampe intérieure (gates) : 0 hors des séries de 1, monte depuis le bord d'une série
 *  (courbe intégrée de Hann sur 2·half, pente max 1/(half·rate)) ; pas de rampe au bord d'un plan. */
export function insideRamp(bits: Uint8Array, ts: Arr, half: number, a: number, b: number, out: Float64Array): Float64Array {
  const dt = medianStep(ts, a, b), L = 2 * half;
  const F = (x: number): number => { const u = clamp(x / L, 0, 1); return u - Math.sin(2 * Math.PI * u) / (2 * Math.PI); };
  let k = a;
  while (k <= b) {
    if (!bits[k]) { out[k] = 0; k++; continue; }
    let e = k;
    while (e + 1 <= b && bits[e + 1]) e++;
    const tl = k === a ? -Infinity : ts[k] - dt / 2, tr = e === b ? Infinity : ts[e] + dt / 2;
    for (let j = k; j <= e; j++) out[j] = Math.min(F(ts[j] - tl), F(tr - ts[j]));
    k = e + 1;
  }
  return out;
}

/** Décision : Schmitt + confirmation (en secondes) + durée minimale, puis fondu 0.3 s. */
function decide(score: Float64Array, ts: Arr, a: number, b: number, spec: { enter: number; exit: number; dir: "above" | "below"; confirm: number; dwell: number }, bitsOut?: Uint8Array): { w: Float64Array; bits: Uint8Array } {
  const ci = samplesFor(spec.confirm, ts, a, b);
  const bits = bitsOut ?? new Uint8Array(score.length);
  schmitt(score, { enter: spec.enter, exit: spec.exit, dir: spec.dir, confirmIn: ci, confirmOut: ci }, a, b, bits);
  dwellMerge(bits, ts, spec.dwell, a, b);
  const w = new Float64Array(score.length);
  crossfade(bits, ts, XFADE, a, b, w);
  return { w, bits };
}

interface SeriesSpec {
  sigma: number;
  reflect: "odd" | "even";
  /** Plancher de Hampel (absent = pas de Hampel). */
  floor?: number;
  /** Seuil de validité du poids (défaut 0.5). */
  minW?: number;
  /** Érosion / dilatation temporelle avant la gaussienne. */
  pre?: { op: "min" | "max"; win: number };
  /** Trous longs : valeur tenue (défaut) ou 0. */
  long?: "hold" | "zero";
  /** Plan sans aucune valeur valide : lisser les valeurs brutes avec ce σ (sinon 0). */
  fallback?: number;
}

/** Une série scalaire d'un plan [a, b] : Hampel → trous → (érosion) → gaussienne. Écrit dans out[a..b]. */
function smoothSeries(x: Arr, ts: Arr, w: Arr, a: number, b: number, spec: SeriesSpec, out: Float64Array, longOut?: Uint8Array): void {
  const minW = spec.minW ?? 0.5;
  const w0 = new Float64Array(x.length);
  for (let k = a; k <= b; k++) w0[k] = w[k] >= minW && Number.isFinite(x[k]) ? 1 : 0;
  const w1 = spec.floor != null ? hampel(x, ts, w0, HAMPEL_WIN, spec.floor, a, b) : w0;
  const g = fillGaps(x, ts, w1, MAX_GAP, a, b);
  const v = g.x, ws = new Float64Array(x.length);
  if (g.empty) {
    if (spec.fallback && Array.from({ length: b - a + 1 }, (_, i) => x[a + i]).some((q) => Number.isFinite(q) && q !== 0)) {
      const raw = new Float64Array(x.length), rw = new Float64Array(x.length);
      for (let k = a; k <= b; k++) { raw[k] = Number.isFinite(x[k]) ? x[k] : 0; rw[k] = Number.isFinite(x[k]) && x[k] !== 0 ? 1 : 0; }
      gaussSmooth(raw, ts, spec.fallback, { w: rw, reflect: spec.reflect, a, b, out });
      for (let k = a; k <= b; k++) if (!(rw[k] > 0) && !Number.isFinite(out[k])) out[k] = 0;
    } else for (let k = a; k <= b; k++) out[k] = 0;
    if (longOut) for (let k = a; k <= b; k++) longOut[k] = 1;
    return;
  }
  for (let k = a; k <= b; k++) {
    ws[k] = w1[k] > 0 ? 1 : FILLED_W;
    if (g.long[k] && spec.long === "zero") { v[k] = 0; ws[k] = 1; }
    if (longOut) longOut[k] = g.long[k];
  }
  let src: Float64Array = v;
  if (spec.pre) src = spec.pre.op === "min" ? runMin(v, ts, spec.pre.win, a, b) : runMax(v, ts, spec.pre.win, a, b);
  gaussSmooth(src, ts, spec.sigma, { w: ws, reflect: spec.reflect, a, b, out });
}

/** Médiane des valeurs valides de [a, b]. */
function medianValid(x: Arr, w: Arr | null, a: number, b: number): number {
  const m = weightedMedian(x, w, a, b);
  return Number.isFinite(m) ? m : 0;
}

/* ─────────────── Visage ─────────────── */

function runFace(inp: TemporalInput, ch: Partial<Record<FxaChannelId, Float32Array>>): number {
  const { ts, samples, shots } = inp, n = ts.length;
  const gateOut = new Float32Array(n), faceOut = new Float32Array(2 * FACE_N * n), ang = new Float32Array(3 * n), size = new Float32Array(2 * n);
  const det = new Float64Array(n), cx = new Float64Array(n), cy = new Float64Array(n), th = new Float64Array(n), iod = new Float64Array(n), fh = new Float64Array(n);
  const yaw = new Float64Array(n), pitch = new Float64Array(n), roll = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const f = samples[k].face;
    if (!f) { cx[k] = cy[k] = th[k] = iod[k] = fh[k] = yaw[k] = pitch[k] = roll[k] = NaN; continue; }
    det[k] = 1; cx[k] = f.cx; cy[k] = f.cy; th[k] = f.axis; iod[k] = f.iod; fh[k] = f.faceH; yaw[k] = f.yaw; pitch[k] = f.pitch; roll[k] = f.roll;
  }
  const S = new Float64Array(n), tmp = new Float64Array(n);
  const sm = { cx: new Float64Array(n), cy: new Float64Array(n), th: new Float64Array(n), iod: new Float64Array(n), fh: new Float64Array(n), yaw: new Float64Array(n), pitch: new Float64Array(n), roll: new Float64Array(n) };
  let covered = 0;
  for (const { k0: a, k1: b } of shots) {
    // Présence : score lissé, bascule 0.6 / 0.4, confirmation 0.1 s, durée 0.3 s, rampe intérieure 0.3 s.
    const bits = new Uint8Array(n);
    if (inp.still) bits[a] = det[a] ? 1 : 0;
    else {
      gaussSmooth(det, ts, 0.05, { reflect: "even", a, b, out: S });
      const ci = samplesFor(0.1, ts, a, b);
      schmitt(S, { enter: 0.6, exit: 0.4, dir: "above", confirmIn: ci, confirmOut: ci }, a, b, bits);
      dwellMerge(bits, ts, 0.3, a, b);
    }
    const base = new Float64Array(n);
    if (inp.still) base[a] = bits[a]; else insideRamp(bits, ts, XFADE, a, b, base);
    // Repère rigide : Hampel sur le centre (5 V) et l'IOD (2 %), une valeur aberrante retire tout le visage.
    const medIod = medianValid(iod, det, a, b) || 64;
    let wS: Float64Array = Float64Array.from(det);
    if (!inp.still) {
      const hx = hampel(cx, ts, det, HAMPEL_WIN, POS_FLOOR, a, b), hy = hampel(cy, ts, det, HAMPEL_WIN, POS_FLOOR, a, b), hi = hampel(iod, ts, det, HAMPEL_WIN, REL_FLOOR * medIod, a, b);
      wS = new Float64Array(n);
      for (let k = a; k <= b; k++) wS[k] = hx[k] > 0 && hy[k] > 0 && hi[k] > 0 ? 1 : 0;
    }
    for (let k = a; k <= b; k++) tmp[k] = th[k];
    // Angle de la ligne des iris déroulé (sans saut de 2π) sur les valeurs valides.
    let prev = NaN;
    for (let k = a; k <= b; k++) {
      if (!Number.isFinite(tmp[k])) continue;
      if (Number.isFinite(prev)) { while (tmp[k] - prev > Math.PI) tmp[k] -= 2 * Math.PI; while (tmp[k] - prev < -Math.PI) tmp[k] += 2 * Math.PI; }
      prev = tmp[k];
    }
    const run = (x: Arr, sigma: number, out: Float64Array): void => {
      if (inp.still) { for (let k = a; k <= b; k++) out[k] = Number.isFinite(x[k]) ? x[k] : 0; return; }
      smoothSeries(x, ts, wS, a, b, { sigma, reflect: "odd" }, out);
    };
    run(cx, 0.05, sm.cx); run(cy, 0.05, sm.cy); run(tmp, 0.10, sm.th); run(iod, 0.2, sm.iod); run(fh, 0.2, sm.fh);
    run(yaw, 0.10, sm.yaw); run(pitch, 0.10, sm.pitch); run(roll, 0.10, sm.roll);
    // Points dans le repère du visage (÷ IOD) : Hampel par point, trous, Savitzky-Golay ordre 2.
    const win = Math.max(3, Math.round(0.23 / medianStep(ts, a, b)) | 1);
    const lu = new Float64Array(n), lv = new Float64Array(n), wp = new Float64Array(n), ou = new Float64Array(n), ov = new Float64Array(n);
    const floorL = POS_FLOOR / medIod;
    for (let i = 0; i < FACE_N; i++) {
      for (let k = a; k <= b; k++) {
        const f = samples[k].face;
        if (!f || !(wS[k] > 0)) { lu[k] = lv[k] = NaN; wp[k] = 0; continue; }
        const dx = f.pts[2 * i] - f.cx, dy = f.pts[2 * i + 1] - f.cy, c = Math.cos(f.axis), s = Math.sin(f.axis);
        lu[k] = (dx * c + dy * s) / f.iod; lv[k] = (-dx * s + dy * c) / f.iod; wp[k] = 1;
      }
      if (inp.still) { ou[a] = Number.isFinite(lu[a]) ? lu[a] : 0; ov[a] = Number.isFinite(lv[a]) ? lv[a] : 0; }
      else {
        const hu = hampel(lu, ts, wp, HAMPEL_WIN, floorL, a, b), hv = hampel(lv, ts, wp, HAMPEL_WIN, floorL, a, b);
        for (let k = a; k <= b; k++) wp[k] = hu[k] > 0 && hv[k] > 0 ? 1 : 0;
        const gu = fillGaps(lu, ts, wp, MAX_GAP, a, b), gv = fillGaps(lv, ts, wp, MAX_GAP, a, b);
        if (gu.empty) { for (let k = a; k <= b; k++) { ou[k] = 0; ov[k] = 0; } }
        else { savgol(gu.x, win, 2, a, b, ou); savgol(gv.x, win, 2, a, b, ov); }
      }
      for (let k = a; k <= b; k++) {
        const c = Math.cos(sm.th[k]), s = Math.sin(sm.th[k]), r = sm.iod[k];
        const u = ou[k] * r, v = ov[k] * r;
        faceOut[(2 * i) * n + k] = clamp(sm.cx[k] + u * c - v * s, POS_MIN, POS_MAX);
        faceOut[(2 * i + 1) * n + k] = clamp(sm.cy[k] + u * s + v * c, POS_MIN, POS_MAX);
      }
    }
    for (let k = a; k <= b; k++) {
      const fhV = Math.max(0, sm.fh[k]), fhPx = fhV * inp.srcLong / V_LONG;
      const g = base[k] * smoothstep(80, 112, fhV) * smoothstep(90, 140, fhPx) * (1 - smoothstep(45 * Math.PI / 180, 60 * Math.PI / 180, Math.abs(sm.yaw[k])));
      gateOut[k] = clamp(g, 0, 1);
      if (gateOut[k] > 0.5) covered++;
      ang[k] = sm.yaw[k]; ang[n + k] = sm.pitch[k]; ang[2 * n + k] = sm.roll[k];
      size[k] = Math.max(0, sm.iod[k]); size[n + k] = Math.max(0, sm.fh[k]);
    }
  }
  ch.faceGate = gateOut; ch.face = faceOut; ch.faceAngles = ang; ch.faceSize = size;
  return n ? covered / n : 0;
}

/* ─────────────── Corps ─────────────── */

const LIMB_IDX: readonly (readonly [number, number, number])[] = [
  [POSE.shL, POSE.elL, POSE.wrL], [POSE.shR, POSE.elR, POSE.wrR], [POSE.hpL, POSE.knL, POSE.anL], [POSE.hpR, POSE.knR, POSE.anR],
];

/** Distance du rayon C + dir·λ à une ligne [x à y0, y0, y1, pente] (PE lineHit), avec un poids doux
 *  près des bouts de la ligne et à l'angle rasant (aucun saut quand le corps bouge). */
function lineStop(m: number, edgeOut: number, minGap: number, cx: number, cy: number, dx: number, dy: number, lines: ArrayLike<number>): number {
  let out = m;
  for (let l = 0; l + 3 < lines.length; l += 4) {
    const x0 = lines[l], y0 = lines[l + 1], y1 = lines[l + 2], sl = lines[l + 3] || 0;
    const den = dx - sl * dy, wDen = smoothstep(0.3, 0.4, Math.abs(den));
    if (!wDen) continue;
    const dv = (x0 + sl * (cy - y0) - cx) / den, yy = cy + dy * dv;
    const w = wDen * smoothstep(-2, 2, yy - y0) * smoothstep(-2, 2, y1 - yy) * smoothstep(0, 2, dv - (edgeOut - 1));
    if (!w || !(dv < out)) continue;
    const stop = Math.max(edgeOut + minGap, dv - 2);
    if (stop < out) out = out + (stop - out) * w;
  }
  return out;
}

function runBody(inp: TemporalInput, ch: Partial<Record<FxaChannelId, Float32Array>>): number {
  const { ts, samples, shots, H } = inp, n = ts.length, still = !!inp.still;
  const C = {
    gate: new Float32Array(n), view: new Float32Array(7 * n), pose: new Float32Array(2 * POSE_N * n), poseVis: new Float32Array(POSE_N * n),
    axis: new Float32Array(4 * n), scaleT: new Float32Array(2 * n), angle: new Float32Array(n), twth: new Float32Array(2 * n),
    tor: new Float32Array(2 * TOR_N * 4 * n), torA: new Float32Array(2 * TOR_N * n), limb: new Float32Array(4 * LIMB_SAMPLES * 4 * n),
    head: new Float32Array(5 * n), ext: new Float32Array(2 * n),
  };
  const nan = (): Float64Array => new Float64Array(n).fill(NaN);
  const valid = new Float64Array(n);
  for (let k = 0; k < n; k++) valid[k] = samples[k].kin?.valid ? 1 : 0;
  let covered = 0;

  for (const { k0: a, k1: b } of shots) {
    /* ── Cinématique : repères, axe, échelle ── */
    const smLm = new Float64Array(2 * POSE_N * n);
    const x = nan(), y = nan(), w = new Float64Array(n), vis = new Float64Array(n), out = new Float64Array(n), outY = new Float64Array(n);
    for (let i = 0; i < POSE_N; i++) {
      for (let k = a; k <= b; k++) {
        const kn = samples[k].kin;
        if (!kn) { x[k] = y[k] = NaN; w[k] = 0; vis[k] = 0; continue; }
        x[k] = kn.lm[2 * i]; y[k] = kn.lm[2 * i + 1]; vis[k] = kn.vis[i]; w[k] = kn.presence * (kn.pres ? kn.pres[i] : 1) * kn.vis[i];
      }
      if (still) { out[a] = Number.isFinite(x[a]) ? x[a] : 0; outY[a] = Number.isFinite(y[a]) ? y[a] : 0; }
      else {
        // Validité commune à x et y : Hampel sur les deux.
        const w0 = new Float64Array(n);
        for (let k = a; k <= b; k++) w0[k] = w[k] >= 0.3 ? 1 : 0;
        const hx = hampel(x, ts, w0, HAMPEL_WIN, POS_FLOOR, a, b), hy = hampel(y, ts, w0, HAMPEL_WIN, POS_FLOOR, a, b);
        for (let k = a; k <= b; k++) w0[k] = hx[k] > 0 && hy[k] > 0 ? 1 : 0;
        smoothSeries(x, ts, w0, a, b, { sigma: 0.05, reflect: "odd", fallback: 0.2 }, out);
        smoothSeries(y, ts, w0, a, b, { sigma: 0.05, reflect: "odd", fallback: 0.2 }, outY);
        gaussSmooth(vis, ts, 0.10, { reflect: "even", a, b, out: vis });
      }
      for (let k = a; k <= b; k++) {
        smLm[(2 * i) * n + k] = out[k]; smLm[(2 * i + 1) * n + k] = outY[k];
        C.pose[(2 * i) * n + k] = clamp(out[k], POS_MIN, POS_MAX); C.pose[(2 * i + 1) * n + k] = clamp(outY[k], POS_MIN, POS_MAX);
        C.poseVis[i * n + k] = clamp(vis[k], 0, 1);
      }
    }
    const kv = (f: (kn: Kinematics) => number): Float64Array => {
      const o = nan();
      for (let k = a; k <= b; k++) { const kn = samples[k].kin; if (kn?.valid) o[k] = f(kn); }
      return o;
    };
    // Vues (scores continus → décisions).
    const sideS = kv((kn) => kn.side), backS = kv((kn) => kn.back);
    const hipS = nan(), legLs = nan(), legRs = nan(), openS = nan();
    for (let k = a; k <= b; k++) {
      const kn = samples[k].kin;
      if (!kn) continue;
      hipS[k] = kn.hipVis;
      if (kn.valid) { legLs[k] = kn.legL; legRs[k] = kn.legR; openS[k] = kn.openScore; }
    }
    let side: Float64Array, back: Float64Array, partial: Float64Array, legL: Float64Array, legR: Float64Array, open: Float64Array, sideBits: Uint8Array;
    if (still) {
      const kn = samples[a].kin;
      const one = (v: number): Float64Array => { const o = new Float64Array(n); o[a] = v; return o; };
      const isSide = kn?.valid ? kn.side < 0.5 : false;
      side = one(isSide ? 1 : 0);
      back = one(kn?.valid ? (kn.back < (isSide ? -0.08 : 0) ? 1 : 0) : 0);
      partial = one(kn?.partial ? 1 : 0);
      legL = one(kn?.valid ? kn.legL : 0); legR = one(kn?.valid ? kn.legR : 0);
      open = one(kn?.valid && kn.openScore >= 1.02 ? 1 : 0);
      sideBits = new Uint8Array(n); sideBits[a] = isSide ? 1 : 0;
    } else {
      const sd = decide(sideS, ts, a, b, { enter: 0.45, exit: 0.55, dir: "below", confirm: 0.1, dwell: 0.4 });
      side = sd.w; sideBits = sd.bits;
      back = decide(backS, ts, a, b, { enter: -0.06, exit: 0.02, dir: "below", confirm: 0.1, dwell: 0.4 }).w;
      partial = decide(hipS, ts, a, b, { enter: 0.3, exit: 0.5, dir: "below", confirm: 0.1, dwell: 0.3 }).w;
      legL = decide(legLs, ts, a, b, { enter: 0.5, exit: 0.5, dir: "above", confirm: 0.15, dwell: 0.3 }).w;
      legR = decide(legRs, ts, a, b, { enter: 0.5, exit: 0.5, dir: "above", confirm: 0.15, dwell: 0.3 }).w;
      open = decide(openS, ts, a, b, { enter: 1.02, exit: 0.99, dir: "above", confirm: 0.15, dwell: 0.3 }).w;
    }
    // Sens du regard : majorité par segment « de côté », le plus proche ailleurs, puis fondu.
    const facingRaw = new Float64Array(n);
    {
      const segs: { s: number; e: number; v: number }[] = [];
      let k = a;
      while (k <= b) {
        if (!sideBits[k]) { k++; continue; }
        let e = k;
        while (e + 1 <= b && sideBits[e + 1]) e++;
        let sum = 0;
        for (let j = k; j <= e; j++) sum += samples[j].kin?.valid ? samples[j].kin!.facing : 0;
        segs.push({ s: k, e, v: sum > 0 ? 1 : sum < 0 ? -1 : 0 });
        k = e + 1;
      }
      let all = 0;
      for (let j = a; j <= b; j++) all += samples[j].kin?.valid ? samples[j].kin!.facing : 0;
      const def = all > 0 ? 1 : all < 0 ? -1 : 0;
      for (let j = a; j <= b; j++) {
        let best = def, bd = Infinity;
        for (const sgm of segs) {
          const d = j < sgm.s ? ts[sgm.s] - ts[j] : j > sgm.e ? ts[j] - ts[sgm.e] : 0;
          if (d < bd) { bd = d; best = sgm.v; }
        }
        facingRaw[j] = best;
      }
    }
    const facing = still ? facingRaw : crossfade(facingRaw, ts, XFADE, a, b, new Float64Array(n));

    // Axe et échelle.
    const sx = kv((kn) => kn.S[0]), sy = kv((kn) => kn.S[1]), hx = kv((kn) => kn.Hc[0]), hy = kv((kn) => kn.Hc[1]);
    const T = kv((kn) => kn.T), sw = kv((kn) => kn.sw), ang = kv((kn) => kn.angle);
    // Angle déroulé sur les valeurs valides.
    { let prev = NaN; for (let k = a; k <= b; k++) { if (!Number.isFinite(ang[k])) continue; if (Number.isFinite(prev)) { while (ang[k] - prev > Math.PI) ang[k] -= 2 * Math.PI; while (ang[k] - prev < -Math.PI) ang[k] += 2 * Math.PI; } prev = ang[k]; } }
    const medT = medianValid(T, valid, a, b) || 0.3 * V_LONG;
    const sm = { sx: new Float64Array(n), sy: new Float64Array(n), hx: new Float64Array(n), hy: new Float64Array(n), hx4: new Float64Array(n), hy4: new Float64Array(n), T: new Float64Array(n), sw: new Float64Array(n), ang: new Float64Array(n), ang4: new Float64Array(n) };
    const kinLong = new Uint8Array(n);
    const ser = (xx: Arr, spec: SeriesSpec, o: Float64Array, lg?: Uint8Array): void => {
      if (still) { o[a] = Number.isFinite(xx[a]) ? xx[a] : 0; return; }
      smoothSeries(xx, ts, valid, a, b, spec, o, lg);
    };
    ser(sx, { sigma: 0.07, reflect: "odd", floor: POS_FLOOR }, sm.sx, kinLong);
    ser(sy, { sigma: 0.07, reflect: "odd", floor: POS_FLOOR }, sm.sy);
    ser(hx, { sigma: 0.07, reflect: "odd", floor: POS_FLOOR }, sm.hx);
    ser(hy, { sigma: 0.07, reflect: "odd", floor: POS_FLOOR }, sm.hy);
    ser(hx, { sigma: 0.4, reflect: "odd", floor: POS_FLOOR }, sm.hx4);
    ser(hy, { sigma: 0.4, reflect: "odd", floor: POS_FLOOR }, sm.hy4);
    ser(T, { sigma: 0.2, reflect: "odd", floor: REL_FLOOR * medT }, sm.T);
    ser(sw, { sigma: 0.2, reflect: "odd", floor: REL_FLOOR * medT }, sm.sw);
    ser(ang, { sigma: 0.10, reflect: "odd", floor: 0.02 }, sm.ang);
    ser(ang, { sigma: 0.4, reflect: "odd", floor: 0.02 }, sm.ang4);
    // Plan surtout « buste seul » : T et sw verrouillés sur la médiane du plan.
    let partialMost = 0;
    for (let k = a; k <= b; k++) if (partial[k] > 0.5) partialMost++;
    if (!still && partialMost > 0.7 * (b - a + 1)) {
      const mT = medianValid(T, valid, a, b), mS = medianValid(sw, valid, a, b);
      if (mT > 0) for (let k = a; k <= b; k++) { sm.T[k] = mT; sm.sw[k] = mS; }
    }
    for (let k = a; k <= b; k++) {
      const pw = clamp(partial[k], 0, 1);
      sm.hx[k] += (sm.hx4[k] - sm.hx[k]) * pw; sm.hy[k] += (sm.hy4[k] - sm.hy[k]) * pw;
      sm.ang[k] += (sm.ang4[k] - sm.ang[k]) * pw;
    }

    /* ── Formes (échantillons de forme) ── */
    const shapeIdx: number[] = [];
    for (let k = a; k <= b; k++) if (samples[k].shapeTried) shapeIdx.push(k);
    const m = shapeIdx.length;
    const sts = Float64Array.from(shapeIdx, (k) => ts[k]);
    const shapeOk = Float64Array.from(shapeIdx, (k) => (samples[k].shape && samples[k].kin?.valid ? 1 : 0));
    const allT = Float64Array.from(ts.subarray(a, b + 1));
    const torOut = new Float64Array(2 * TOR_N * 5 * (b - a + 1));            // [slice·5 + f][k − a] (e, g, o, a, m), relatifs ÷ T
    const shapeLongAll = new Uint8Array(n);
    // Résultats rééchantillonnés : relatifs (÷ T) pour le torse, ÷ longueur pour les membres.
    const limbRel = new Float64Array(4 * LIMB_SAMPLES * 4 * (b - a + 1));
    const headOut = new Float64Array(5 * (b - a + 1)), extOut = new Float64Array(2 * (b - a + 1)), twthOut = new Float64Array(2 * (b - a + 1));
    const rows = b - a + 1;
    const toAll = (src: Float64Array): Float64Array => (m === 1 ? new Float64Array(rows).fill(src[0]) : pchipResample(sts, src, allT));
    if (m > 0) {
      const sub = (f: (j: number) => number): Float64Array => Float64Array.from({ length: m }, (_, j) => f(j));
      const Traw = sub((j) => samples[shapeIdx[j]].kin?.T ?? medT);
      const one = (xx: Float64Array, ww: Float64Array, spec: SeriesSpec, longOut?: Uint8Array): Float64Array => {
        const o = new Float64Array(m);
        if (still || m === 1) { for (let j = 0; j < m; j++) o[j] = ww[j] > 0 && Number.isFinite(xx[j]) ? xx[j] : 0; return o; }
        smoothSeries(xx, sts, ww, 0, m - 1, spec, o, longOut);
        return o;
      };
      // Validité de la forme : trous longs → gate à 0 (mesure périmée).
      const sLong = new Uint8Array(m);
      if (!still && m > 1) {
        const g = fillGaps(new Float64Array(m), sts, shapeOk, MAX_GAP, 0, m - 1);
        for (let j = 0; j < m; j++) sLong[j] = g.long[j] || (g.empty ? 1 : 0);
      } else if (!shapeOk[0]) sLong[0] = 1;
      // Rééchantillonnage du « long » : un échantillon est périmé si son voisin de forme le plus proche l'est.
      for (let k = a; k <= b; k++) {
        let j = 0;
        while (j + 1 < m && sts[j + 1] <= ts[k]) j++;
        const jn = j + 1 < m && sts[j + 1] - ts[k] < ts[k] - sts[j] ? j + 1 : j;
        shapeLongAll[k] = sLong[jn] && sLong[j] ? 1 : 0;
      }
      // Tuple par tranche : bras contre le torse avec hystérésis (3 échantillons de forme), puis lissage.
      for (let c = 0; c < 2; c++) for (let i = 0; i < TOR_N; i++) {
        const s = c * TOR_N + i;
        const has = sub((j) => (samples[shapeIdx[j]].shape?.armHas[s] ? 1 : 0));
        const sel = new Uint8Array(m);
        if (still || m === 1) sel.set(has.map((v) => (v ? 1 : 0)));
        else schmitt(sub((j) => (shapeOk[j] ? has[j] : NaN)), { enter: 0.5, exit: 0.5, dir: "above", confirmIn: 3, confirmOut: 3 }, 0, m - 1, sel);
        // Valeurs choisies (÷ T brut) ; le tuple « bras » absent d'un échantillon est comblé dans le temps.
        const fields: Float64Array[] = [];
        for (let f = 0; f < 5; f++) {
          const free = sub((j) => { const sh = samples[shapeIdx[j]].shape; if (!sh) return NaN; const P = sh.free; return [P.e, P.g, P.o, P.a, P.m][f][s] / (f === 3 ? 1 : Traw[j]); });
          const arm = sub((j) => { const sh = samples[shapeIdx[j]].shape; if (!sh || !sh.armHas[s]) return NaN; const P = sh.arm; return [P.e, P.g, P.o, P.a, P.m][f][s] / (f === 3 ? 1 : Traw[j]); });
          const wa = sub((j) => (Number.isFinite(arm[j]) && shapeOk[j] ? 1 : 0));
          const armFilled = still || m === 1 ? arm : fillGaps(arm, sts, wa, MAX_GAP, 0, m - 1).x;
          fields.push(sub((j) => (sel[j] && Number.isFinite(armFilled[j]) ? armFilled[j] : free[j])));
        }
        // Hampel sur e/T (2 %), appliqué aux 5 champs de la tranche.
        const wsl = still || m === 1 ? shapeOk : hampel(fields[0], sts, shapeOk, HAMPEL_WIN, REL_FLOOR, 0, m - 1);
        const e = one(fields[0], wsl, { sigma: 0.12, reflect: "odd" });
        const g = one(fields[1], wsl, { sigma: 0.12, reflect: "odd" });
        const o = one(fields[2], wsl, { sigma: 0.12, reflect: "odd" });
        const aa = one(fields[3], wsl, { sigma: 0.10, reflect: "even", pre: { op: "max", win: 0.2 } });
        const mm = one(fields[4], wsl, { sigma: 0.08, reflect: "odd", pre: { op: "min", win: 0.3 } });
        const re = toAll(e), rg = toAll(g), ro = toAll(o), ra = toAll(aa), rm = toAll(mm);
        for (let r = 0; r < rows; r++) {
          const base = (s * 5) * rows;
          torOut[base + r] = re[r]; torOut[base + rows + r] = rg[r]; torOut[base + 2 * rows + r] = ro[r]; torOut[base + 3 * rows + r] = ra[r]; torOut[base + 4 * rows + r] = rm[r];
        }
      }
      // Membres : ÷ longueur du segment (mesure), trous longs → 0.
      for (let l = 0; l < 4; l++) for (let sgi = 0; sgi < 2; sgi++) {
        const P = LIMB_IDX[l][sgi], Q = LIMB_IDX[l][sgi + 1];
        const len = sub((j) => { const kn = samples[shapeIdx[j]].kin; return kn ? Math.hypot(kn.lm[2 * Q] - kn.lm[2 * P], kn.lm[2 * Q + 1] - kn.lm[2 * P + 1]) : 0; });
        for (let jj = 0; jj < LIMB_N; jj++) {
          const s = l * LIMB_SAMPLES + sgi * LIMB_N + jj;
          for (const [fe, fm, off] of [["a", "ma", 0], ["b", "mb", 1]] as const) {
            const ev = sub((j) => { const sh = samples[shapeIdx[j]].shape; return sh && len[j] > 0 ? sh.limb[fe][s] / len[j] : NaN; });
            const mv = sub((j) => { const sh = samples[shapeIdx[j]].shape; return sh && len[j] > 0 ? sh.limb[fm][s] / len[j] : NaN; });
            const wv = sub((j) => (Number.isFinite(ev[j]) && ev[j] > 0 && shapeOk[j] ? 1 : 0));
            const e = one(ev, wv, { sigma: 0.12, reflect: "odd", floor: REL_FLOOR, long: "zero" });
            const mm = one(mv, wv, { sigma: 0.08, reflect: "odd", pre: { op: "min", win: 0.3 }, long: "zero" });
            const re = toAll(e), rm = toAll(mm);
            for (let r = 0; r < rows; r++) {
              limbRel[((s * 4) + off) * rows + r] = Math.max(0, re[r]);
              limbRel[((s * 4) + off + 2) * rows + r] = Math.max(0, rm[r]);
            }
          }
        }
      }
      // Tête : centre et pivot 0.05 s, rayon 0.2 s (trous longs → 0).
      const hOk = sub((j) => (samples[shapeIdx[j]].shape?.head && shapeOk[j] ? 1 : 0));
      const hv = (f: (hd: NonNullable<Shape["head"]>) => number): Float64Array => sub((j) => { const hd = samples[shapeIdx[j]].shape?.head; return hd ? f(hd) : NaN; });
      const hc0 = toAll(one(hv((hd) => hd.c[0]), hOk, { sigma: 0.05, reflect: "odd", floor: POS_FLOOR }));
      const hc1 = toAll(one(hv((hd) => hd.c[1]), hOk, { sigma: 0.05, reflect: "odd", floor: POS_FLOOR }));
      const hr = toAll(one(hv((hd) => hd.r), hOk, { sigma: 0.2, reflect: "odd", long: "zero" }));
      const hp0 = toAll(one(hv((hd) => hd.p[0]), hOk, { sigma: 0.05, reflect: "odd", floor: POS_FLOOR }));
      const hp1 = toAll(one(hv((hd) => hd.p[1]), hOk, { sigma: 0.05, reflect: "odd", floor: POS_FLOOR }));
      // Étendue verticale : haut en érosion, bas en dilatation (± 0.5 s), puis 0.15 s.
      const top = toAll(one(sub((j) => samples[shapeIdx[j]].shape?.top ?? NaN), shapeOk, { sigma: 0.15, reflect: "odd", pre: { op: "min", win: 0.5 } }));
      const bot = toAll(one(sub((j) => samples[shapeIdx[j]].shape?.bot ?? NaN), shapeOk, { sigma: 0.15, reflect: "odd", pre: { op: "max", win: 0.5 } }));
      // Taille / hanches : verrouillées sur la médiane du plan si elles bougent peu, sinon médiane 9 + 0.15 s.
      const twthOne = (f: (sh: Shape) => number, def: number): Float64Array => {
        const v = sub((j) => { const sh = samples[shapeIdx[j]].shape; return sh && shapeOk[j] ? f(sh) : NaN; });
        const vals = Array.from(v).filter(Number.isFinite);
        if (!vals.length) return new Float64Array(rows).fill(def);
        const mean = vals.reduce((p, q) => p + q, 0) / vals.length, sd = Math.sqrt(vals.reduce((p, q) => p + (q - mean) * (q - mean), 0) / vals.length);
        if (still || m === 1 || sd < 0.05) return new Float64Array(rows).fill(medianValid(v, null, 0, m - 1));
        const g = fillGaps(v, sts, shapeOk, MAX_GAP, 0, m - 1).x;
        const md = medianFilter(g, 4, 0, m - 1);
        return toAll(gaussSmooth(md, sts, 0.15, { reflect: "odd", a: 0, b: m - 1 }));
      };
      const tw = twthOne((sh) => sh.tw, 0.66), th = twthOne((sh) => sh.th, 1.12);
      for (let r = 0; r < rows; r++) {
        headOut[r] = hc0[r]; headOut[rows + r] = hc1[r]; headOut[2 * rows + r] = Math.max(0, hr[r]); headOut[3 * rows + r] = hp0[r]; headOut[4 * rows + r] = hp1[r];
        extOut[r] = top[r]; extOut[rows + r] = bot[r]; twthOut[r] = tw[r]; twthOut[rows + r] = th[r];
      }
    } else for (let k = a; k <= b; k++) shapeLongAll[k] = 1;

    /* ── Gate du corps ── */
    const vb = new Uint8Array(n);
    for (let k = a; k <= b; k++) {
      const kn = samples[k].kin;
      vb[k] = kn && kn.valid && kn.presence >= 0.5 && kn.shVis >= 0.3 && !shapeLongAll[k] && !kinLong[k] ? 1 : 0;
    }
    const gate = new Float64Array(n);
    if (still) gate[a] = vb[a];
    else {
      const bits = new Uint8Array(n);
      const score = new Float64Array(n);
      for (let k = a; k <= b; k++) score[k] = vb[k];
      schmitt(score, { enter: 0.5, exit: 0.5, dir: "above", confirmIn: 3, confirmOut: 3 }, a, b, bits);
      dwellMerge(bits, ts, 0.3, a, b);
      closeGaps(bits, 5, a, b);
      // Rampe de 0.25 s (courbe de Hann intégrée) À L'INTÉRIEUR de la série valide.
      insideRamp(bits, ts, 0.125, a, b, gate);
    }

    /* ── Sortie du plan ── */
    const lines = inp.lines[shots.findIndex((s) => s.k0 === a)] ?? [];
    for (let k = a; k <= b; k++) {
      const r = k - a;
      C.gate[k] = clamp(gate[k], 0, 1);
      if (C.gate[k] > 0.5) covered++;
      const views = [side[k], back[k], (clamp(facing[k], -1, 1) + 1) / 2, partial[k], legL[k], legR[k], open[k]];
      for (let v = 0; v < 7; v++) C.view[v * n + k] = clamp(views[v], 0, 1);
      const S0 = clamp(sm.sx[k], POS_MIN, POS_MAX), S1 = clamp(sm.sy[k], POS_MIN, POS_MAX);
      const H0 = clamp(sm.hx[k], POS_MIN, POS_MAX), H1 = clamp(sm.hy[k], POS_MIN, POS_MAX);
      C.axis[k] = S0; C.axis[n + k] = S1; C.axis[2 * n + k] = H0; C.axis[3 * n + k] = H1;
      const Tk = Math.max(1, sm.T[k]);
      C.scaleT[k] = Tk; C.scaleT[n + k] = Math.max(0, sm.sw[k]);
      C.angle[k] = Math.atan2(Math.sin(sm.ang[k]), Math.cos(sm.ang[k]));
      C.twth[k] = twthOut[r] || 0.66; C.twth[n + k] = twthOut[rows + r] || 1.12;
      // Torse : remis à l'échelle lissée, marges ≥ e + 1 V, arrêtées avant les lignes du fond.
      const Tg = Math.max(1, Math.hypot(H0 - S0, H1 - S1));
      const ax = (H0 - S0) / Tg, ay = (H1 - S1) / Tg, px = ay, py = -ax;
      for (let c = 0; c < 2; c++) {
        const sd = c === 0 ? -1 : 1;
        for (let i = 0; i < TOR_N; i++) {
          const s = c * TOR_N + i, base = (s * 5) * rows;
          const e = Math.max(0, torOut[base + r] * Tk), g = Math.max(0, torOut[base + rows + r] * Tk), o = Math.max(0, torOut[base + 2 * rows + r] * Tk);
          let aa = clamp(torOut[base + 3 * rows + r], 0, 1);
          let mm = Math.max(torOut[base + 4 * rows + r] * Tk, e + 1);
          if (o < e) aa = 0;
          if (lines.length) {
            const t = TOR_T0 + i * TOR_DT;
            const edgeOut = aa > 0.02 ? Math.max(o, e) : e;
            mm = Math.max(e + 1, lineStop(mm, edgeOut, 1.5, S0 + ax * t * Tk, S1 + ay * t * Tk, px * sd, py * sd, lines));
          }
          const at = s * 4;
          C.tor[at * n + k] = e; C.tor[(at + 1) * n + k] = g; C.tor[(at + 2) * n + k] = o; C.tor[(at + 3) * n + k] = mm;
          C.torA[s * n + k] = aa;
        }
      }
      // Membres : remis à la longueur lissée du segment (repères lissés).
      for (let l = 0; l < 4; l++) for (let sgi = 0; sgi < 2; sgi++) {
        const P = LIMB_IDX[l][sgi], Q = LIMB_IDX[l][sgi + 1];
        const P0 = smLm[(2 * P) * n + k], P1 = smLm[(2 * P + 1) * n + k], Q0 = smLm[(2 * Q) * n + k], Q1 = smLm[(2 * Q + 1) * n + k];
        const len = Math.hypot(Q0 - P0, Q1 - P1);
        const nx = len > 0 ? (Q1 - P1) / len : 0, ny = len > 0 ? -(Q0 - P0) / len : 0;
        for (let jj = 0; jj < LIMB_N; jj++) {
          const s = l * LIMB_SAMPLES + sgi * LIMB_N + jj;
          let ea = limbRel[(s * 4) * rows + r] * len, eb = limbRel[(s * 4 + 1) * rows + r] * len;
          let ma = limbRel[(s * 4 + 2) * rows + r] * len, mb = limbRel[(s * 4 + 3) * rows + r] * len;
          if (!(ea > 0.05)) { ea = 0; ma = 0; } else ma = Math.max(ma, ea);
          if (!(eb > 0.05)) { eb = 0; mb = 0; } else mb = Math.max(mb, eb);
          if (lines.length && len > 0) {
            const fs = jj / (LIMB_N - 1), cx = P0 + (Q0 - P0) * fs, cy = P1 + (Q1 - P1) * fs;
            if (ea > 0) ma = Math.max(ea, lineStop(ma, ea, 2, cx, cy, nx, ny, lines));
            if (eb > 0) mb = Math.max(eb, lineStop(mb, eb, 2, cx, cy, -nx, -ny, lines));
          }
          const at = s * 4;
          C.limb[at * n + k] = ea; C.limb[(at + 1) * n + k] = eb; C.limb[(at + 2) * n + k] = ma; C.limb[(at + 3) * n + k] = mb;
        }
      }
      for (let d = 0; d < 5; d++) C.head[d * n + k] = d === 2 ? Math.max(0, headOut[d * rows + r]) : clamp(headOut[d * rows + r], POS_MIN, POS_MAX);
      C.ext[k] = clamp(extOut[r], 0, H); C.ext[n + k] = clamp(extOut[rows + r], 0, H);
    }
  }
  Object.assign(ch, C);
  return n ? covered / n : 0;
}

/** Canaux lissés de l'analyse (ts compris). */
export function runTemporal(inp: TemporalInput): TemporalOutput {
  const ch: Partial<Record<FxaChannelId, Float32Array>> = { ts: Float32Array.from(inp.ts) };
  const faceCoverage = runFace(inp, ch);
  const coverage = inp.level === "body" ? runBody(inp, ch) : 0;
  return { channels: ch, coverage, faceCoverage };
}
