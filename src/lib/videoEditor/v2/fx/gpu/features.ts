// Retouch (fx) — géométrie de l'atlas des traits du visage (spec §10.5).
//
// Depuis un FaceSnapshot (V, lissé) : triangles à tracer dans l'atlas carré 256², par canal
//   R exclusion  : yeux ×1.18, sourcils ×1.10, lèvres (contour extérieur) ×1.06, narines
//                  (deux ellipses de 16 segments, rayon 0.08·IOD, en mid(98,129), mid(327,358))
//   G dents      : contour intérieur des lèvres
//   B sous l'œil : bande entre l'arc de la paupière inférieure (les 8 points du contour sous
//                  le centre de l'œil, selon l'axe « bas » du visage) et ce même arc + 0.22·IOD
//   A yeux       : les deux yeux, sans dilatation
// Chaque polygone est un éventail depuis son centroïde ; la dilatation est une homothétie
// autour du centroïde. L'atlas couvre la boîte du contour du visage ×1.5, rendue carrée
// (en V), en uv du média ; flou σ = 0.03·IOD (px d'atlas, au moins 1).
// Fonction pure de (instantané, espace) : même atlas en aperçu et à l'export.

import { FACE_IDX, FACE_LOOPS, FEATURE_ATLAS_SIZE, type FaceSnapshot, type NRect } from "../types";

const SLOT = new Map<number, number>();
FACE_IDX.forEach((m, i) => { if (!SLOT.has(m)) SLOT.set(m, i); });

export const FEATURE_DILATE = { eyes: 1.18, brows: 1.1, lips: 1.06 } as const;
export const NOSTRIL_RADIUS_IOD = 0.08;
export const UNDER_EYE_DEPTH_IOD = 0.22;
export const FACE_BOX_SCALE = 1.5;

export interface FeatureGeometry {
  /** Boîte de l'atlas en uv du média (uFaceBox). */
  box: NRect;
  /** Triangles en coordonnées d'atlas (0..1, ligne 0 en haut), x,y × 3 par triangle, par canal R, G, B, A. */
  tris: [Float32Array, Float32Array, Float32Array, Float32Array];
  /** σ du flou, px d'atlas. */
  blurPx: number;
  /** Valeur tracée (porte du visage : l'atlas s'efface avec elle). */
  gate: number;
}

type P = [number, number];

function pt(snap: FaceSnapshot, mesh: number): P {
  const s = SLOT.get(mesh)!;
  return [snap.pts[2 * s], snap.pts[2 * s + 1]];
}
function loopPts(snap: FaceSnapshot, loop: readonly number[]): P[] {
  return loop.map((m) => pt(snap, m));
}
function centroid(ps: readonly P[]): P {
  let x = 0, y = 0;
  for (const p of ps) { x += p[0]; y += p[1]; }
  return [x / ps.length, y / ps.length];
}
/** Points triés par angle autour du centroïde (anneau simple pour l'éventail). */
function ring(ps: readonly P[]): P[] {
  const c = centroid(ps);
  return ps
    .map((p, i) => ({ p, i, a: Math.atan2(p[1] - c[1], p[0] - c[0]) }))
    .sort((u, v) => u.a - v.a || u.i - v.i)
    .map((o) => o.p);
}
function dilate(ps: readonly P[], k: number): P[] {
  const c = centroid(ps);
  return ps.map((p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]);
}
function ellipse(c: P, r: number, n = 16): P[] {
  const out: P[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  }
  return out;
}
const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Repère minimal du visage : IOD, axe « bas » (vers le menton), axe u (iris droit → gauche). */
function frameOf(snap: FaceSnapshot): { iod: number; u: P; v: P } | null {
  const ir = centroid(loopPts(snap, FACE_LOOPS.irisR)), il = centroid(loopPts(snap, FACE_LOOPS.irisL));
  const ex = il[0] - ir[0], ey = il[1] - ir[1], d = Math.hypot(ex, ey);
  if (!(d > 1e-6) || !Number.isFinite(d)) return null;
  const u: P = [ex / d, ey / d];
  let v: P = [-u[1], u[0]];
  const c = mid(ir, il), chin = pt(snap, 152);
  if ((chin[0] - c[0]) * v[0] + (chin[1] - c[1]) * v[1] < 0) v = [-v[0], -v[1]];
  return { iod: snap.iod > 0 ? snap.iod : d, u, v };
}

