// Éditeur vidéo v2 — Retouch (fx) : CARTES et PUCES (préréglages en un geste).
//
// Carte (onglet Presets) : remplace CHAQUE partie qu'elle définit par ses valeurs,
// sans jamais toucher aux autres parties (« Film 35 » après « Snatched » garde le
// corps) ; repère `preset` = son id. Retaper une carte active retire ses parties.
// Puce (onglets) : fixe les clés de son `scope` ; une clé du scope absente des
// valeurs revient à son défaut ; les autres clés de la partie ne bougent pas.
// Retaper une puce active remet son scope au défaut.
// Valeurs exactes de la spec §4 (préréglages du corps = éditeur photo × 0,8, plus
// doux en mouvement). Module pur.
import {
  FX_BODY_KEYS,
  FX_FACE_KEYS,
  stableStringify,
  type ClipFx,
  type FxAnalysisLevel,
  type FxBody,
  type FxColor,
  type FxDetail,
  type FxFace,
  type FxFilm,
  type FxGrain,
  type FxLut,
  type FxPart,
  type FxSkin,
  type FxStabilize,
} from "../types";
import { normalizeFx, readFx } from "./normalize";
import type { CurvePresetId } from "./ranges";

/** Valeurs d'une partie, par nom de partie. */
export interface FxPartValues {
  body: FxBody; face: FxFace; skin: FxSkin; color: FxColor; lut: FxLut;
  grain: FxGrain; film: FxFilm; detail: FxDetail; stabilize: FxStabilize;
}

export interface FxCard {
  readonly id: string;
  /** Libellé anglais (t() dans l'interface). */
  readonly label: string;
  readonly parts: Readonly<Partial<FxPartValues>>;
  /** Analyse nécessaire pour voir tout l'effet (vignette d'aperçu → icône). */
  readonly needs?: FxAnalysisLevel;
}

export interface FxChip<P extends FxPart = FxPart> {
  readonly id: string;
  readonly label: string;
  readonly part: P;
  /** Clés de la partie que la puce fixe (absentes des valeurs = défaut). */
  readonly scope: readonly string[];
  readonly values: Readonly<FxPartValues[P]>;
}

type Opts = { still?: boolean };
type Obj = Record<string, unknown>;

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as object)) deepFreeze(v);
  }
  return o;
}
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// ── Cartes (§4.2, dans cet ordre) ───────────────────────────────────────

export const RETOUCH_PRESET_IDS = [
  "natural-glow", "soft-skin", "fresh-face", "snatched", "curvy", "slim", "v-face",
  "clean-crisp", "film-35", "film-16", "super-8", "dreamy", "steady", "pro-reel",
] as const;
export type RetouchPresetId = (typeof RETOUCH_PRESET_IDS)[number];

