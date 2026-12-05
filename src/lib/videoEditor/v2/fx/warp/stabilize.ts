// Retouch (fx) — stabilisation « verrou sur le sujet » (spec §11.5) : le visage (milieu
// des iris) ou le corps ((S + Hc)/2) suit un chemin lissé (smooth) ou fixe (lock), avec
// un zoom CONSTANT par (média, réglages) : jamais de bord noir sur un clip non recadré.
//
//   chemin, par plan (jamais à cheval sur une coupe) :
//     smooth : p = gaussienne pondérée par le gate, σ = 0.15 + 1.35·(force/100)² s, bords
//              prolongés par réflexion ponctuelle autour d'un ajustement linéaire local
//              (un panoramique continue, le premier échantillon n'est pas « épinglé ») ;
//     lock   : p = médiane pondérée par le gate sur le plan ;
//   correction Δ_k = gate_k·(c_k − p_k) ; rotation (option) ρ_k = gate·clamp(θ_k − θ̄_k, ±4°)
//   (θ = angle image de l'axe des iris ou du torse ; avec cette convention, ρ = θ − θ̄ ramène
//   l'angle de sortie sur θ̄) ;
//   sortie → source : S_k(v) = c_k + R(ρ_k)·(C + (v − C)/z + Δ_k − c_k), C = centre du cadre ;
//   z = plus petit zoom ≥ 1 qui garde les 4 coins de chaque image dans la source ; au-delà de
//   1 + maxZoom/100, Δ et ρ sont atténués d'un facteur k (20 pas de dichotomie) et z = ce plafond.
// Moins de 50 % d'échantillons avec gate > 0.5 → null (« Stabilization can't find the subject
// here. Try the other target. »). Pur et déterministe.

import { type ClipFx, type FxAnalysis, type FxClipPlan, type NRect, type StabMode, type StabPath, type StabTarget } from "../types";
import { clamp } from "../math/pchip";
import { mat3Identity } from "../math/mat3";
import { faceFrame } from "./faceops";
import { shotRanges } from "./guard";

export const STAB_ROT_MAX = (4 * Math.PI) / 180;
/** Message d'état quand le sujet n'est pas assez souvent trouvé (anglais, passé par t()). */
export const STAB_NO_SUBJECT = "Stabilization can't find the subject here. Try the other target.";

export interface StabParams { mode: StabMode; target: StabTarget; strength: number; maxZoom: number; rotation: boolean }

/** Réglages résolus (défauts de FX_RANGES : cible visage, force 50, zoom max 10 %, sans rotation) ;
 *  null si la stabilisation est coupée. */
export function stabParams(fx: ClipFx | null | undefined): StabParams | null {
  if (!fx || fx.on === false || !fx.stabilize) return null;
  const s = fx.stabilize, mode = s.mode ?? "off";
  if (mode !== "smooth" && mode !== "lock") return null;
  return {
    mode,
    target: s.target === "body" ? "body" : "face",
    strength: clamp(Number.isFinite(s.strength) ? s.strength! : 50, 0, 100),
    maxZoom: clamp(Number.isFinite(s.maxZoom) ? s.maxZoom! : 10, 0, 20),
    rotation: s.rotation === true,
  };
}

/** Point suivi, gate et angle par échantillon. */
export function trackSubject(an: FxAnalysis, target: StabTarget): { cx: Float64Array; cy: Float64Array; th: Float64Array; gate: Float64Array } {
  const n = an.n, cx = new Float64Array(n), cy = new Float64Array(n), th = new Float64Array(n), gate = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    cx[k] = NaN; cy[k] = NaN; th[k] = NaN;
    if (target === "face") {
      const f = an.face(k), F = faceFrame(f);
      if (f && F && Number.isFinite(f.gate)) { cx[k] = F.c[0]; cy[k] = F.c[1]; th[k] = F.roll; gate[k] = clamp(f.gate, 0, 1); }
    } else if (an.level === "body") {
      const b = an.body(k);
      if (b && Number.isFinite(b.gate)) {
        cx[k] = (b.S[0] + b.Hc[0]) / 2; cy[k] = (b.S[1] + b.Hc[1]) / 2;
        th[k] = Number.isFinite(b.angle) ? b.angle : Math.atan2(b.Hc[1] - b.S[1], b.Hc[0] - b.S[0]);
        gate[k] = clamp(b.gate, 0, 1);
      }
    }
    if (!Number.isFinite(cx[k] + cy[k] + th[k])) { cx[k] = NaN; gate[k] = 0; }
  }
  return { cx, cy, th, gate };
}

/** Remplit les trous (NaN) par la valeur valide la plus proche du même plan, sinon `def`. */
function holdFill(x: Float64Array, a: number, b: number, def: number): void {
  let last = NaN;
  for (let k = a; k <= b; k++) { if (Number.isFinite(x[k])) last = x[k]; else if (Number.isFinite(last)) x[k] = last; }
  let next = NaN;
  for (let k = b; k >= a; k--) { if (Number.isFinite(x[k])) next = x[k]; else x[k] = Number.isFinite(next) ? next : def; }
}

