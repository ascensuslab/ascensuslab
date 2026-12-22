// Éditeur vidéo v2 — Retouch (fx) : PLAGES des réglages d'un clip (FX_RANGES).
//
// Seule source des plages, défauts, libellés (erreurs) et noms snake_case (connecteur
// Claude) : la validation (normalize.ts), le schéma zod du MCP, les curseurs de
// l'interface et les résumés en sont tous dérivés. Module pur (aucun import hors
// de fx/, rien au chargement) : sûr côté serveur.
//
// Hors table, validés à part dans normalize.ts : `on`, `preset`, les points des
// courbes (color.curves.*) et l'identité de la LUT (lut.id, lut.name, lut.size).
import {
  FX_BODY_KEYS,
  FX_FACE_KEYS,
  GRAIN_CADENCES,
  HUE_BANDS,
  type FxBodyKey,
  type FxFaceKey,
  type FxPart,
  type FxRangeSpec,
  type HueBand,
} from "../types";

/** Préréglages de courbe (repère `color.curves.preset`). « linear » n'en fait pas partie : il retire les courbes. */
export const CURVE_PRESET_IDS = ["soft", "strong", "matte", "faded"] as const;
export type CurvePresetId = (typeof CURVE_PRESET_IDS)[number];

export const SKIN_LOOK_IDS = ["natural", "creamy", "dewy", "velvet"] as const;
export const GRAIN_RESPONSES = ["film", "flat", "shadows"] as const;
export const STAB_MODES = ["off", "smooth", "lock"] as const;
export const STAB_TARGETS = ["face", "body"] as const;

/** Bornes de l'identité d'une LUT (hors FX_RANGES : ce ne sont pas des réglages). */
export const LUT_ID_PATTERN = /^[0-9a-f]{64}$/;
export const LUT_NAME_MAX = 80;
export const LUT_SIZE_MIN = 2;
export const LUT_SIZE_MAX = 65;
/** Repère de carte (`preset`) : identifiant court. */
export const PRESET_ID_PATTERN = /^[a-z0-9-]{1,40}$/;
/** Courbes : 2 à 8 points [x, y] dans [0, 1], x strictement croissants. */
export const CURVE_POINTS_MIN = 2;
export const CURVE_POINTS_MAX = 8;
export const CURVE_CHANNELS = ["master", "r", "g", "b"] as const;

// ── Constructeurs de lignes ─────────────────────────────────────────────

