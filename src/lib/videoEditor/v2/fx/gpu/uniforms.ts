// Retouch (fx) — réglages d'un clip → valeurs des uniformes des shaders (fonction pure).
//
// packUniforms(fx, ctx) traduit un ClipFx (n'importe quelle forme : lu en canonique
// « lenient ») en nombres prêts à envoyer, avec les formules exactes de la spec §10.4 à
// §10.9. Un fx neutre donne des uniformes « identité » (toutes les passes coupées, matrice
// de balance = I, multiplicateur d'exposition = 1…). Les paramètres qui dépendent de la
// géométrie de la requête (région, champ, stabilisation) sont posés par le pipeline.
// Les rayons de la peau (σ1..σ3) et les noyaux de flou (CPU) vivent ici aussi : la même
// fonction sert à l'aperçu et à l'export, seules les tailles changent.
// Pur, sans DOM.

import { FX_CALIBRATION, HUE_BANDS, mulberry32, stableStringify, type Affine2x3, type ClipFx, type GrainCadence, type GrainResponse } from "../types";
import { readFx } from "../schema/normalize";
import { resolvePart } from "../schema/needs";
import { bradfordWB, buildCurveLut, contrastK, linearToSrgb, srgbToLinear, type M3, type ToneParams, type Vec3 } from "./color-ref";
import { GRAIN_RESPONSE_CURVES, grainCellPx, grainFrameIndex } from "./grain-tile";

/** Contexte d'une image (tailles et temps) pour les uniformes qui en dépendent. */
export interface UniformCtx {
  /** Taille de traitement (px). */
  out: { w: number; h: number };
  /** Cadre de destination et passage px de sortie → px du cadre. */
  frame: { w: number; h: number; toFrame: Affine2x3 };
  /** Temps de la timeline (s) : graines du grain et des fuites de lumière. */
  timelineTime: number;
  /** Hauteur du visage en px de sortie (null = pas de visage connu). */
  faceHOut?: number | null;
}

export interface SkinUniforms {
  /** Une passe de peau (pyramide + composite) est nécessaire. */
  composite: boolean;
  /** Finitions (éclat, brillance, dents, yeux, cernes) actives. */
  finish: boolean;
  kMid: number; kCon: number; kEvY: number; kEvC: number; keep: number;
  glow: number; brighten: number; shine: number; teeth: number; eyes: number; circles: number;
  tone: number; warmth: number;
  /** σ des trois bandes, px de sortie. */
  sigma: [number, number, number];
}

export interface FxUniforms {
  /** Au moins une passe visible (sinon l'appelant ne rend rien). */
  active: boolean;
  /** Indice d'image du grain (graine du pavage et du tramage). */
  fi: number;
  /** Graine du tramage TPDF : fi quand le grain est actif, sinon fixe. */
  ditherSeed: number;
  frame: {
    F: [number, number];
    /** px de sortie → px du cadre, mat3 par colonnes. */
    toFrame: Float32Array;
    /** Inverse de la partie linéaire (px du cadre → px de sortie), mat2 par colonnes. */
    toFrameInvLin: Float32Array;
    /** min(F)/1080. */
    uF: number;
    /** px de sortie par px d'un cadre de 1080. */
    uOut: number;
  };
  warp: {
    /** dn = denoise/100 (0 = pas de débruitage). */
    denoise: number;
    sigmaY: number;
    sigmaC: number;
    /** S (masque de peau) utile à une passe suivante. */
    skinMask: boolean;
  };
  skin: SkinUniforms;
  clarity: { on: boolean; cl: number; ps: number; sigmaB: number };
  color: {
    on: boolean;
    expMul: number;
    /** Balance des blancs (mat3 par colonnes) ou null (identité). */
    wb: Float32Array | null;
    tone: ToneParams | null;
    ok: {
      on: boolean;
      /** 8 bandes × (décalage de teinte en degrés, s/100, l/100, 0). */
      hsl: Float32Array | null;
      saturation: number;
      vibrance: number;
      splitSh: [number, number];
      splitHi: [number, number];
      balance: number;
    };
  };
  /** Table 256 × RGBA des courbes, ou null. */
  curves: Float32Array | null;
  lut: { id: string; mix: number } | null;
  fade: number;
  vignette: { on: boolean; amt: number; lo: number; round: number; aspect: number };
  detail: { sharpen: number; spacing: number; ps: number };
  bloom: { on: boolean; amount: number; th: number; knee: number; levels: number };
  halation: { on: boolean; amount: number };
  aberration: { on: boolean; k: number };
  leak: { on: boolean; amount: number; c1: [number, number]; c2: [number, number]; col1: Vec3; col2: Vec3 };
  grain: {
    on: boolean;
    sigma: number;
    chroma: number;
    rough: number;
    cell: number;
    response: Float32Array;
  };
}

