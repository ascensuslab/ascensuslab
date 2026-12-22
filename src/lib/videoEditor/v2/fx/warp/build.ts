// Retouch (fx) — produits d'un échantillon d'analyse : le champ composé (visage le plus
// intérieur, corps extérieur) et la table des lignes, gains compris (spec §11.4).
//
// Recherche du point de sortie q vers le point de la source p (ordre du shader, §10.4) :
//   s = (q.x, q.y + g_r·row(q.y))                           lignes (jambes, cou) : extérieures
//   p = s + g_b·D_b(s) + g_f·D_f(s + g_b·D_b(s))            corps, puis visage (en espace source)
// SampleProducts.field contient g_b·D_b ⊕ g_f·D_f sur la grille (uv : dx/W_v, dy/H_v),
// SampleProducts.row contient g_r·row ; les deux incluent déjà g_c.
// Les échantillons de la table sont en y = o/(ROW_N − 1)·H (convention du shader, uRowT).
//
// rawGains donne les bornes instantanées (aperçu avant que le plan soit prêt) ; le plan
// (plan.ts) les lisse dans le temps. Pur et déterministe : même Float32Array dans le
// Worker et sur le fil principal.

import { FIELD_RES_V, FOLD, FX_BODY_KEYS, type ClipFx, type FieldMetrics, type FxAnalysis, type FxBody, type FxFace, type SampleGains, type SampleProducts, stableStringify } from "../types";
import { fxGeoHash } from "../schema/needs";
import { Field } from "./field";
import { applyBody, FIELD_BODY_KEYS } from "./body";
import { legsRowMap } from "./legs";
import { applyFace, FACE_FIELD_KEYS } from "./faceops";
import { COMPOSITE_STEPS, compositeMetrics, compositeOk, fieldGainBound, rowGainBound, shotRanges } from "./guard";

/** Réglages de géométrie actifs d'un ClipFx (rien si la retouche est en pause). */
export interface GeoParams {
  body: FxBody | null;
  face: FxFace | null;
  /** Le champ du corps a du travail (curseurs hors jambes / cou). */
  bodyField: boolean;
  /** Jambes ou cou. */
  rows: boolean;
  faceField: boolean;
}
export function geoParams(fx: ClipFx | null | undefined): GeoParams {
  if (!fx || fx.on === false) return { body: null, face: null, bodyField: false, rows: false, faceField: false };
  const body = fx.body && FX_BODY_KEYS.some((k) => fx.body![k]) ? fx.body : null;
  const face = fx.face && FACE_FIELD_KEYS.some((k) => fx.face![k]) ? fx.face : null;
  return {
    body, face,
    bodyField: !!body && FIELD_BODY_KEYS.some((k) => body[k]),
    rows: !!body && !!(body.legs || body.neck),
    faceField: !!face,
  };
}

/** Échantillons des plans « au buste » d'une vidéo analysée (1) : sur la plupart du plan
 *  (pondéré par le gate), les hanches sont hors du cadre. Le cou plus long y prend sa place
 *  par le bas du cadre (legs.ts, neckRoom "below") : la tête ne monte ni ne descend avec la
 *  place, variable, qui reste au-dessus d'elle. Décidé PAR PLAN, jamais par image (la règle ne
 *  bascule pas au milieu d'un plan) ; une photo garde la règle de PE. Mémorisé par analyse. */
const CHEST_UP = new WeakMap<FxAnalysis, Uint8Array>();
export function chestUpSamples(an: FxAnalysis): Uint8Array {
  let m = CHEST_UP.get(an);
  if (m) return m;
  m = new Uint8Array(an.n);
  if (an.level === "body" && an.header.rate > 0) {
    for (const [a, b] of shotRanges(an.header.shots, an.n)) {
      let w = 0, p = 0;
      for (let k = a; k <= b; k++) {
        const s = an.body(k);
        const g = s && Number.isFinite(s.gate) ? Math.max(0, Math.min(1, s.gate)) : 0;
        if (!s || !(g > 0)) continue;
        w += g; p += g * Math.max(0, Math.min(1, s.views.partial));
      }
      if (w > 0 && p / w > 0.5) m.fill(1, a, b + 1);
    }
  }
  CHEST_UP.set(an, m);
  return m;
}

/** Champs bruts (gain 1) des trois groupes pour l'échantillon k. */
export interface RawGroups {
  W: number;
  H: number;
  gw: number;
  gh: number;
  cell: number;
  body: Field | null;
  face: Field | null;
  /** Table des lignes (fraction de H, centres « gpu »). */
  row: Float32Array | null;
}

