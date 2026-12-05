// Éditeur vidéo v2 — Retouch : libellés, onglets et petits calculs PURS du panneau.
//
// Ici, rien de React ni du DOM (testé en Node, retouch/__tests__/labels.test.ts) :
//   - onglets (ordre, libellés, parties de chaque onglet, niveau d'analyse) ;
//   - libellé anglais de chaque curseur (chemin FX_RANGES → texte de l'interface) ;
//   - phrases ± des curseurs du corps (celles de l'éditeur photo) et du visage ;
//   - patchAt : le patch imbriqué d'un chemin (« color.hsl.red.h » → {color:{hsl:{red:{h}}}}) ;
//   - remises à zéro d'un onglet, valeurs lues avec leurs défauts (resolvePart) ;
//   - écritures pures (patchClip, replaceClipFx) : toujours via ops.setFx, la retouche
//     se rallume quand on la modifie, une photo ne reçoit jamais de stabilisation ;
//   - tr : t() avec un contexte (« Highlights (color) ») quand le mot anglais
//     existe déjà dans le dictionnaire avec un autre sens (« Stories à la une ») ;
//   - traduction des phrases d'état à nombre (« Analyzing the body… 42% »).
// Texte de base anglais, français par le dictionnaire seulement (jamais de mélange).
import { t, tc, type Locale } from "@/components/videoEditor/i18n";
import type { Project } from "@/lib/videoEditor/v2/model";
import { findItem, setFx } from "@/lib/videoEditor/v2/ops";
import {
  FX_BODY_KEYS,
  FX_FACE_KEYS,
  HUE_BANDS,
  HUE_BAND_CENTERS,
  type ClipFx,
  type ClipFxPatch,
  type FxAnalysisLevel,
  type FxBodyKey,
  type FxFaceKey,
  type FxPart,
  type HueBand,
} from "@/lib/videoEditor/v2/fx/types";
import {
  RETOUCH_PRESETS, activeParts, cardActive, normalizeFx, rangeOf, readFx, removeCard, replaceFxPatch, resolvePart,
} from "@/lib/videoEditor/v2/fx/schema";

// ── Onglets ─────────────────────────────────────────────────────────────

export type RetouchTab = "presets" | "body" | "face" | "skin" | "color" | "film" | "detail" | "stabilize";
export const RETOUCH_TABS: readonly RetouchTab[] = ["presets", "body", "face", "skin", "color", "film", "detail", "stabilize"];
/** Dernier onglet ouvert (localStorage, par appareil). */
export const TAB_STORAGE_KEY = "edits:retouch-tab";

export const TAB_LABELS: Readonly<Record<RetouchTab, string>> = {
  presets: "Presets", body: "Body", face: "Face", skin: "Skin", color: "Color", film: "Film", detail: "Detail", stabilize: "Stabilize",
};

/** Parties de ClipFx réglées par chaque onglet (Presets : les cartes, qui touchent à tout). */
export const TAB_PARTS: Readonly<Record<RetouchTab, readonly FxPart[]>> = {
  presets: [],
  body: ["body"],
  face: ["face"],
  skin: ["skin"],
  color: ["color", "lut"],
  film: ["grain", "film"],
  detail: ["detail"],
  stabilize: ["stabilize"],
};

export function isRetouchTab(v: unknown): v is RetouchTab {
  return typeof v === "string" && (RETOUCH_TABS as readonly string[]).includes(v);
}

/** Onglets visibles : pas de Stabilize pour une photo ni un arrêt sur image. */
export function tabsFor(still: boolean): RetouchTab[] {
  return RETOUCH_TABS.filter((tab) => !(still && tab === "stabilize"));
}

/** Onglet d'ouverture : Presets pour un clip sans retouche, sinon le dernier ouvert (s'il existe ici). */
export function initialTab(stored: string | null | undefined, fx: ClipFx | undefined, still: boolean): RetouchTab {
  if (!readFx({ fx })) return "presets";
  return isRetouchTab(stored) && tabsFor(still).includes(stored) ? stored : "presets";
}

