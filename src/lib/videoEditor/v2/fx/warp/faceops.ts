// Retouch (fx) — remodelage du visage (spec §11.3) : 7 opérations sur le champ du
// visage, depuis un FaceSnapshot (V, lissé), toutes à l'échelle de l'écart des iris
// (IOD) pour que l'effet soit le même qu'on soit près ou loin de la caméra.
//
// Repère du visage : c = milieu des deux centres d'iris ; u = vecteur unitaire de
// l'iris droit vers l'iris gauche (roulis) ; v = perpendiculaire tournée vers le
// menton (P152). Coordonnées locales (qu, qv) = ((q − c)·u, (q − c)·v)/IOD.
// Côté lointain (visage tourné) : att(q) = 1 − 0.6·clamp(|yaw|/45°, 0, 1) du côté où
// pointe le nez, en douceur de part et d'autre de la ligne médiane. Le côté est lu
// sur le bout du nez (P1) plutôt que sur le signe du lacet : même résultat, sans
// dépendre de la convention de signe de la matrice MediaPipe.
// Toute intensité est × faceGate. Ordre : yeux, nez, lèvres, menton, front, largeur,
// mâchoire, chacun composé par `apply` (le suivant est extérieur au précédent).
// Sens des curseurs (« + ») : visage plus fin, mâchoire plus fine, menton plus long,
// yeux plus grands, nez plus fin, lèvres plus pleines, front plus petit.

import { FACE_IDX, FACE_LOOPS, JAW_MESH, type FaceSnapshot, type FxFace, type FxFaceKey } from "../types";
import { clamp, ramp } from "../math/pchip";
import { type Field, falloff } from "./field";

/** Position d'un indice MediaPipe dans FACE_IDX (table construite une fois, pure). */
const SLOT = new Map<number, number>();
FACE_IDX.forEach((m, i) => { if (!SLOT.has(m)) SLOT.set(m, i); });

export const FACE_FIELD_KEYS: readonly FxFaceKey[] = ["width", "jaw", "chin", "eyes", "nose", "lips", "forehead"];

/** Repère du visage d'un instantané : centre, axes, IOD, atténuation du côté lointain. */
export interface FaceFrame {
  c: [number, number];
  u: [number, number];
  v: [number, number];
  iod: number;
  irisR: [number, number];
  irisL: [number, number];
  /** Angle (rad, repère image V) de u : roulis géométrique. */
  roll: number;
  /** Atténuation du côté lointain au point q (V). */
  att(qx: number, qy: number): number;
  /** Point d'indice MediaPipe (V). */
  pt(mesh: number): [number, number];
}

function centroid(snap: FaceSnapshot, loop: readonly number[]): [number, number] {
  let x = 0, y = 0;
  for (const m of loop) { const s = SLOT.get(m)!; x += snap.pts[2 * s]; y += snap.pts[2 * s + 1]; }
  return [x / loop.length, y / loop.length];
}