/** Petit cache LRU des champs bruts (rawGains puis buildSample sur le même échantillon). */
const RAW_CACHE = new Map<string, RawGroups>();
const RAW_CACHE_MAX = 4;

function localGeoKey(fx: ClipFx, g: GeoParams): string {
  const body: Record<string, number> = {}, face: Record<string, number> = {};
  if (g.body) for (const k of [...FX_BODY_KEYS, "protect" as const]) { const x = g.body[k]; if (x) body[k] = x; }
  if (g.face) for (const k of FACE_FIELD_KEYS) { const x = g.face[k]; if (x) face[k] = x; }
  return stableStringify({ body, face, on: fx.on !== false });
}

/** Grille du champ pour l'espace de l'analyse. */
export function fieldGrid(an: FxAnalysis): { W: number; H: number; gw: number; gh: number; cell: number } {
  const W = an.header.space.W, H = an.header.space.H, L = Math.max(W, H), cell = L / FIELD_RES_V;
  return { W, H, cell, gw: Math.ceil(W / cell) + 1, gh: Math.ceil(H / cell) + 1 };
}

/** Champs bruts (sans gain) de l'échantillon k. */
export function rawGroups(an: FxAnalysis, k: number, fx: ClipFx): RawGroups {
  const g = geoParams(fx), grid = fieldGrid(an);
  const key = `${an.id}|${k}|${grid.W}x${grid.H}|${localGeoKey(fx, g)}`;
  const hit = RAW_CACHE.get(key);
  if (hit) { RAW_CACHE.delete(key); RAW_CACHE.set(key, hit); return hit; }
  let body: Field | null = null, face: Field | null = null, row: Float32Array | null = null;
  if ((g.bodyField || g.rows) && an.level === "body") {
    const snap = an.body(k);
    if (snap && snap.gate > 0) {
      if (g.bodyField) {
        const f = new Field(grid.W, grid.H, FIELD_RES_V);
        if (applyBody(f, g.body!, snap, { strength: 1.65 }) && f.used()) body = f.compact();
      }
      if (g.rows) row = legsRowMap(g.body!, snap, grid.W, grid.H, { centers: "gpu", neckRoom: chestUpSamples(an)[k] ? "below" : "pe" });
    }
  }
  if (g.faceField) {
    const fs = an.face(k);
    if (fs && fs.gate > 0) {
      const f = new Field(grid.W, grid.H, FIELD_RES_V);
      if (applyFace(f, g.face!, fs) && f.used()) face = f.compact();
    }
  }
  const raw: RawGroups = { ...grid, body, face, row };
  RAW_CACHE.set(key, raw);
  while (RAW_CACHE.size > RAW_CACHE_MAX) RAW_CACHE.delete(RAW_CACHE.keys().next().value as string);
  return raw;
}

/** Composé (V) des groupes bruts avec les gains effectifs (gc déjà multiplié). */
export function composeRaw(raw: RawGroups, gb: number, gf: number, gr: number): { dx: Float32Array | null; dy: Float32Array | null; row: Float32Array | null } {
  const { gw, gh, cell } = raw;
  const B = raw.body && gb > 0 ? raw.body : null, F = raw.face && gf > 0 ? raw.face : null;
  let dx: Float32Array | null = null, dy: Float32Array | null = null;
  if (B || F) {
    const n = gw * gh;
    dx = new Float32Array(n); dy = new Float32Array(n);
    const s = [0, 0];
    for (let j = 0; j < gh; j++) {
      for (let i = 0; i < gw; i++) {
        const k = j * gw + i;
        const bx = B ? gb * B.dx[k] : 0, by = B ? gb * B.dy[k] : 0;
        let fx = 0, fy = 0;
        if (F) {
          if (B) { F.sample(i * cell + bx, j * cell + by, s); fx = gf * s[0]; fy = gf * s[1]; }
          else { fx = gf * F.dx[k]; fy = gf * F.dy[k]; }
        }
        dx[k] = bx + fx; dy[k] = by + fy;
      }
    }
  }
  let row: Float32Array | null = null;
  if (raw.row && gr > 0) {
    row = new Float32Array(raw.row.length);
    for (let o = 0; o < row.length; o++) row[o] = raw.row[o] * gr;
  }
  return { dx, dy, row };
}