const clampN = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

/** Les trois σ de la peau (px de sortie) d'après la hauteur du visage, sinon les valeurs « sans visage ». */
export function skinSigmas(faceHOut: number | null | undefined, uOut: number): [number, number, number] {
  const u = Math.max(1e-3, uOut);
  if (faceHOut && faceHOut > 0 && Number.isFinite(faceHOut)) {
    return [
      clampN(0.006 * faceHOut, 0.8 * u, 3 * u),
      clampN(0.035 * faceHOut, 3 * u, 14 * u),
      clampN(0.1 * faceHOut, 10 * u, 40 * u),
    ];
  }
  return [1.2 * u, 6 * u, 24 * u];
}

/** HSV (degrés, 0..1, 0..1) → RGB gamma. */
export function hsvToRgb(hDeg: number, s: number, v: number): Vec3 {
  const h = ((hDeg % 360) + 360) % 360 / 60;
  const i = Math.floor(h), f = h - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  switch (i % 6) {
    case 0: return [v, t, p];
    case 1: return [q, v, p];
    case 2: return [p, v, t];
    case 3: return [p, q, v];
    case 4: return [t, p, v];
    default: return [v, p, q];
  }
}

/** Phases des fuites de lumière : s_i = mulberry32(seed·7 + i)()·2π, i = 1..5. */
export function leakPhases(seed: number): number[] {
  const out: number[] = [];
  for (let i = 1; i <= 5; i++) out.push(mulberry32((Math.max(0, Math.round(seed)) * 7 + i) >>> 0)() * 2 * Math.PI);
  return out;
}

/** Centres et pulsation des deux taches de lumière à l'instant t (repère du cadre normalisé). */
export function leakState(t: number, speed: number, seed: number): { c1: [number, number]; c2: [number, number]; pulse: number } {
  const w = 0.2 + (2 * speed) / 100;
  const [s1, s2, s3, s4, s5] = leakPhases(seed);
  const tt = Number.isFinite(t) ? t : 0;
  return {
    c1: [0.15 + 0.1 * Math.sin(0.21 * w * tt + s1), 0.2 + 0.15 * Math.sin(0.17 * w * tt + s2)],
    c2: [0.9 + 0.08 * Math.sin(0.13 * w * tt + s3), 0.75 + 0.1 * Math.cos(0.19 * w * tt + s4)],
    pulse: 0.6 + 0.4 * Math.sin(0.5 * w * tt + s5),
  };
}

/** mat3 (colonnes) d'un affine setTransform. */
function affineToMat3(m: Affine2x3): Float32Array {
  return new Float32Array([m[0], m[1], 0, m[2], m[3], 0, m[4], m[5], 1]);
}

function f32(m: M3): Float32Array {
  return new Float32Array(m);
}

/** Tables de courbes déjà construites (mêmes points → même table ; pur et déterministe). */
const CURVE_MEMO = new Map<string, Float32Array | null>();
function curveTable(curves: unknown): Float32Array | null {
  if (!curves || typeof curves !== "object") return null;
  const key = stableStringify(curves);
  if (CURVE_MEMO.has(key)) return CURVE_MEMO.get(key)!;
  const t = buildCurveLut(curves as Parameters<typeof buildCurveLut>[0]);
  CURVE_MEMO.set(key, t);
  while (CURVE_MEMO.size > 16) CURVE_MEMO.delete(CURVE_MEMO.keys().next().value as string);
  return t;
}

