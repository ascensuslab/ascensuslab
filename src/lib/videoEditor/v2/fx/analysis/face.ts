// Retouch (fx) — mesure du visage d'un échantillon (spec §6.4 « Face ») : les 154 points
// FACE_IDX en V, lacet / tangage / roulis depuis la matrice de transformation de Face
// Landmarker, écart des iris (IOD) et hauteur du visage. Pur, sans DOM.
//
// Matrice : m[r][c] = data[c·4 + r] (colonne par colonne) ;
//   yaw = asin(clamp(−m[2][0])), pitch = atan2(m[2][1], m[2][2]), roll = atan2(m[1][0], m[0][0]).
// Sans matrice (modèle sans géométrie), repli géométrique : roulis = angle de la ligne des iris,
// lacet estimé par le décalage du bout du nez entre les joues.

import { FACE_IDX, FACE_LOOPS, FACE_N } from "../types";
import type { NormLm } from "./masks-cpu";

export interface RawFace {
  /** 2·FACE_N, ordre FACE_IDX, en V. */
  pts: Float32Array;
  yaw: number;
  pitch: number;
  roll: number;
  iod: number;
  faceH: number;
  /** Milieu des iris (V). */
  cx: number;
  cy: number;
  /** Angle géométrique (rad, repère image) de l'iris droit vers l'iris gauche. */
  axis: number;
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

function centroid(lms: readonly NormLm[], loop: readonly number[], W: number, H: number): [number, number] | null {
  let x = 0, y = 0;
  for (const m of loop) { const q = lms[m]; if (!q) return null; x += q.x; y += q.y; }
  return [x / loop.length * W, y / loop.length * H];
}

/** Angles depuis la matrice 4×4 de Face Landmarker (null si absente ou invalide). */
export function anglesFromMatrix(data: ArrayLike<number> | null | undefined): { yaw: number; pitch: number; roll: number } | null {
  if (!data || data.length < 16) return null;
  const m = (r: number, c: number): number => data[c * 4 + r];
  const yaw = Math.asin(clamp(-m(2, 0), -1, 1)), pitch = Math.atan2(m(2, 1), m(2, 2)), roll = Math.atan2(m(1, 0), m(0, 0));
  return Number.isFinite(yaw + pitch + roll) ? { yaw, pitch, roll } : null;
}

/** Visage mesuré en V depuis les 478 repères normalisés ; null si le maillage est incomplet. */
export function measureFace(lms: readonly NormLm[] | null | undefined, matrix: ArrayLike<number> | null | undefined, W: number, H: number): RawFace | null {
  if (!lms || lms.length < 478) return null;
  const pts = new Float32Array(2 * FACE_N);
  for (let i = 0; i < FACE_N; i++) {
    const q = lms[FACE_IDX[i]];
    if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.y)) return null;
    pts[2 * i] = q.x * W; pts[2 * i + 1] = q.y * H;
  }
  const r = centroid(lms, FACE_LOOPS.irisR, W, H), l = centroid(lms, FACE_LOOPS.irisL, W, H);
  if (!r || !l) return null;
  const iod = Math.hypot(l[0] - r[0], l[1] - r[1]);
  const p10 = lms[10], p152 = lms[152];
  const faceH = Math.hypot((p152.x - p10.x) * W, (p152.y - p10.y) * H);
  if (!(iod > 0.5) || !(faceH > 0.5)) return null;
  const axis = Math.atan2(l[1] - r[1], l[0] - r[0]);
  let ang = anglesFromMatrix(matrix);
  if (!ang) {
    // Repli : lacet par la position du nez (P1) entre les bords du visage (P234 / P454), roulis des iris.
    const a = lms[234], b = lms[454], nose = lms[1];
    const ax = a.x * W, bx = b.x * W, half = Math.abs(bx - ax) / 2 || 1;
    const off = (nose.x * W - (ax + bx) / 2) / half;
    ang = { yaw: Math.asin(clamp(off, -1, 1)), pitch: 0, roll: axis };
  }
  return { pts, yaw: ang.yaw, pitch: ang.pitch, roll: ang.roll, iod, faceH, cx: (r[0] + l[0]) / 2, cy: (r[1] + l[1]) / 2, axis };
}
