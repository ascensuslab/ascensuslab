// Éditeur vidéo v2 — Retouch (fx) : ce qu'un ClipFx FAIT et ce dont il a BESOIN.
//
// partActive : une partie produit-elle un effet visible (§3.4) ;
// fxNeeds    : niveau d'analyse, géométrie, stabilisation, masques, LUT ;
// fxGeoHash / fxStabHash : empreintes des réglages de géométrie et de stabilisation
//              (clé des plans : an.id|geoHash|stabHash, WP3) ;
// resolvePart / defaultOf : valeurs complètes (défauts compris) pour l'interface.
// Tout passe par la forme canonique (lenient) : un fx brut ou hérité donne le même
// verdict que sa forme enregistrée. Module pur.
import {
  FX_BODY_KEYS,
  FX_FACE_KEYS,
  FX_PARTS,
  HUE_BANDS,
  fnv1a32,
  stableStringify,
  type ClipFx,
  type FxAnalysisLevel,
  type FxBody,
  type FxColor,
  type FxCurves,
  type FxDetail,
  type FxFace,
  type FxFilm,
  type FxGrain,
  type FxHsl,
  type FxLut,
  type FxNeeds,
  type FxPart,
  type FxSkin,
  type FxSplit,
  type FxStabilize,
  type HueBand,
  type SkinLookId,
} from "../types";
import { curveIsIdentity, normalizePart, readFx } from "./normalize";
import { CURVE_CHANNELS, rangeOf, rangesOf } from "./ranges";

type Obj = Record<string, unknown>;

/** Valeurs de la peau qui comptent (texture et look seuls ne font rien). */
const SKIN_ACTIVE = ["smooth", "even", "conceal", "glow", "brighten", "shine", "teeth", "eyes", "circles", "tone", "warmth"] as const;
const COLOR_SCALAR_KEYS = ["exposure", "temperature", "tint", "contrast", "highlights", "shadows", "whites", "blacks", "vibrance", "saturation"] as const;
const FILM_POSITIVE = ["fade", "bloom", "halation", "aberration", "leak"] as const;

const num = (o: Obj, k: string, def = 0): number => {
  const v = o[k];
  return typeof v === "number" && Number.isFinite(v) ? v : def;
};

/** Verdict sur une partie DÉJÀ canonique (absent = défaut). */
function activeCanonical(part: FxPart, value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const v = value as Obj;
  switch (part) {
    case "body": return FX_BODY_KEYS.some((k) => num(v, k) !== 0);
    case "face": return FX_FACE_KEYS.some((k) => num(v, k) !== 0);
    case "skin": return SKIN_ACTIVE.some((k) => num(v, k) !== 0);
    case "color": {
      if (COLOR_SCALAR_KEYS.some((k) => num(v, k) !== 0)) return true;
      const hsl = v.hsl as Obj | undefined;
      if (hsl && HUE_BANDS.some((b) => { const h = hsl[b] as Obj | undefined; return !!h && (num(h, "h") !== 0 || num(h, "s") !== 0 || num(h, "l") !== 0); })) return true;
      const sp = v.split as Obj | undefined;
      if (sp && (num(sp, "shadowSat") > 0 || num(sp, "highlightSat") > 0)) return true;
      const cv = v.curves as FxCurves | undefined;
      return !!cv && CURVE_CHANNELS.some((ch) => { const pts = cv[ch]; return Array.isArray(pts) && !curveIsIdentity(pts); });
    }
    case "lut": return typeof v.id === "string" && !!v.id && num(v, "intensity", 100) > 0;
    case "grain": return num(v, "amount") > 0;
    case "film": return FILM_POSITIVE.some((k) => num(v, k) > 0) || num(v, "vignette") !== 0;
    case "detail": return num(v, "sharpen") > 0 || num(v, "clarity") !== 0 || num(v, "denoise") > 0;
    case "stabilize": return typeof v.mode === "string" && v.mode !== "off";
  }
}

/** Une partie (valeur brute ou canonique) produit-elle un effet visible ? */
export function partActive(part: FxPart, value: unknown): boolean {
  return activeCanonical(part, normalizePart(part, value));
}

/** Au moins un effet visible, retouche allumée. */
export function fxActive(fx: ClipFx | null | undefined): boolean {
  const c = readFx({ fx });
  return !!c && c.on !== false && FX_PARTS.some((p) => activeCanonical(p, c[p]));
}

/** Parties actives d'après leurs valeurs (que la retouche soit allumée ou non), dans l'ordre de FX_PARTS. */
export function activeParts(fx: ClipFx | null | undefined): FxPart[] {
  const c = readFx({ fx });
  return c ? FX_PARTS.filter((p) => activeCanonical(p, c[p])) : [];
}

const NO_NEEDS: Readonly<FxNeeds> = Object.freeze({
  active: false, level: null, geometry: false, stabilize: false, features: false, liveMask: false, lut: false, parts: [] as FxPart[],
});