export function packUniforms(fxRaw: ClipFx | null | undefined, ctx: UniformCtx): FxUniforms {
  const fx = readFx({ fx: fxRaw });
  const on = !!fx && fx.on !== false;
  const sk = resolvePart("skin", on ? fx!.skin : undefined);
  const co = resolvePart("color", on ? fx!.color : undefined);
  const lutP = on ? resolvePart("lut", fx!.lut) : null;
  const gr = resolvePart("grain", on ? fx!.grain : undefined);
  const fi = resolvePart("film", on ? fx!.film : undefined);
  const de = resolvePart("detail", on ? fx!.detail : undefined);

  const F: [number, number] = [Math.max(1, ctx.frame.w), Math.max(1, ctx.frame.h)];
  const tf = ctx.frame.toFrame;
  const det = tf[0] * tf[3] - tf[1] * tf[2];
  const scale = Math.sqrt(Math.abs(det)) || 1;
  const uF = Math.min(F[0], F[1]) / 1080;
  const uOut = uF / scale;
  const invLin = Math.abs(det) > 1e-12 ? new Float32Array([tf[3] / det, -tf[1] / det, -tf[2] / det, tf[0] / det]) : new Float32Array([1, 0, 0, 1]);

  // Peau (§10.6).
  const smooth = sk.smooth / 100;
  const kMid = 0.9 * (1 - (1 - smooth) ** 1.6);
  const kCon = (0.45 * sk.conceal) / 100;
  const kEvY = (0.35 * sk.even) / 100, kEvC = (0.8 * sk.even) / 100;
  const composite = kMid > 0 || kCon > 0 || kEvY > 0 || sk.shine > 0 || sk.circles > 0;
  const finish = sk.glow !== 0 || sk.brighten > 0 || sk.shine > 0 || sk.teeth > 0 || sk.eyes > 0 || sk.circles > 0 || sk.tone !== 0 || sk.warmth !== 0;
  const skin: SkinUniforms = {
    composite, finish, kMid, kCon, kEvY, kEvC, keep: sk.texture / 100,
    glow: sk.glow / 100, brighten: sk.brighten / 100, shine: sk.shine / 100,
    teeth: sk.teeth / 100, eyes: sk.eyes / 100, circles: sk.circles / 100,
    tone: sk.tone / 100, warmth: sk.warmth / 100,
    sigma: skinSigmas(ctx.faceHOut ?? null, uOut),
  };

  // Détail (§10.4 débruitage, §10.7 clarté, §10.8 CAS).
  const dn = de.denoise / 100;
  const sigmaY = 0.01 + (0.06 - 0.01) * dn;
  const ps = de.protectSkin === false ? 0 : 1;
  const clarityOn = de.clarity !== 0;
  const sharpen = de.sharpen / 100;

  // Couleur (§10.7).
  const expMul = 2 ** (co.exposure / 50);
  const wb = co.temperature || co.tint ? f32(bradfordWB(co.temperature, co.tint)) : null;
  const toneOn = !!(co.contrast || co.highlights || co.shadows || co.whites || co.blacks);
  const tone: ToneParams | null = toneOn
    ? { contrast: contrastK(co.contrast), highlights: co.highlights / 100, shadows: co.shadows / 100, whites: co.whites / 100, blacks: co.blacks / 100 }
    : null;
  let hsl: Float32Array | null = null;
  for (let i = 0; i < HUE_BANDS.length; i++) {
    const b = co.hsl[HUE_BANDS[i]];
    if (b.h || b.s || b.l) {
      hsl ??= new Float32Array(32);
      hsl[i * 4] = b.h * 0.3;
      hsl[i * 4 + 1] = b.s / 100;
      hsl[i * 4 + 2] = b.l / 100;
    }
  }
  const sp = co.split;
  const tintVec = (hueDeg: number, amt: number): [number, number] => {
    const k = (0.06 * amt) / 100, a = (hueDeg * Math.PI) / 180;
    return amt > 0 ? [k * Math.cos(a), k * Math.sin(a)] : [0, 0];
  };
  const splitSh = tintVec(sp.shadowHue, sp.shadowSat), splitHi = tintVec(sp.highlightHue, sp.highlightSat);
  const splitOn = sp.shadowSat > 0 || sp.highlightSat > 0;
  const okOn = !!hsl || co.saturation !== 0 || co.vibrance !== 0 || splitOn;
  const colorOn = expMul !== 1 || !!wb || toneOn || okOn;
  const curves = curveTable(co.curves);

  const lut = lutP && lutP.intensity > 0 ? { id: lutP.id, mix: lutP.intensity / 100 } : null;

  // Pellicule (§10.7, §10.8).
  const vigAmt = fi.vignette / 100;
  const bloomOn = fi.bloom > 0;
  const th = 0.5 + (0.45 * fi.bloomThreshold) / 100;
  const leakOn = fi.leak > 0;
  const ls = leakState(ctx.timelineTime, fi.leakSpeed, fi.leakSeed);
  const lin = (c: Vec3): Vec3 => [srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2])];

  // Grain (§10.9).
  const grainOn = gr.amount > 0;
  const cadence = (gr.cadence || 30) as GrainCadence;
  const fiIdx = grainFrameIndex(ctx.timelineTime, cadence);
  const resp = GRAIN_RESPONSE_CURVES[(gr.response as GrainResponse) in GRAIN_RESPONSE_CURVES ? (gr.response as GrainResponse) : "film"];

  const u: FxUniforms = {
    active: false,
    fi: fiIdx,
    ditherSeed: grainOn ? fiIdx : 0,
    frame: { F, toFrame: affineToMat3(tf), toFrameInvLin: invLin, uF, uOut },
    warp: { denoise: dn, sigmaY, sigmaC: 2 * sigmaY, skinMask: composite || finish || (ps > 0 && (sharpen > 0 || clarityOn)) || (okOn && co.vibrance !== 0) },
    skin,
    clarity: { on: clarityOn, cl: de.clarity / 100, ps, sigmaB: 0.02 * Math.min(ctx.out.w, ctx.out.h) },
    color: {
      on: colorOn,
      expMul,
      wb,
      tone,
      ok: { on: okOn, hsl, saturation: co.saturation / 100, vibrance: co.vibrance / 100, splitSh, splitHi, balance: sp.balance / 100 },
    },
    curves,
    lut,
    fade: fi.fade / 100,
    vignette: { on: vigAmt !== 0, amt: vigAmt, lo: 1 - (0.9 * fi.vignetteFeather) / 100 - 0.05, round: fi.vignetteRoundness / 100, aspect: F[0] / F[1] },
    detail: { sharpen, spacing: Math.max(1, Math.round(uOut)), ps },
    bloom: { on: bloomOn, amount: (fi.bloom / 100) * 0.8, th, knee: 0.5 * th, levels: 3 + (3 * fi.bloomRadius) / 100 },
    halation: { on: fi.halation > 0, amount: (fi.halation / 100) * 1.2 },
    aberration: { on: fi.aberration > 0, k: (fi.aberration / 100) * 0.006 },
    leak: {
      on: leakOn,
      amount: ((0.55 * fi.leak) / 100) * ls.pulse,
      c1: ls.c1,
      c2: ls.c2,
      col1: lin(hsvToRgb(fi.leakHue - 20, 0.85, 1)),
      col2: lin(hsvToRgb(fi.leakHue + 20, 0.85, 1)),
    },
    grain: {
      on: grainOn,
      sigma: (FX_CALIBRATION.grainGain * gr.amount) / 100,
      chroma: (FX_CALIBRATION.grainChroma * gr.color) / 100,
      rough: gr.roughness / 100,
      cell: Math.max(1e-3, grainCellPx(gr.size, Math.min(F[0], F[1]))),
      response: new Float32Array(resp),
    },
  };
  u.active = on && (dn > 0 || composite || finish || clarityOn || colorOn || !!curves || !!lut || u.fade > 0 || u.vignette.on || sharpen > 0 || bloomOn || u.halation.on || u.aberration.on || leakOn || grainOn);
  return u;
}