/** Point sur l'onglet : une de ses parties produit un effet (Presets : une carte appliquée). */
export function tabActive(fx: ClipFx | undefined, tab: RetouchTab, o?: { still?: boolean }): boolean {
  if (tab === "presets") return RETOUCH_PRESETS.some((c) => cardActive(fx, c, o));
  const on = activeParts(fx);
  return TAB_PARTS[tab].some((p) => on.includes(p) && !(p === "stabilize" && o?.still));
}

/** Analyse à préparer à l'ouverture d'un onglet (null : l'onglet n'en a pas besoin). */
export function analysisLevelFor(tab: RetouchTab, fx: ClipFx | undefined): FxAnalysisLevel | null {
  switch (tab) {
    case "body": return "body";
    case "face":
    case "skin": return "face";
    case "stabilize": return resolvePart("stabilize", readFx({ fx })?.stabilize).target === "body" ? "body" : "face";
    default: return null;
  }
}

// ── Libellés des réglages ───────────────────────────────────────────────

/** Phrases ± du corps, mêmes que l'éditeur photo (photo-history.tsx) : [« + », « − »]. */
export const BODY_PAIRS: Readonly<Record<FxBodyKey, readonly [string, string]>> = {
  waist: ["Slimmer waist", "Wider waist"], hips: ["Wider hips", "Narrower hips"], breasts: ["Bigger breasts", "Smaller breasts"], belly: ["Flatter belly", "Rounder belly"],
  thighs: ["Slimmer thighs", "Fuller thighs"], arms: ["Slimmer arms", "Thicker arms"], shoulders: ["Narrower shoulders", "Wider shoulders"], legs: ["Longer legs", "Shorter legs"],
  neck: ["Longer neck", "Shorter neck"], head: ["Smaller head", "Bigger head"],
};
/** Phrases ± du visage (« + » = visage plus fin, mâchoire plus fine, menton plus long, yeux plus grands,
 *  nez plus fin, lèvres plus pleines, front plus petit : sens de FX_RANGES). */
export const FACE_PAIRS: Readonly<Record<FxFaceKey, readonly [string, string]>> = {
  width: ["Slimmer face", "Wider face"], jaw: ["Slimmer jaw", "Wider jaw"], chin: ["Longer chin", "Shorter chin"], eyes: ["Bigger eyes", "Smaller eyes"],
  nose: ["Slimmer nose", "Wider nose"], lips: ["Fuller lips", "Thinner lips"], forehead: ["Smaller forehead", "Bigger forehead"],
};

const BODY_NAMES: Readonly<Record<FxBodyKey, string>> = {
  waist: "Waist", hips: "Hips", breasts: "Breasts", belly: "Belly", thighs: "Thighs",
  arms: "Arms", shoulders: "Shoulders", legs: "Legs", neck: "Neck", head: "Head",
};
const FACE_NAMES: Readonly<Record<FxFaceKey, string>> = {
  width: "Face width", jaw: "Jaw", chin: "Chin", eyes: "Eyes", nose: "Nose", lips: "Lips", forehead: "Forehead",
};

export const HUE_BAND_LABELS: Readonly<Record<HueBand, string>> = {
  red: "Red", orange: "Orange", yellow: "Yellow", green: "Green", aqua: "Aqua", blue: "Blue", purple: "Purple", magenta: "Magenta",
};
const HSL_WORDS = { h: "Hue", s: "Saturation", l: "Luminance" } as const;