/** Arc de la paupière inférieure : 8 points du contour sous le centre, ordonnés selon u. */
export function lowerLidArc(eye: readonly P[], u: P, v: P): P[] {
  const c = centroid(eye);
  return eye
    .map((p, i) => ({ p, i, d: (p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1], s: (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1] }))
    .sort((a, b) => b.d - a.d || a.i - b.i)
    .slice(0, 8)
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((o) => o.p);
}

/** Géométrie de l'atlas, ou null si le visage manque (porte nulle, iris absents). */
export function featureGeometry(snap: FaceSnapshot | null, space: { W: number; H: number }): FeatureGeometry | null {
  if (!snap || !snap.pts || snap.pts.length < 2 * FACE_IDX.length || !(snap.gate > 0)) return null;
  const fr = frameOf(snap);
  if (!fr) return null;
  const oval = loopPts(snap, FACE_LOOPS.oval);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of oval) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (!(x1 > x0 && y1 > y0)) return null;
  const side = FACE_BOX_SCALE * Math.max(x1 - x0, y1 - y0);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const bx = cx - side / 2, by = cy - side / 2;
  const box: NRect = { x: bx / space.W, y: by / space.H, w: side / space.W, h: side / space.H };
  const toAtlas = (p: P): P => [(p[0] - bx) / side, (p[1] - by) / side];

  const fan = (out: number[], ps: readonly P[]): void => {
    const r = ring(ps), c = centroid(r);
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      for (const q of [c, a, b]) { const t = toAtlas(q); out.push(t[0], t[1]); }
    }
  };
  const R: number[] = [], G: number[] = [], B: number[] = [], A: number[] = [];
  const eyeR = loopPts(snap, FACE_LOOPS.eyeR), eyeL = loopPts(snap, FACE_LOOPS.eyeL);
  fan(R, dilate(eyeR, FEATURE_DILATE.eyes));
  fan(R, dilate(eyeL, FEATURE_DILATE.eyes));
  fan(R, dilate(loopPts(snap, FACE_LOOPS.browR), FEATURE_DILATE.brows));
  fan(R, dilate(loopPts(snap, FACE_LOOPS.browL), FEATURE_DILATE.brows));
  fan(R, dilate(loopPts(snap, FACE_LOOPS.lipsOuter), FEATURE_DILATE.lips));
  const rn = NOSTRIL_RADIUS_IOD * fr.iod;
  fan(R, ellipse(mid(pt(snap, 98), pt(snap, 129)), rn));
  fan(R, ellipse(mid(pt(snap, 327), pt(snap, 358)), rn));
  fan(G, loopPts(snap, FACE_LOOPS.lipsInner));
  const depth = UNDER_EYE_DEPTH_IOD * fr.iod;
  for (const eye of [eyeR, eyeL]) {
    const arc = lowerLidArc(eye, fr.u, fr.v);
    const low = arc.map((p): P => [p[0] + fr.v[0] * depth, p[1] + fr.v[1] * depth]);
    for (let i = 0; i + 1 < arc.length; i++) {
      for (const q of [arc[i], arc[i + 1], low[i], arc[i + 1], low[i + 1], low[i]]) { const t = toAtlas(q); B.push(t[0], t[1]); }
    }
  }
  fan(A, eyeR);
  fan(A, eyeL);
  const blurPx = Math.max(1, ((0.03 * fr.iod) / side) * FEATURE_ATLAS_SIZE);
  return {
    box,
    tris: [new Float32Array(R), new Float32Array(G), new Float32Array(B), new Float32Array(A)],
    blurPx,
    gate: Math.max(0, Math.min(1, snap.gate)),
  };
}