/* ─────────────── Noyaux de flou (CPU) et choix des niveaux de la pyramide ─────────────── */

/** Noyau séparable à 9 lectures bilinéaires (centre + 4 paires par côté, ±8 texels) :
 *  décalages (texels) et poids, somme = 1. */
export function blurTaps(sigma: number): { off: Float32Array; w: Float32Array } {
  const s = Math.max(1e-3, sigma);
  const g = new Float64Array(9);
  let tot = 0;
  for (let k = 0; k <= 8; k++) { g[k] = Math.exp(-(k * k) / (2 * s * s)); tot += k ? 2 * g[k] : g[k]; }
  for (let k = 0; k <= 8; k++) g[k] /= tot;
  const off = new Float32Array(5), w = new Float32Array(5);
  off[0] = 0; w[0] = g[0];
  for (let i = 1; i <= 4; i++) {
    const k1 = 2 * i - 1, k2 = 2 * i, ww = g[k1] + g[k2];
    w[i] = ww;
    off[i] = ww > 1e-12 ? (k1 * g[k1] + k2 * g[k2]) / ww : k1;
  }
  return { off, w };
}

/** Niveau de pyramide (0 = pleine résolution) et σ résiduel (texels du niveau) pour un flou σ (px).
 *  Niveau = le plus profond où σ/2^l reste ≥ 1.5 texel (au plus maxLevel) ; la variance déjà
 *  apportée par les réductions 2×2 (0.25·4^j px² par niveau j) est retranchée. */
export function pyramidLevel(sigmaPx: number, maxLevel = 5): { level: number; sigma: number } {
  const s = Math.max(0, sigmaPx);
  let l = 0;
  while (l < maxLevel && s / 2 ** (l + 1) >= 1.5) l++;
  let acc = 0;
  for (let j = 0; j < l; j++) acc += 0.25 * 4 ** j;
  return { level: l, sigma: Math.max(0.35, Math.sqrt(Math.max(0, s * s - acc)) / 2 ** l) };
}

/** Taille d'un niveau (arrondi supérieur à chaque réduction). */
export function levelSize(w: number, h: number, level: number): { w: number; h: number } {
  let a = w, b = h;
  for (let i = 0; i < level; i++) { a = Math.max(1, Math.ceil(a / 2)); b = Math.max(1, Math.ceil(b / 2)); }
  return { w: a, h: b };
}

/** Facteur de gamma d'une valeur linéaire (export du miroir, pour les tests). */
export const toGamma = linearToSrgb;