/** Libellé anglais d'interface par chemin de FX_RANGES (les tabs n'affichent que ceux-ci). */
export const FX_LABELS: Readonly<Record<string, string>> = Object.freeze({
  ...Object.fromEntries(FX_BODY_KEYS.map((k) => [`body.${k}`, BODY_NAMES[k]])),
  "body.protect": "Background protection",
  ...Object.fromEntries(FX_FACE_KEYS.map((k) => [`face.${k}`, FACE_NAMES[k]])),
  "skin.smooth": "Skin smoothing",
  "skin.texture": "Skin texture",
  "skin.even": "Even skin tone",
  "skin.conceal": "Conceal",
  "skin.glow": "Skin glow",
  "skin.brighten": "Brighten skin",
  "skin.shine": "Reduce shine",
  "skin.teeth": "Whiten teeth",
  "skin.eyes": "Brighten eyes",
  "skin.circles": "Dark circles",
  "skin.look": "Skin look",
  "color.exposure": "Exposure",
  "color.temperature": "Temperature",
  "color.tint": "Tint",
  "color.contrast": "Contrast",
  "color.highlights": "Highlights",
  "color.shadows": "Shadows",
  "color.whites": "Whites",
  "color.blacks": "Blacks",
  "color.vibrance": "Vibrance",
  "color.saturation": "Saturation",
  ...Object.fromEntries(HUE_BANDS.flatMap((b) => (["h", "s", "l"] as const).map((k) => [`color.hsl.${b}.${k}`, HSL_WORDS[k]]))),
  "color.split.shadowHue": "Shadow tint",
  "color.split.shadowSat": "Amount",
  "color.split.highlightHue": "Highlight tint",
  "color.split.highlightSat": "Amount",
  "color.split.balance": "Balance",
  "lut.intensity": "LUT intensity",
  "grain.amount": "Amount",
  "grain.size": "Size",
  "grain.roughness": "Roughness",
  "grain.color": "Color grain",
  "grain.response": "Response",
  "grain.cadence": "Grain speed",
  "film.fade": "Fade",
  "film.bloom": "Bloom",
  "film.bloomRadius": "Bloom radius",
  "film.bloomThreshold": "Bloom threshold",
  "film.halation": "Halation",
  "film.aberration": "Chromatic aberration",
  "film.vignette": "Vignette",
  "film.vignetteFeather": "Vignette feather",
  "film.vignetteRoundness": "Vignette roundness",
  "film.leak": "Amount",
  "film.leakHue": "Hue",
  "film.leakSpeed": "Speed",
  "film.leakSeed": "Shuffle",
  "detail.sharpen": "Sharpen",
  "detail.clarity": "Clarity",
  "detail.denoise": "Denoise",
  "detail.protectSkin": "Protect skin",
  "stabilize.mode": "Stabilize",
  "stabilize.target": "Target",
  "stabilize.strength": "Strength",
  "stabilize.maxZoom": "Max zoom",
  "stabilize.rotation": "Rotation",
});

/** Contexte de traduction d'un chemin : les mots anglais déjà au dictionnaire avec un autre sens. */
export const FX_LABEL_CTX: Readonly<Record<string, string>> = Object.freeze({
  "color.highlights": "color",
  "color.split.shadowSat": "fx",
  "color.split.highlightSat": "fx",
  "grain.amount": "fx",
  "film.leak": "fx",
  "detail.protectSkin": "detail",
});

/** Chemins de FX_RANGES réglés par chaque onglet (dans l'ordre d'affichage). */
export const TAB_PATHS: Readonly<Record<Exclude<RetouchTab, "presets">, readonly string[]>> = {
  body: [...FX_BODY_KEYS.map((k) => `body.${k}`), "body.protect"],
  face: FX_FACE_KEYS.map((k) => `face.${k}`),
  skin: ["skin.look", "skin.smooth", "skin.texture", "skin.even", "skin.conceal", "skin.glow", "skin.brighten", "skin.shine", "skin.teeth", "skin.eyes", "skin.circles"],
  color: [
    "color.exposure", "color.temperature", "color.tint", "color.contrast", "color.highlights", "color.shadows", "color.whites", "color.blacks", "color.vibrance", "color.saturation",
    ...HUE_BANDS.flatMap((b) => ["h", "s", "l"].map((k) => `color.hsl.${b}.${k}`)),
    "color.split.shadowHue", "color.split.shadowSat", "color.split.highlightHue", "color.split.highlightSat", "color.split.balance",
    "lut.intensity",
  ],
  film: [
    "grain.amount", "grain.size", "grain.roughness", "grain.color", "grain.response", "grain.cadence",
    "film.fade", "film.bloom", "film.bloomRadius", "film.bloomThreshold", "film.halation",
    "film.aberration", "film.vignette", "film.vignetteFeather", "film.vignetteRoundness",
    "film.leak", "film.leakHue", "film.leakSpeed", "film.leakSeed",
  ],
  detail: ["detail.sharpen", "detail.clarity", "detail.denoise", "detail.protectSkin"],
  stabilize: ["stabilize.mode", "stabilize.target", "stabilize.strength", "stabilize.maxZoom", "stabilize.rotation"],
};