/** Déroule un angle (pas de saut de 2π) sur [a, b]. */
function unwrap(x: Float64Array, a: number, b: number): void {
  for (let k = a + 1; k <= b; k++) {
    let d = x[k] - x[k - 1];
    while (d > Math.PI) { x[k] -= 2 * Math.PI; d -= 2 * Math.PI; }
    while (d < -Math.PI) { x[k] += 2 * Math.PI; d += 2 * Math.PI; }
  }
}

/** Ajustement linéaire pondéré sur [a, b], valeur en `at`. */
function linFitAt(x: Float64Array, w: Float64Array, a: number, b: number, at: number): number {
  let sw = 0, st = 0, sx = 0, stt = 0, stx = 0;
  for (let k = a; k <= b; k++) {
    const wk = w[k] + 1e-6, t = k - at;
    sw += wk; st += wk * t; sx += wk * x[k]; stt += wk * t * t; stx += wk * t * x[k];
  }
  const den = sw * stt - st * st;
  if (Math.abs(den) < 1e-12) return sx / sw;
  const slope = (sw * stx - st * sx) / den;
  return (sx - slope * st) / sw;
}

/** Gaussienne pondérée (poids w = gate) sur le plan [a, b], bords par réflexion ponctuelle
 *  autour de l'ajustement linéaire local (la tendance continue au-delà du bord). */
export function gaussPath(x: Float64Array, w: Float64Array, a: number, b: number, sigma: number, out: Float64Array): void {
  const len = b - a + 1;
  if (len <= 0) return;
  if (!(sigma > 0) || len === 1) { for (let k = a; k <= b; k++) out[k] = x[k]; return; }
  const R = Math.ceil(3 * sigma), span = Math.min(len - 1, Math.max(2, Math.ceil(sigma)));
  const La = linFitAt(x, w, a, a + span, a), Lb = linFitAt(x, w, b - span, b, b);
  const ker = new Float64Array(R + 1);
  for (let j = 0; j <= R; j++) ker[j] = Math.exp(-(j * j) / (2 * sigma * sigma));
  for (let k = a; k <= b; k++) {
    let s = 0, ws = 0;
    for (let j = -R; j <= R; j++) {
      const idx = k + j;
      let val: number, wt: number;
      if (idx < a) { const m = Math.min(b, 2 * a - idx); val = 2 * La - x[m]; wt = w[m]; }
      else if (idx > b) { const m = Math.max(a, 2 * b - idx); val = 2 * Lb - x[m]; wt = w[m]; }
      else { val = x[idx]; wt = w[idx]; }
      const kw = ker[Math.abs(j)] * (wt + 1e-6);
      s += kw * val; ws += kw;
    }
    out[k] = s / ws;
  }
}

/** Médiane pondérée de x sur [a, b] (poids w). */
export function weightedMedian(x: Float64Array, w: Float64Array, a: number, b: number): number {
  const idx: number[] = [];
  let tot = 0;
  for (let k = a; k <= b; k++) { idx.push(k); tot += w[k] + 1e-9; }
  idx.sort((i, j) => x[i] - x[j] || i - j);
  let acc = 0;
  for (const i of idx) { acc += w[i] + 1e-9; if (acc >= tot / 2) return x[i]; }
  return x[idx[idx.length - 1]];
}

/** Zoom minimal (≥ 1) qui garde les 4 coins de chaque image dans [0,W]×[0,H] ; ∞ si impossible. */
export function minZoom(cx: ArrayLike<number>, cy: ArrayLike<number>, dx: ArrayLike<number>, dy: ArrayLike<number>, dth: ArrayLike<number>, kk: number, W: number, H: number): number {
  const Cx = W / 2, Cy = H / 2;
  let smax = 1;
  for (let k = 0; k < cx.length; k++) {
    const r = kk * dth[k], co = Math.cos(r), si = Math.sin(r);
    const wx = Cx + kk * dx[k] - cx[k], wy = Cy + kk * dy[k] - cy[k];
    const Ax = cx[k] + co * wx - si * wy, Ay = cy[k] + si * wx + co * wy;
    if (!(Ax >= 0 && Ax <= W && Ay >= 0 && Ay <= H)) return Infinity;
    for (const [vx, vy] of [[0, 0], [W, 0], [0, H], [W, H]]) {
      const ux = vx - Cx, uy = vy - Cy, Bx = co * ux - si * uy, By = si * ux + co * uy;
      if (Bx < 0) smax = Math.min(smax, Ax / -Bx); else if (Bx > 0) smax = Math.min(smax, (W - Ax) / Bx);
      if (By < 0) smax = Math.min(smax, Ay / -By); else if (By > 0) smax = Math.min(smax, (H - Ay) / By);
    }
  }
  return smax > 0 ? Math.max(1, 1 / smax) : Infinity;
}