export const RETOUCH_PRESETS: readonly (FxCard & { readonly id: RetouchPresetId })[] = deepFreeze([
  {
    id: "natural-glow", label: "Natural glow",
    parts: { skin: { smooth: 30, texture: 70, even: 15, conceal: 10, glow: 12, brighten: 6 }, color: { vibrance: 8 }, detail: { sharpen: 12 } },
  },
  {
    id: "soft-skin", label: "Soft skin",
    parts: { skin: { smooth: 48, texture: 55, even: 30, conceal: 25, brighten: 10, shine: 25 }, detail: { denoise: 15 } },
  },
  {
    id: "fresh-face", label: "Fresh face",
    parts: { skin: { smooth: 20, texture: 70, teeth: 30, eyes: 30, circles: 35 } },
  },
  {
    id: "snatched", label: "Snatched", needs: "body",
    parts: { body: { waist: 24, hips: 12, thighs: 10, arms: 10, legs: 16 } },
  },
  {
    id: "curvy", label: "Curvy", needs: "body",
    parts: { body: { waist: 34, hips: 34, breasts: 22, legs: 10 } },
  },
  {
    id: "slim", label: "Slim", needs: "body",
    parts: { body: { waist: 26, hips: -10, belly: 22, thighs: 22, arms: 22, shoulders: 6, legs: 18 } },
  },
  {
    id: "v-face", label: "V-face", needs: "face",
    parts: { face: { width: 18, jaw: 25, chin: 8, eyes: 8 } },
  },
  {
    id: "clean-crisp", label: "Clean & crisp",
    parts: { detail: { denoise: 25, sharpen: 35, clarity: 15 }, color: { vibrance: 10, contrast: 6 } },
  },
  {
    id: "film-35", label: "Film 35",
    parts: {
      grain: { amount: 30, size: 35, roughness: 45, color: 12, response: "film", cadence: 24 },
      film: { fade: 12, halation: 25, vignette: 15, vignetteFeather: 60 },
      color: { contrast: 8, saturation: -8 },
    },
  },
  {
    id: "film-16", label: "Film 16",
    parts: {
      grain: { amount: 26, size: 45, roughness: 45, color: 8, cadence: 24 },
      film: { fade: 18, halation: 30, vignette: 22 },
      color: { contrast: 10, saturation: -12, temperature: 6 },
    },
  },
  {
    id: "super-8", label: "Super 8",
    parts: {
      grain: { amount: 32, size: 65, roughness: 55, color: 10, response: "shadows", cadence: 18 },
      film: { fade: 24, halation: 35, aberration: 20, vignette: 32, leak: 25, leakHue: 28 },
      color: { temperature: 15, contrast: 12, saturation: -14 },
    },
  },
  {
    id: "dreamy", label: "Dreamy",
    parts: { film: { bloom: 35, bloomRadius: 60, bloomThreshold: 60, halation: 15, fade: 10 }, skin: { smooth: 35, texture: 60, glow: 25 } },
  },
  {
    // Cible visage par défaut : l'analyse rapide du visage suffit.
    id: "steady", label: "Steady", needs: "face",
    parts: { stabilize: { mode: "smooth", strength: 60, maxZoom: 8 } },
  },
  {
    // « Pro Reels » : toujours au pluriel (règle d'Adam).
    id: "pro-reel", label: "Pro Reels", needs: "body",
    parts: {
      skin: { smooth: 28, texture: 70, even: 15, conceal: 10, glow: 8 },
      body: { waist: 18, hips: 8, legs: 12 },
      detail: { denoise: 15, sharpen: 18 },
      grain: { amount: 18, size: 30, roughness: 45, color: 10, cadence: 24 },
      stabilize: { mode: "smooth", strength: 40, maxZoom: 6 },
    },
  },
]);

// ── Puces (§4.3) ────────────────────────────────────────────────────────

const BODY_SCOPE: readonly string[] = FX_BODY_KEYS;
const FACE_SCOPE: readonly string[] = FX_FACE_KEYS;
const SKIN_LOOK_SCOPE = ["smooth", "conceal", "glow", "brighten", "texture", "even", "look"] as const;
const COLOR_CHIP_SCOPE = ["exposure", "temperature", "tint", "contrast", "highlights", "shadows", "whites", "blacks", "vibrance", "saturation", "split"] as const;
const GRAIN_SCOPE = ["amount", "size", "roughness", "color", "response", "cadence"] as const;
const STAB_SCOPE = ["mode", "target", "strength", "maxZoom", "rotation"] as const;

export const BODY_CHIPS: readonly FxChip<"body">[] = deepFreeze([
  { id: "natural", label: "Natural", part: "body", scope: BODY_SCOPE, values: { waist: 26, hips: 13, thighs: 11, arms: 11, legs: 18 } },
  { id: "curvy", label: "Curvy", part: "body", scope: BODY_SCOPE, values: { waist: 36, hips: 36, breasts: 24, legs: 12 } },
  { id: "slim", label: "Slim", part: "body", scope: BODY_SCOPE, values: { waist: 28, hips: -12, belly: 24, thighs: 24, arms: 24, shoulders: 8, legs: 20 } },
]);

