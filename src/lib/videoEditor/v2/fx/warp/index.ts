// Retouch (fx) — géométrie : point d'entrée (signatures figées, spec §2).
//   buildSample / rawGains   produits d'un échantillon (champ composé, lignes, gains, métriques)
//   computePlan / planKey    enveloppes anti-plis + stabilisation d'un (média, réglages)
//   stabMatrix               verrou sur le sujet + zoom constant (mat3 uv → uv, colonnes)
//   maskMotion               mouvement du sujet entre deux instants (recalage des masques)
//   fieldMetrics             det / cisaillement / déplacement d'un produit (banc, débogage)
// Pur TS, sans DOM : tourne dans le Worker et sur le fil principal avec les mêmes octets.

import { FIELD_RES_V, type FieldMetrics, type SampleProducts } from "../types";
import { compositeMetrics } from "./guard";

export { buildSample, rawGains, rawGroups, composeRaw, compositeAt, compositeGain, groupBounds, geoParams, gainsKey, fieldGrid } from "./build";
export type { GeoParams, RawGroups } from "./build";
export { computePlan, planKey, faceMedianV } from "./plan";
export { stabMatrix, computeStab, stabParams, trackSubject, minZoom, STAB_NO_SUBJECT, STAB_ROT_MAX } from "./stabilize";
export type { StabParams } from "./stabilize";
export { maskMotion, similarityFromPairs } from "./motion";
export { Field, falloff, gridMetrics } from "./field";
export { applyBody, FIELD_BODY_KEYS } from "./body";
export type { BodyOptions } from "./body";
export { legsRowMap, legsBand, rowAt } from "./legs";
export type { LegsOptions } from "./legs";
export { applyFace, faceFrame, FACE_FIELD_KEYS } from "./faceops";
export type { FaceFrame } from "./faceops";
export { detGainBound, fieldGainBound, rowGainBound, gainEnvelope, compositeMetrics, compositeOk, shotRanges, COMPOSITE_STEPS } from "./guard";

/** Métriques d'un produit (champ en uv, table en fraction de H, centres « gpu ») dans l'espace V
 *  {W, H} de l'analyse : jacobien composé (lignes puis champ) par différences avant sur la grille.
 *  Sert aussi aux points milieu (mélange linéaire de deux produits, comme le shader). */
export function fieldMetrics(p: Pick<SampleProducts, "gw" | "gh" | "field" | "row">, space: { W: number; H: number }): FieldMetrics {
  // Les produits sont toujours à FIELD_RES_V cellules sur le grand côté (pas = V_LONG/FIELD_RES_V).
  const { gw, gh } = p, W = space.W, H = space.H, cell = Math.max(W, H) / FIELD_RES_V;
  let dx: Float32Array | null = null, dy: Float32Array | null = null;
  if (p.field) {
    const n = gw * gh;
    dx = new Float32Array(n); dy = new Float32Array(n);
    for (let i = 0; i < n; i++) { dx[i] = p.field[2 * i] * W; dy[i] = p.field[2 * i + 1] * H; }
  }
  return compositeMetrics(dx, dy, p.row, gw, gh, cell, H);
}