/** Chemin de stabilisation du média pour ces réglages ; null si coupée, photo, ou sujet introuvable. */
export function computeStab(an: FxAnalysis, fx: ClipFx | null | undefined): StabPath | null {
  const P = stabParams(fx);
  const n = an.n;
  if (!P || n < 2 || !(an.header.rate > 0)) return null;
  const W = an.header.space.W, H = an.header.space.H;
  const tr = trackSubject(an, P.target);
  let good = 0;
  for (let k = 0; k < n; k++) if (tr.gate[k] > 0.5) good++;
  if (good < 0.5 * n) return null;
  const rate = an.header.rate;
  const sig = (0.15 + 1.35 * (P.strength / 100) ** 2) * rate;
  const pX = new Float64Array(n), pY = new Float64Array(n), pT = new Float64Array(n);
  for (const [a, b] of shotRanges(an.header.shots, n)) {
    holdFill(tr.cx, a, b, W / 2); holdFill(tr.cy, a, b, H / 2); holdFill(tr.th, a, b, Math.PI / 2);
    unwrap(tr.th, a, b);
    if (P.mode === "lock") {
      const mx = weightedMedian(tr.cx, tr.gate, a, b), my = weightedMedian(tr.cy, tr.gate, a, b), mt = weightedMedian(tr.th, tr.gate, a, b);
      for (let k = a; k <= b; k++) { pX[k] = mx; pY[k] = my; pT[k] = mt; }
    } else {
      gaussPath(tr.cx, tr.gate, a, b, sig, pX); gaussPath(tr.cy, tr.gate, a, b, sig, pY); gaussPath(tr.th, tr.gate, a, b, sig, pT);
    }
  }
  const dx = new Float32Array(n), dy = new Float32Array(n), dth = new Float32Array(n);
  const cxs = new Float32Array(n), cys = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const g = tr.gate[k];
    dx[k] = g * (tr.cx[k] - pX[k]); dy[k] = g * (tr.cy[k] - pY[k]);
    dth[k] = P.rotation ? g * clamp(tr.th[k] - pT[k], -STAB_ROT_MAX, STAB_ROT_MAX) : 0;
    cxs[k] = tr.cx[k]; cys[k] = tr.cy[k];
  }
  const zMax = 1 + P.maxZoom / 100;
  let kk = 1, z = minZoom(cxs, cys, dx, dy, dth, 1, W, H);
  if (!(z <= zMax)) {
    let lo = 0, hi = 1;
    for (let it = 0; it < 20; it++) {
      const mid = (lo + hi) / 2;
      if (minZoom(cxs, cys, dx, dy, dth, mid, W, H) <= zMax) lo = mid; else hi = mid;
    }
    kk = lo; z = zMax;
    for (let k = 0; k < n; k++) { dx[k] *= kk; dy[k] *= kk; dth[k] *= kk; }
  }
  return { target: P.target, zoom: z, k: kk, dx, dy, dth, cx: cxs, cy: cys };
}

/** Matrice uv → uv (mat3, colonnes) de l'image à frameTime : uv de sortie (région du calque)
 *  → V → S_k → uv de la source. Identité pour une photo ou sans chemin. dx/dy/dth du chemin
 *  sont déjà atténués par k. Les clips recadrés gardent le même z (centre = celui de la région). */
export function stabMatrix(plan: FxClipPlan | null | undefined, an: FxAnalysis | null | undefined, frameTime: number, region: NRect): Float32Array {
  const out = mat3Identity();
  const st = plan?.stab;
  if (!st || !an || !(an.header.rate > 0)) return out;
  const ref = an.sampleAt(frameTime);
  if (!ref) return out;
  const n = st.dx.length;
  const k0 = clamp(ref.k0, 0, n - 1), k1 = clamp(ref.k1, 0, n - 1), a = clamp(ref.a, 0, 1);
  const lerp = (x: Float32Array): number => x[k0] + (x[k1] - x[k0]) * a;
  const Dx = lerp(st.dx), Dy = lerp(st.dy), rho = lerp(st.dth), cx = lerp(st.cx), cy = lerp(st.cy);
  const W = an.header.space.W, H = an.header.space.H, z = st.zoom > 0 ? st.zoom : 1;
  const r = region && region.w > 0 && region.h > 0 ? region : { x: 0, y: 0, w: 1, h: 1 };
  const Cx = (r.x + r.w / 2) * W, Cy = (r.y + r.h / 2) * H;
  const co = Math.cos(rho), si = Math.sin(rho);
  // S(v) = (R/z)·v + t, t = c + R·(C − C/z + Δ − c).
  const wx = Cx - Cx / z + Dx - cx, wy = Cy - Cy / z + Dy - cy;
  const tx = cx + co * wx - si * wy, ty = cy + si * wx + co * wy;
  // uv → V → S → uv : linéaire diag(1/W, 1/H)·(R/z)·diag(W, H), translation t/(W, H).
  out[0] = co / z; out[1] = (si / z) * (W / H);
  out[3] = (-si / z) * (H / W); out[4] = co / z;
  out[6] = tx / W; out[7] = ty / H;
  return out;
}