export const FACE_CHIPS: readonly FxChip<"face">[] = deepFreeze([
  { id: "natural", label: "Natural", part: "face", scope: FACE_SCOPE, values: { width: 12, jaw: 8, eyes: 8, nose: 8 } },
  { id: "v-line", label: "V-line", part: "face", scope: FACE_SCOPE, values: { width: 20, jaw: 30, chin: 8 } },
  { id: "doll", label: "Doll", part: "face", scope: FACE_SCOPE, values: { eyes: 25, nose: 18, lips: 15, width: 12 } },
  { id: "soft", label: "Soft", part: "face", scope: FACE_SCOPE, values: { width: 8, eyes: 6, lips: 8 } },
]);

/** Looks de peau : fixent aussi le repère `look`. */
export const SKIN_LOOKS: readonly FxChip<"skin">[] = deepFreeze([
  { id: "natural", label: "Natural", part: "skin", scope: SKIN_LOOK_SCOPE, values: { smooth: 30, conceal: 13, glow: 9, brighten: 5, texture: 70, even: 10, look: "natural" } },
  { id: "creamy", label: "Creamy", part: "skin", scope: SKIN_LOOK_SCOPE, values: { smooth: 49, conceal: 30, glow: 0, brighten: 10, texture: 50, even: 25, look: "creamy" } },
  { id: "dewy", label: "Dewy", part: "skin", scope: SKIN_LOOK_SCOPE, values: { smooth: 32, conceal: 15, glow: 38, brighten: 7, texture: 65, even: 12, look: "dewy" } },
  { id: "velvet", label: "Velvet", part: "skin", scope: SKIN_LOOK_SCOPE, values: { smooth: 44, conceal: 34, glow: -30, brighten: 9, texture: 55, even: 20, look: "velvet" } },
]);

/** Gradations : tous les scalaires de couleur + le virage partiel (hsl et courbes intacts). */
export const COLOR_CHIPS: readonly FxChip<"color">[] = deepFreeze([
  { id: "clean", label: "Clean", part: "color", scope: COLOR_CHIP_SCOPE, values: { contrast: 12, vibrance: 15, whites: 8, blacks: -6 } },
  { id: "warm-glow", label: "Warm glow", part: "color", scope: COLOR_CHIP_SCOPE, values: { temperature: 18, tint: 4, vibrance: 10, highlights: -10, shadows: 10 } },
  { id: "cool-crisp", label: "Cool crisp", part: "color", scope: COLOR_CHIP_SCOPE, values: { temperature: -14, contrast: 15, saturation: -5, whites: 10 } },
  {
    id: "moody", label: "Moody", part: "color", scope: COLOR_CHIP_SCOPE,
    values: { exposure: -10, contrast: 22, highlights: -25, shadows: -10, saturation: -15, split: { shadowHue: 210, shadowSat: 18, highlightHue: 35, highlightSat: 12 } },
  },
  { id: "pastel", label: "Pastel", part: "color", scope: COLOR_CHIP_SCOPE, values: { contrast: -20, saturation: -10, vibrance: 10, blacks: 15 } },
  { id: "golden-hour", label: "Golden hour", part: "color", scope: COLOR_CHIP_SCOPE, values: { temperature: 30, tint: 6, highlights: -15, split: { highlightHue: 40, highlightSat: 20 } } },
  { id: "teal-orange", label: "Teal & orange", part: "color", scope: COLOR_CHIP_SCOPE, values: { contrast: 15, split: { shadowHue: 190, shadowSat: 25, highlightHue: 30, highlightSat: 18 } } },
]);