/** Repère du visage, ou null si les iris manquent. */
export function faceFrame(snap: FaceSnapshot | null): FaceFrame | null {
  if (!snap || !snap.pts || snap.pts.length < 2 * FACE_IDX.length) return null;
  const irisR = centroid(snap, FACE_LOOPS.irisR), irisL = centroid(snap, FACE_LOOPS.irisL);
  const ex = irisL[0] - irisR[0], ey = irisL[1] - irisR[1], d = Math.hypot(ex, ey);
  if (!(d > 1e-6) || !Number.isFinite(d)) return null;
  const iod = snap.iod > 0 ? snap.iod : d;
  const u: [number, number] = [ex / d, ey / d];
  const c: [number, number] = [(irisR[0] + irisL[0]) / 2, (irisR[1] + irisL[1]) / 2];
  const pt = (mesh: number): [number, number] => { const s = SLOT.get(mesh)!; return [snap.pts[2 * s], snap.pts[2 * s + 1]]; };
  const chin = pt(152);
  let v: [number, number] = [-u[1], u[0]];
  if ((chin[0] - c[0]) * v[0] + (chin[1] - c[1]) * v[1] < 0) v = [-v[0], -v[1]];
  // Côté lointain : celui vers lequel pointe le nez (son bout dépasse de la ligne médiane).
  const nose = pt(1);
  const qn = ((nose[0] - c[0]) * u[0] + (nose[1] - c[1]) * u[1]) / iod;
  const sgn = clamp(qn / 0.08, -1, 1);
  const Y = 0.6 * clamp(Math.abs(snap.yaw || 0) / (Math.PI / 4), 0, 1);
  const att = (qx: number, qy: number): number => {
    if (!Y || !sgn) return 1;
    const qu = ((qx - c[0]) * u[0] + (qy - c[1]) * u[1]) / iod;
    return 1 - Y * (Math.max(sgn, 0) * ramp(qu, 0, 0.15) + Math.max(-sgn, 0) * ramp(-qu, 0, 0.15));
  };
  return { c, u, v, iod, irisR, irisL, roll: Math.atan2(u[1], u[0]), att, pt };
}

/** Poussée d'un contour (points p_i, mouvements voulus m_i, poids ω_i) :
 *    o(q) = −att(q) · E(q) · M(q),  M = Σ ω_i·m_i·f_i / Σ ω_i·f_i  (moyenne de Shepard, f_i sur 2r),
 *    E = (1 − (d/r)²)², d = distance douce (soft-min, τ = 0.08·IOD) au contour.
 *  La spec écrit la RBF normalisée Σ −m_i·f_i / max(1, Σ f_i) : avec des points serrés (21 sur la
 *  mâchoire) Σf reste > 1 presque jusqu'au bord du rayon puis s'effondre, et le fond juste à côté
 *  est étiré d'un coup (det ≈ 0.41 à ±100, le garde-fou coupait alors tout le visage). Ici le même
 *  mouvement sur le contour décroît sur TOUT le rayon r : det ≥ 0.83 à ±100, même sens, même portée. */
function contourPush(field: Field, P: [number, number][], M: [number, number][], Wt: number[], r: number, iod: number, att?: (qx: number, qy: number) => number): void {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, mx = 0;
  for (let i = 0; i < P.length; i++) {
    x0 = Math.min(x0, P[i][0]); x1 = Math.max(x1, P[i][0]); y0 = Math.min(y0, P[i][1]); y1 = Math.max(y1, P[i][1]);
    mx = Math.max(mx, Math.hypot(M[i][0], M[i][1]));
  }
  if (!(mx > 1e-6) || !(r > 0)) return;
  const tau = 0.08 * iod, R2 = 2 * r, D = new Float64Array(P.length);
  field.apply(x0 - r, y0 - r, x1 + r, y1 + r, mx, (qx, qy, o) => {
    let dmin = Infinity;
    for (let i = 0; i < P.length; i++) { D[i] = Math.hypot(qx - P[i][0], qy - P[i][1]); if (D[i] < dmin) dmin = D[i]; }
    if (dmin >= r + 3 * tau + 1) return false;
    let se = 0, sx = 0, sy = 0, sf = 0;
    for (let i = 0; i < P.length; i++) {
      se += Math.exp(-(D[i] - dmin) / tau);
      const f = falloff(D[i] / R2) * Wt[i];
      if (!f) continue;
      sx += M[i][0] * f; sy += M[i][1] * f; sf += f;
    }
    if (!sf) return false;
    const d = Math.max(0, dmin - tau * Math.log(se)), E = falloff(d / r);
    if (!E) return false;
    const k = (att ? att(qx, qy) : 1) * E / sf;
    o[0] = -sx * k; o[1] = -sy * k; return true;
  });
}