/** Arrondi float32 vers le bas (une borne ne doit jamais grandir en passant en float32). */
export function f32Down(x: number): number {
  const f = Math.fround(x);
  if (f <= x) return f;
  const b = new Float32Array([f]), u = new Uint32Array(b.buffer);
  if (f > 0) u[0] -= 1; else if (f < 0) u[0] += 1; else return f;
  return b[0];
}

/** Bornes instantanées des groupes de l'échantillon brut (sans le composé). */
export function groupBounds(raw: RawGroups): { body: number; face: number; rows: number } {
  return {
    body: raw.body ? f32Down(fieldGainBound(raw.body.dx, raw.body.dy, raw.gw, raw.gh, raw.cell, FOLD.detMinBody, FOLD.shearMaxBody)) : 1,
    face: raw.face ? f32Down(fieldGainBound(raw.face.dx, raw.face.dy, raw.gw, raw.gh, raw.cell, FOLD.detMinFace, FOLD.shearMaxFace)) : 1,
    rows: raw.row ? f32Down(rowGainBound(raw.row)) : 1,
  };
}

/** Métriques du composé pour des gains donnés (gc compris). */
export function compositeAt(raw: RawGroups, gb: number, gf: number, gr: number): FieldMetrics {
  const c = composeRaw(raw, gb, gf, gr);
  return compositeMetrics(c.dx, c.dy, c.row, raw.gw, raw.gh, raw.cell, raw.H);
}

/** Nombre de groupes qui bougent réellement avec ces gains. */
function activeGroups(raw: RawGroups, gb: number, gf: number, gr: number): number {
  return (raw.body && gb > 0 ? 1 : 0) + (raw.face && gf > 0 ? 1 : 0) + (raw.row && gr > 0 ? 1 : 0);
}

/** Gain composé g_c : la plus grande valeur de {1, 0.9, …, 0} qui tient les bornes du composé.
 *  Un seul groupe : ses propres bornes (plus strictes) suffisent, g_c = 1. `below` ne garde que
 *  les valeurs < below (re-vérification après l'enveloppe). */
export function compositeGain(raw: RawGroups, gb: number, gf: number, gr: number, below = Infinity): number {
  if (activeGroups(raw, gb, gf, gr) <= 1 && below > 1) return 1;
  for (const s of COMPOSITE_STEPS) {
    if (!(s < below)) continue;
    if (s === 0) return 0;
    if (compositeOk(compositeAt(raw, gb * s, gf * s, gr * s))) return s;
  }
  return 0;
}

/** Gains instantanés de l'échantillon k (aperçu en attendant le plan). */
export function rawGains(an: FxAnalysis, k: number, fx: ClipFx): SampleGains {
  const raw = rawGroups(an, k, fx), g = groupBounds(raw);
  return { body: g.body, rows: g.rows, face: g.face, composite: compositeGain(raw, g.body, g.face, g.rows) };
}

/** Clé des gains (cache de textures du moteur). */
export function gainsKey(g: SampleGains): string {
  return [g.body, g.rows, g.face, g.composite].map((x) => Math.round(x * 1e6)).join(":");
}

/** Produits de l'échantillon k avec ces gains (spec §11.4). */
export function buildSample(an: FxAnalysis, k: number, fx: ClipFx, gains: SampleGains): SampleProducts {
  const raw = rawGroups(an, k, fx);
  const gc = gains.composite;
  const c = composeRaw(raw, gains.body * gc, gains.face * gc, gains.rows * gc);
  const metrics = compositeMetrics(c.dx, c.dy, c.row, raw.gw, raw.gh, raw.cell, raw.H);
  let field: Float32Array | null = null;
  if (c.dx && c.dy) {
    let any = false;
    for (let i = 0; i < c.dx.length && !any; i++) if (c.dx[i] !== 0 || c.dy[i] !== 0) any = true;
    if (any) {
      field = new Float32Array(c.dx.length * 2);
      for (let i = 0; i < c.dx.length; i++) { field[2 * i] = c.dx[i] / raw.W; field[2 * i + 1] = c.dy[i] / raw.H; }
    }
  }
  return {
    analysisId: an.id,
    k,
    geoHash: fxGeoHash(fx),
    gainsKey: gainsKey(gains),
    gw: raw.gw,
    gh: raw.gh,
    field,
    row: c.row,
    gains: { body: gains.body, rows: gains.rows, face: gains.face, composite: gains.composite },
    metrics,
  };
}