/** Courbes (maître) : « linear » retire les courbes ; les autres remplacent les courbes entières. */
export const CURVE_PRESETS: readonly (FxChip<"color"> & { readonly id: "linear" | CurvePresetId })[] = deepFreeze([
  { id: "linear", label: "Linear", part: "color", scope: ["curves"], values: {} },
  { id: "soft", label: "Soft", part: "color", scope: ["curves"], values: { curves: { master: [[0, 0], [0.25, 0.22], [0.75, 0.78], [1, 1]], preset: "soft" } } },
  { id: "strong", label: "Strong", part: "color", scope: ["curves"], values: { curves: { master: [[0, 0], [0.25, 0.18], [0.75, 0.84], [1, 1]], preset: "strong" } } },
  { id: "matte", label: "Matte", part: "color", scope: ["curves"], values: { curves: { master: [[0, 0.08], [0.25, 0.26], [0.75, 0.76], [1, 0.95]], preset: "matte" } } },
  { id: "faded", label: "Faded", part: "color", scope: ["curves"], values: { curves: { master: [[0, 0.12], [0.5, 0.52], [1, 0.92]], preset: "faded" } } },
]);

/** Pellicules : toutes les clés du grain. Cellule à 1080 px = 1,5 + 2,5·size/100 px (toujours ≥ 1,5). */
export const GRAIN_STOCKS: readonly FxChip<"grain">[] = deepFreeze([
  { id: "35mm-fine", label: "35mm fine", part: "grain", scope: GRAIN_SCOPE, values: { amount: 18, size: 25, roughness: 25, color: 8, response: "film", cadence: 24 } },
  { id: "35mm", label: "35mm", part: "grain", scope: GRAIN_SCOPE, values: { amount: 24, size: 35, roughness: 40, color: 12, response: "film", cadence: 24 } },
  { id: "16mm", label: "16mm", part: "grain", scope: GRAIN_SCOPE, values: { amount: 26, size: 45, roughness: 45, color: 8, response: "film", cadence: 24 } },
  { id: "8mm", label: "8mm", part: "grain", scope: GRAIN_SCOPE, values: { amount: 32, size: 65, roughness: 55, color: 10, response: "shadows", cadence: 18 } },
  { id: "digital", label: "Digital", part: "grain", scope: GRAIN_SCOPE, values: { amount: 20, size: 15, roughness: 20, color: 35, response: "flat", cadence: 30 } },
]);

/** Stabilisation : toutes ses clés (la cible revient au visage, le zoom à 10 %). */
export const STAB_CHIPS: readonly FxChip<"stabilize">[] = deepFreeze([
  { id: "gentle", label: "Gentle", part: "stabilize", scope: STAB_SCOPE, values: { mode: "smooth", strength: 25 } },
  { id: "smooth", label: "Smooth", part: "stabilize", scope: STAB_SCOPE, values: { mode: "smooth", strength: 50 } },
  { id: "locked", label: "Locked", part: "stabilize", scope: STAB_SCOPE, values: { mode: "lock" } },
]);

/** Taille de cellule du grain (px) pour un cadre de petit côté `shortSide` (référence 1080). */
export function grainCellPx(size: number, shortSide = 1080): number {
  const s = Math.min(100, Math.max(0, Number.isFinite(size) ? size : 0));
  return (1.5 + (2.5 * s) / 100) * (shortSide / 1080);
}

// ── Cartes : appliquer, reconnaître, retirer ────────────────────────────

/** Parties d'une carte, sans la stabilisation sur une photo. */
function cardParts(card: FxCard, o?: Opts): FxPart[] {
  return (Object.keys(card.parts) as FxPart[]).filter((p) => card.parts[p] !== undefined && !(p === "stabilize" && o?.still));
}

const CARD_CANON = new WeakMap<FxCard, ClipFx | null>();
function cardCanon(card: FxCard): ClipFx | null {
  let c = CARD_CANON.get(card);
  if (c === undefined) {
    c = normalizeFx({ ...card.parts }, "lenient") ?? null;
    CARD_CANON.set(card, c);
  }
  return c;
}

/** Remplace chaque partie que la carte définit (les autres ne bougent pas) ; preset = id de la carte.
 *  `still` : la stabilisation de la carte est ignorée (une photo ne bouge pas). */