/** Libellé anglais d'un chemin (sinon le libellé de FX_RANGES). */
export function labelFor(path: string): string {
  return FX_LABELS[path] ?? rangeOf(path)?.label ?? path;
}

/** Couleur d'une pastille de bande (teinte OKLCh au centre de la bande, comme le moteur). */
export function bandSwatch(band: HueBand): string {
  const h = HUE_BAND_CENTERS[HUE_BANDS.indexOf(band)] ?? 0;
  return `oklch(0.72 0.15 ${h})`;
}

/** Espace des teintes d'un curseur : le virage partiel tourne dans le plan OKLab (teinte OKLCh),
 *  la fuite de lumière en TSV (fx/gpu/uniforms.ts). */
export type HueSpace = "oklch" | "hsv";
/** Pastille d'une teinte, dans l'espace du moteur. */
export function hueSwatch(h: number, space: HueSpace): string {
  const d = ((Math.round(h) % 360) + 360) % 360;
  return space === "oklch" ? `oklch(0.72 0.15 ${d})` : `hsl(${d} 85% 55%)`;
}
/** Bande de couleurs sous un curseur de teinte (0 → 360°). */
export function hueGradient(space: HueSpace): string {
  const stops: string[] = [];
  for (let h = 0; h <= 360; h += 30) stops.push(hueSwatch(h === 360 ? 359.9 : h, space));
  return `linear-gradient(to right, ${stops.join(", ")})`;
}

// ── Valeurs et patchs ───────────────────────────────────────────────────

type Obj = Record<string, unknown>;
export type FxValue = number | boolean | string;

/** Patch imbriqué d'un chemin : « color.hsl.red.h » → {color:{hsl:{red:{h:v}}}}.
 *  null remet la valeur à son défaut (mergeFx retire la clé). « on » est accepté. */
export function patchAt(path: string, v: FxValue | null): ClipFxPatch {
  if (path === "on") return { on: v === null ? true : Boolean(v) };
  if (!rangeOf(path)) throw new Error(`Unknown retouch setting: ${path}.`);
  const segs = path.split(".");
  const root: Obj = {};
  let cur = root;
  for (let i = 0; i < segs.length - 1; i++) {
    const next: Obj = {};
    cur[segs[i]] = next;
    cur = next;
  }
  cur[segs[segs.length - 1]] = v;
  return root as ClipFxPatch;
}

/** Valeur affichée d'un chemin (défaut compris), lue en forme canonique (resolvePart). */
export function valueAt(fx: ClipFx | undefined, path: string): FxValue {
  const spec = rangeOf(path);
  const segs = path.split(".");
  const part = segs[0] as FxPart;
  const c = readFx({ fx });
  const resolved = resolvePart(part, c?.[part]) as unknown;
  let v: unknown = resolved;
  for (let i = 1; i < segs.length && v && typeof v === "object"; i++) v = (v as Obj)[segs[i]];
  if (typeof v === "number" || typeof v === "boolean" || typeof v === "string") return v;
  return (spec?.def ?? 0) as FxValue;
}

/** fx après « Reset tab » : les parties de l'onglet retirées (Presets : les parties des cartes
 *  appliquées). `changed` = false quand il n'y a rien à remettre à zéro. */
export function resetTabFx(fx: ClipFx | undefined, tab: RetouchTab, o?: { still?: boolean }): { next: ClipFx | undefined; changed: boolean } {
  const c = readFx({ fx });
  if (!c) return { next: undefined, changed: false };
  if (tab === "presets") {
    const on = RETOUCH_PRESETS.filter((card) => cardActive(c, card, o));
    if (!on.length) return { next: c, changed: false };
    let next: ClipFx | undefined = c;
    for (const card of on) next = removeCard(next, card, o);
    return { next, changed: true };
  }
  const parts = TAB_PARTS[tab].filter((p) => c[p] !== undefined);
  if (!parts.length) return { next: c, changed: false };
  const base: Obj = { ...c };
  for (const p of parts) delete base[p];
  return { next: normalizeFx(base, "lenient"), changed: true };
}