/** Besoins d'un fx (§3.4). `still` : photo ou arrêt sur image (la stabilisation n'y fait rien).
 *  La peau ne demande que le niveau « face » : elle s'affiche tout de suite avec le
 *  segmenteur vivant, les masques des traits arrivent avec l'analyse rapide du visage. */
export function fxNeeds(fx: ClipFx | null | undefined, o?: { still?: boolean }): FxNeeds {
  const c = readFx({ fx });
  if (!c || c.on === false) return { ...NO_NEEDS, parts: [] };
  const parts = FX_PARTS.filter((p) => activeCanonical(p, c[p]) && !(p === "stabilize" && o?.still));
  if (!parts.length) return { ...NO_NEEDS, parts: [] };
  const has = (p: FxPart) => parts.includes(p);
  const stab = has("stabilize");
  const target = c.stabilize?.target ?? "face";
  const skin = has("skin");
  const d = (c.detail ?? {}) as Obj;
  const liveMask = skin || (has("detail") && d.protectSkin !== false && (num(d, "sharpen") > 0 || num(d, "clarity") !== 0));
  let level: FxAnalysisLevel | null = null;
  if (has("body") || (stab && target === "body")) level = "body";
  else if (has("face") || skin || (stab && target === "face")) level = "face";
  return {
    active: true,
    level,
    geometry: has("body") || has("face"),
    stabilize: stab,
    features: skin,
    liveMask,
    lut: has("lut"),
    parts,
  };
}

/** Empreinte des réglages de géométrie (corps + visage, `on` compris), forme canonique. */
export function fxGeoHash(fx: ClipFx | null | undefined): string {
  const c = readFx({ fx });
  return fnv1a32(stableStringify({ on: c?.on !== false, body: c?.body ?? null, face: c?.face ?? null }));
}

/** Empreinte des réglages de stabilisation (`on` compris), forme canonique. */
export function fxStabHash(fx: ClipFx | null | undefined): string {
  const c = readFx({ fx });
  return fnv1a32(stableStringify({ on: c?.on !== false, stabilize: c?.stabilize ?? null }));
}

/** Valeurs complètes d'une partie (défauts compris), pour lire un curseur. */
export interface FxResolvedParts {
  body: Required<FxBody>;
  face: Required<FxFace>;
  skin: Required<Omit<FxSkin, "look">> & { look?: SkinLookId };
  color: Required<Omit<FxColor, "hsl" | "split" | "curves">> & {
    hsl: Record<HueBand, Required<FxHsl>>;
    split: Required<FxSplit>;
    /** Courbes non identité seulement ({} = linéaire). */
    curves: FxCurves;
  };
  /** null = aucune LUT. */
  lut: (FxLut & { intensity: number }) | null;
  grain: Required<FxGrain>;
  film: Required<FxFilm>;
  detail: Required<FxDetail>;
  stabilize: Required<FxStabilize>;
}

/** Valeurs complètes d'une partie (brute ou canonique) : chaque clé présente, défauts compris. */
export function resolvePart<P extends FxPart>(part: P, value: unknown): FxResolvedParts[P] {
  const c = (normalizePart(part, value) ?? {}) as Obj;
  if (part === "lut") {
    return (typeof c.id === "string" ? { ...c, intensity: num(c, "intensity", 100) } : null) as FxResolvedParts[P];
  }
  const out: Obj = {};
  for (const s of rangesOf(part)) {
    const segs = s.path.split(".");
    if (segs.length !== 2) continue;
    const k = segs[1];
    if (s.path === "skin.look") {
      if (c.look !== undefined) out.look = c.look;
      continue;
    }
    out[k] = c[k] ?? s.def;
  }
  if (part === "color") {
    const hsl = (c.hsl ?? {}) as Obj;
    const bands: Obj = {};
    for (const b of HUE_BANDS) {
      const h = (hsl[b] ?? {}) as Obj;
      bands[b] = { h: num(h, "h"), s: num(h, "s"), l: num(h, "l") };
    }
    out.hsl = bands;
    const sp = (c.split ?? {}) as Obj;
    const split: Obj = {};
    for (const k of ["shadowHue", "shadowSat", "highlightHue", "highlightSat", "balance"]) split[k] = sp[k] ?? rangeOf(`color.split.${k}`)!.def;
    out.split = split;
    out.curves = c.curves ? JSON.parse(JSON.stringify(c.curves)) : {};
  }
  return out as unknown as FxResolvedParts[P];
}

/** Défaut d'un chemin de FX_RANGES (« on » vaut true) ; undefined si inconnu ou sans défaut (skin.look). */
export function defaultOf(path: string): number | boolean | string | undefined {
  if (path === "on") return true;
  const s = rangeOf(path);
  if (!s) return undefined;
  return s.def === "" ? undefined : s.def;
}