function int(path: string, part: FxPart, min: number, max: number, def: number, label: string, snake: string): FxRangeSpec {
  return { path, part, kind: "int", min, max, step: 1, def, label, snake };
}
function bool(path: string, part: FxPart, def: boolean, label: string, snake: string): FxRangeSpec {
  return { path, part, kind: "bool", def, label, snake };
}
function oneOf(path: string, part: FxPart, values: readonly (string | number)[], def: string | number, label: string, snake: string): FxRangeSpec {
  return { path, part, kind: "enum", values, def, label, snake };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const BODY: FxRangeSpec[] = [
  ...FX_BODY_KEYS.map((k: FxBodyKey) => int(`body.${k}`, "body", -100, 100, 0, `Body ${k}`, k)),
  int("body.protect", "body", 0, 100, 0, "Background protection", "protect_background"),
];

const FACE: FxRangeSpec[] = FX_FACE_KEYS.map((k: FxFaceKey) => int(`face.${k}`, "face", -100, 100, 0, `Face ${k}`, k));

const SKIN: FxRangeSpec[] = [
  int("skin.smooth", "skin", 0, 100, 0, "Skin smoothing", "smooth"),
  int("skin.texture", "skin", 0, 100, 60, "Skin texture", "texture"),
  int("skin.even", "skin", 0, 100, 0, "Even skin tone", "even_tone"),
  int("skin.conceal", "skin", 0, 100, 0, "Conceal", "conceal"),
  int("skin.glow", "skin", -100, 100, 0, "Skin glow", "glow"),
  int("skin.brighten", "skin", 0, 100, 0, "Brighten skin", "brighten"),
  int("skin.shine", "skin", 0, 100, 0, "Reduce shine", "reduce_shine"),
  int("skin.teeth", "skin", 0, 100, 0, "Whiten teeth", "whiten_teeth"),
  int("skin.eyes", "skin", 0, 100, 0, "Brighten eyes", "brighten_eyes"),
  int("skin.circles", "skin", 0, 100, 0, "Dark circles", "dark_circles"),
  int("skin.tone", "skin", -100, 100, 0, "Skin tone", "skin_tone"),
  int("skin.warmth", "skin", -100, 100, 0, "Skin undertone", "skin_warmth"),
  // Repère d'interface sans défaut (absent) : "" = aucun look.
  oneOf("skin.look", "skin", SKIN_LOOK_IDS, "", "Skin look", "look"),
];

const HSL_FIELDS = [
  ["h", "hue"],
  ["s", "saturation"],
  ["l", "luminance"],
] as const;

const COLOR: FxRangeSpec[] = [
  // EV = exposure / 50.
  int("color.exposure", "color", -100, 100, 0, "Exposure", "exposure"),
  int("color.temperature", "color", -100, 100, 0, "Temperature", "temperature"),
  int("color.tint", "color", -100, 100, 0, "Tint", "tint"),
  int("color.contrast", "color", -100, 100, 0, "Contrast", "contrast"),
  // « Color highlights » (et non « Highlights », la clé des Stories à la une d'Instagram au
  // dictionnaire) : le libellé des erreurs se traduit sans ambiguïté (i18n-messages.ts).
  int("color.highlights", "color", -100, 100, 0, "Color highlights", "highlights"),
  int("color.shadows", "color", -100, 100, 0, "Shadows", "shadows"),
  int("color.whites", "color", -100, 100, 0, "Whites", "whites"),
  int("color.blacks", "color", -100, 100, 0, "Blacks", "blacks"),
  int("color.vibrance", "color", -100, 100, 0, "Vibrance", "vibrance"),
  int("color.saturation", "color", -100, 100, 0, "Saturation", "saturation"),
  ...HUE_BANDS.flatMap((b: HueBand) =>
    HSL_FIELDS.map(([k, word]) => int(`color.hsl.${b}.${k}`, "color", -100, 100, 0, `Color ${b} ${word}`, `hsl.${b}.${word}`)),
  ),
  int("color.split.shadowHue", "color", 0, 360, 210, "Shadow tint hue", "split_toning.shadow_hue"),
  int("color.split.shadowSat", "color", 0, 100, 0, "Shadow tint amount", "split_toning.shadow_amount"),
  int("color.split.highlightHue", "color", 0, 360, 40, "Highlight tint hue", "split_toning.highlight_hue"),
  int("color.split.highlightSat", "color", 0, 100, 0, "Highlight tint amount", "split_toning.highlight_amount"),
  int("color.split.balance", "color", -100, 100, 0, "Split toning balance", "split_toning.balance"),
];

const LUT: FxRangeSpec[] = [int("lut.intensity", "lut", 0, 100, 100, "LUT intensity", "intensity")];

const GRAIN: FxRangeSpec[] = [
  int("grain.amount", "grain", 0, 100, 0, "Grain amount", "amount"),
  int("grain.size", "grain", 0, 100, 35, "Grain size", "size"),
  int("grain.roughness", "grain", 0, 100, 40, "Grain roughness", "roughness"),
  int("grain.color", "grain", 0, 100, 15, "Color grain", "color"),
  oneOf("grain.response", "grain", GRAIN_RESPONSES, "film", "Grain response", "response"),
  oneOf("grain.cadence", "grain", GRAIN_CADENCES, 30, "Grain speed", "cadence"),
];

const FILM: FxRangeSpec[] = [
  int("film.fade", "film", 0, 100, 0, "Fade", "fade"),
  int("film.bloom", "film", 0, 100, 0, "Bloom", "bloom"),
  int("film.bloomRadius", "film", 0, 100, 50, "Bloom radius", "bloom_radius"),
  int("film.bloomThreshold", "film", 0, 100, 70, "Bloom threshold", "bloom_threshold"),
  int("film.halation", "film", 0, 100, 0, "Halation", "halation"),
  int("film.aberration", "film", 0, 100, 0, "Chromatic aberration", "aberration"),
  int("film.vignette", "film", -100, 100, 0, "Vignette", "vignette"),
  int("film.vignetteFeather", "film", 0, 100, 50, "Vignette feather", "vignette_feather"),
  int("film.vignetteRoundness", "film", 0, 100, 0, "Vignette roundness", "vignette_roundness"),
  int("film.leak", "film", 0, 100, 0, "Light leak", "light_leak"),
  int("film.leakHue", "film", 0, 360, 30, "Light leak hue", "light_leak_hue"),
  int("film.leakSpeed", "film", 0, 100, 30, "Light leak speed", "light_leak_speed"),
  int("film.leakSeed", "film", 0, 9999, 0, "Light leak variation", "light_leak_seed"),
];

const DETAIL: FxRangeSpec[] = [
  int("detail.sharpen", "detail", 0, 100, 0, "Sharpen", "sharpen"),
  int("detail.clarity", "detail", -100, 100, 0, "Clarity", "clarity"),
  int("detail.denoise", "detail", 0, 100, 0, "Denoise", "denoise"),
  bool("detail.protectSkin", "detail", true, "Protect skin", "protect_skin"),
];

const STABILIZE: FxRangeSpec[] = [
  oneOf("stabilize.mode", "stabilize", STAB_MODES, "off", "Stabilize mode", "mode"),
  oneOf("stabilize.target", "stabilize", STAB_TARGETS, "face", "Stabilize target", "target"),
  int("stabilize.strength", "stabilize", 0, 100, 50, "Stabilize strength", "strength"),
  int("stabilize.maxZoom", "stabilize", 0, 20, 10, "Max zoom", "max_zoom"),
  bool("stabilize.rotation", "stabilize", false, "Stabilize rotation", "rotation"),
];

function freezeAll(list: FxRangeSpec[]): readonly FxRangeSpec[] {
  for (const s of list) Object.freeze(s);
  return Object.freeze(list);
}

/** Toutes les lignes, dans l'ordre des parties (FX_PARTS) puis de l'interface. */
export const FX_RANGES: readonly FxRangeSpec[] = freezeAll([...BODY, ...FACE, ...SKIN, ...COLOR, ...LUT, ...GRAIN, ...FILM, ...DETAIL, ...STABILIZE]);

const BY_PATH = new Map<string, FxRangeSpec>(FX_RANGES.map((s) => [s.path, s]));

/** Ligne d'un chemin (« body.waist », « color.hsl.red.h »…), ou undefined. */
export function rangeOf(path: string): FxRangeSpec | undefined {
  return BY_PATH.get(path);
}

/** Lignes d'une partie, dans l'ordre de la table. */
export function rangesOf(part: FxPart): readonly FxRangeSpec[] {
  return FX_RANGES.filter((s) => s.part === part);
}

/** Libellé anglais d'une partie (messages d'erreur). */
export const FX_PART_LABELS: Readonly<Record<FxPart, string>> = Object.freeze({
  body: "Body", face: "Face", skin: "Skin", color: "Color", lut: "LUT",
  grain: "Grain", film: "Film", detail: "Detail", stabilize: "Stabilize",
});

/** Libellé à majuscule d'un chemin connu (sinon le chemin lui-même, capitalisé). */
export function labelOf(path: string): string {
  return rangeOf(path)?.label ?? cap(path);
}