/** Curseurs du visage → opérations sur `field` (V). Renvoie true si une opération a tourné. */
export function applyFace(field: Field, face: FxFace | undefined, snap: FaceSnapshot | null): boolean {
  if (!face || !snap || !FACE_FIELD_KEYS.some((k) => face[k])) return false;
  const gate = clamp(Number.isFinite(snap.gate) ? snap.gate : 0, 0, 1);
  if (!(gate > 0)) return false;
  const F = faceFrame(snap);
  if (!F) return false;
  const { c, u, v, iod, att, pt } = F;
  const w = (k: FxFaceKey): number => clamp(face[k] || 0, -100, 100) / 100 * gate;
  const dist = (a: number, b: number): number => { const p = pt(a), q = pt(b); return Math.hypot(p[0] - q[0], p[1] - q[1]); };
  let ran = false;

  // Yeux : échelle autour de chaque iris, r = 1.1 × largeur de l'œil, un peu plus en hauteur (×1.15).
  const we = w("eyes");
  if (we) {
    const a = we * (we > 0 ? 0.08 : 0.06);
    for (const [ctr, wid] of [[F.irisR, dist(33, 133)], [F.irisL, dist(362, 263)]] as [[number, number], number][]) {
      const r = 1.1 * wid, k = att(ctr[0], ctr[1]);
      field.scale2(ctr, u, r, r, a * k, 1.15 * a * k);
    }
    ran = true;
  }
  // Nez : échelle le long de u seulement autour de P4 (+ = plus fin).
  const wn = w("nose");
  if (wn) { field.scale2(pt(4), u, 0.75 * iod, 0.75 * iod, -0.1 * wn, 0, att); ran = true; }
  // Lèvres : échelle anisotrope autour du milieu de la bouche (+ = plus pleines).
  const wl = w("lips");
  if (wl) {
    const m13 = pt(13), m14 = pt(14), mc: [number, number] = [(m13[0] + m14[0]) / 2, (m13[1] + m14[1]) / 2];
    const ru = 0.8 * dist(61, 291), rv = Math.max(1.1 * dist(0, 17), 0.35 * iod);
    field.scale2(mc, u, ru, rv, 0.03 * wl, 0.08 * wl * 1.3, att);
    ran = true;
  }
  // Menton : les points du bas du menton descendent le long de v (+ = plus long), r = 0.7 IOD.
  const wc = w("chin");
  if (wc) {
    const ids = [148, 152, 377, 149, 176, 400, 378], mv = 0.06 * iod * wc;
    contourPush(field, ids.map(pt), ids.map(() => [v[0] * mv, v[1] * mv] as [number, number]), ids.map(() => 1), 0.7 * iod, iod, att);
    ran = true;
  }
  // Front : la zone de P10 descend vers les sourcils (+ = plus petit).
  const wf = w("forehead");
  if (wf) {
    const p10 = pt(10), mv = 0.05 * iod * wf;
    contourPush(field, [p10], [[v[0] * mv, v[1] * mv]], [1], 1.2 * iod, iod, att);
    ran = true;
  }
  // Largeur : resserrement vers la ligne médiane le long de u, dans l'ellipse
  // (qu/1.25)² + ((qv − 0.9)/1.5)² < 1 (+ = plus fin).
  const ww = w("width");
  if (ww) {
    const cw: [number, number] = [c[0] + v[0] * 0.9 * iod, c[1] + v[1] * 0.9 * iod];
    field.scale2(cw, u, 1.25 * iod, 1.5 * iod, -ww * (ww > 0 ? 0.08 : 0.06), 0, att);
    ran = true;
  }
  // Mâchoire : les 21 points du contour poussés vers la ligne médiane (+ = plus fine), r = 0.9 IOD,
  // le menton (152) pesant 0.3.
  const wj = w("jaw");
  if (wj) {
    const P = JAW_MESH.map(pt);
    const M = P.map((p): [number, number] => {
      const qu = (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1], k = -qu * 0.1 * wj * att(p[0], p[1]);
      return [u[0] * k, u[1] * k];
    });
    contourPush(field, P, M, JAW_MESH.map((m) => (m === 152 ? 0.3 : 1)), 0.9 * iod, iod);
    ran = true;
  }
  return ran;
}