// ── Écritures (opérations pures de ops.ts) ──────────────────────────────

/** fx canonique d'un clip dans un projet (lu au moment de l'opération, jamais celui du rendu). */
export function fxOf(p: Project, id: string): ClipFx | undefined {
  const ref = findItem(p, id);
  return ref && ref.item.type === "media" ? readFx(ref.item) : undefined;
}

/** Toute modification rallume une retouche mise en pause (sinon rien ne bougerait à l'écran). */
function withOn(p: Project, id: string, patch: ClipFxPatch): ClipFxPatch {
  return fxOf(p, id)?.on === false && patch.on === undefined ? { ...patch, on: true } : patch;
}

/** Applique un patch (une valeur, un groupe) au clip ; rallume la retouche si besoin. */
export function patchClip(p: Project, id: string, patch: ClipFxPatch): Project {
  return setFx(p, { id, fx: withOn(p, id, patch) });
}

/** Remplace le fx du clip par `next` (carte, puce, remise à zéro), via un patch complet.
 *  `turnOn` : la retouche se rallume. Photo : la stabilisation déjà enregistrée n'est pas réécrite
 *  (setFx refuse d'en DEMANDER une sur une photo). */
export function replaceClipFx(p: Project, id: string, next: ClipFx | undefined, o?: { still?: boolean; turnOn?: boolean }): Project {
  let n = next;
  if (n && o?.turnOn && n.on === false) {
    const { on: _on, ...rest } = n;
    void _on;
    n = rest;
  }
  const patch = replaceFxPatch(n);
  if (!patch) return setFx(p, { id, fx: null });
  if (o?.still && patch.stabilize) {
    const { stabilize: _s, ...rest } = patch;
    void _s;
    return setFx(p, { id, fx: rest });
  }
  return setFx(p, { id, fx: patch });
}

/** Nouvelle graine de fuite de lumière (« Shuffle »), toujours différente de l'actuelle. */
export function nextLeakSeed(cur: number, rnd: () => number = Math.random): number {
  for (let i = 0; i < 8; i++) {
    const s = Math.floor(rnd() * 10000) % 10000;
    if (s !== cur) return s;
  }
  return (cur + 1 + Math.floor(rnd() * 9998)) % 10000;
}

// ── Affichage des nombres ───────────────────────────────────────────────

/** +24 / -10 / 0 (curseurs à deux sens). */
export function fmtSigned(v: number): string {
  const r = Math.round(v);
  return r > 0 ? `+${r}` : String(r);
}
export const fmtInt = (v: number): string => String(Math.round(v));
export const fmtDeg = (v: number): string => `${Math.round(v)}°`;
export const fmtPct = (v: number): string => `${Math.round(v)}%`;

// ── Traduction ──────────────────────────────────────────────────────────

/** t() avec un contexte facultatif : en français, « Texte (ctx) » d'abord, puis « Texte ».
 *  En anglais, toujours le texte tel quel. */
export function tr(text: string, locale: Locale, ctx?: string): string {
  return tc(text, ctx, locale);
}

/** Phrase d'état venue du pont, nombres déjà posés (« Analyzing the body… 42% ») : clé exacte,
 *  sinon le modèle « {n} » (un nombre) ou « {i}/{n} » (deux nombres) du dictionnaire. */
export function trStatus(text: string | null | undefined, locale: Locale): string {
  if (!text) return "";
  if (locale === "en") return text;
  const exact = t(text, locale);
  if (exact !== text) return exact;
  const nums: string[] = [];
  const names = ["{i}", "{n}"];
  const count = (text.match(/\d+/g) ?? []).length;
  if (count < 1 || count > 2) return text;
  const tpl = text.replace(/\d+/g, (d) => {
    nums.push(d);
    return count === 1 ? "{n}" : names[nums.length - 1];
  });
  const fr = t(tpl, locale);
  if (fr === tpl) return text;
  return count === 1 ? fr.replace("{n}", nums[0]) : fr.replace("{i}", nums[0]).replace("{n}", nums[1]);
}