export function applyCard(fx: ClipFx | undefined, card: FxCard, o?: Opts): ClipFx | undefined {
  const parts = cardParts(card, o);
  if (!parts.length) return normalizeFx(fx, "lenient"); // rien d'applicable (Steady sur une photo)
  const base: Obj = { ...(normalizeFx(fx, "lenient") ?? {}) };
  for (const p of parts) base[p] = clone(card.parts[p]);
  base.preset = card.id;
  return normalizeFx(base, "strict");
}

/** Chaque partie de la carte vaut exactement ses valeurs (formes canoniques). */
export function cardActive(fx: ClipFx | undefined, card: FxCard, o?: Opts): boolean {
  const parts = cardParts(card, o);
  if (!parts.length) return false;
  const c = readFx({ fx });
  if (!c) return false;
  const k = cardCanon(card);
  return parts.every((p) => stableStringify(c[p] ?? null) === stableStringify(k?.[p] ?? null));
}

/** Retire les parties de la carte et le repère preset. */
export function removeCard(fx: ClipFx | undefined, card: FxCard, o?: Opts): ClipFx | undefined {
  const base: Obj = { ...(normalizeFx(fx, "lenient") ?? {}) };
  for (const p of cardParts(card, o)) delete base[p];
  delete base.preset;
  return normalizeFx(base, "lenient");
}

/** Geste de l'onglet Presets : carte active → retirée, sinon appliquée. */
export function toggleCard(fx: ClipFx | undefined, card: FxCard, o?: Opts): ClipFx | undefined {
  return cardActive(fx, card, o) ? removeCard(fx, card, o) : applyCard(fx, card, o);
}

/** Carte d'après son id. */
export function cardById(id: string | null | undefined): (FxCard & { readonly id: RetouchPresetId }) | undefined {
  return id ? RETOUCH_PRESETS.find((c) => c.id === id) : undefined;
}

// ── Puces : appliquer, reconnaître, remettre à zéro ─────────────────────

function withPart(fx: ClipFx | undefined, chip: FxChip, values: Obj | null, mode: "strict" | "lenient"): ClipFx | undefined {
  const base: Obj = { ...(normalizeFx(fx, "lenient") ?? {}) };
  const cur: Obj = { ...((base[chip.part] as Obj | undefined) ?? {}) };
  for (const k of chip.scope) delete cur[k];
  if (values) Object.assign(cur, clone(values));
  base[chip.part] = cur;
  return normalizeFx(base, mode);
}

/** Fixe le scope de la puce (clé absente des valeurs = défaut) ; les autres clés de la partie restent. */
export function applyChip(fx: ClipFx | undefined, chip: FxChip): ClipFx | undefined {
  return withPart(fx, chip, chip.values as Obj, "strict");
}

/** Remet le scope de la puce à ses défauts. */
export function resetChip(fx: ClipFx | undefined, chip: FxChip): ClipFx | undefined {
  return withPart(fx, chip, null, "lenient");
}

const CHIP_CANON = new WeakMap<FxChip, Obj>();
function chipCanon(chip: FxChip): Obj {
  let c = CHIP_CANON.get(chip);
  if (!c) {
    const n = normalizeFx({ [chip.part]: clone(chip.values) }, "lenient");
    c = ((n?.[chip.part] as Obj | undefined) ?? {}) as Obj;
    CHIP_CANON.set(chip, c);
  }
  return c;
}

/** Chaque clé du scope vaut la valeur de la puce (absent = défaut, formes canoniques). */
export function chipActive(fx: ClipFx | undefined, chip: FxChip): boolean {
  const cur = ((readFx({ fx })?.[chip.part] as Obj | undefined) ?? {}) as Obj;
  const want = chipCanon(chip);
  return chip.scope.every((k) => stableStringify(cur[k] ?? null) === stableStringify(want[k] ?? null));
}

/** Geste d'une puce : active → scope remis au défaut, sinon appliquée. */
export function toggleChip(fx: ClipFx | undefined, chip: FxChip): ClipFx | undefined {
  return chipActive(fx, chip) ? resetChip(fx, chip) : applyChip(fx, chip);
}
