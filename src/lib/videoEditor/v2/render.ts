// Éditeur vidéo v2 — dessin d'une frame.
//
// `renderFrame(ctx, W, H, frame, sources)` dessine la liste de calques produite
// par evaluate.ts sur un Canvas 2D (aperçu) ou un OffscreenCanvas (export) :
// LA MÊME fonction pour les deux, d'où la parité au pixel près (à la
// résolution près : toutes les mesures sont des fractions du cadre).
//
// Canvas 2D (pas de WebGL ici) : identique dans tous les navigateurs,
// accéléré par le GPU dans Chrome/Safari, et suffisant pour les filtres et
// effets d'Edits. Les traitements au pixel (chroma key) ne tournent que
// quand ils sont demandés, sur un petit canvas de travail.
// Seule exception, facultative : l'étage Retouch par calque (`sources.fx`,
// spec docs/video-fx §12.1). Le moteur WebGL2 vit hors de ce module, chargé à la
// demande par fx-bridge.ts (jamais importé ici) ; il rend l'image du calque
// retouchée, que ce module dessine ensuite exactement comme l'image d'origine
// (même géométrie, réglages, filtres, effets et transitions par-dessus). Sans
// fx, ou sans crochet, le rendu classique est inchangé à l'octet près
// (__tests__/render-fx.test.ts).
//
// Ce module ne touche au DOM qu'à l'appel (jamais à l'import) : ops.ts
// l'importe pour la liste des filtres, y compris côté serveur et en test.
import type { CaptionLayer, Frame, MediaLayer, TextLayer, TransitionLayer } from "./evaluate";
import type { Adjust, ChromaKey, Crop, MediaRef, TextStyle, TransitionKind } from "./model";

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

/** Ce que l'appelant fournit pour chaque calque média. */
export interface FrameSources {
  /** Image à dessiner (vidéo positionnée au bon temps, photo, VideoFrame,
   *  canvas…) ; null = pas prête (le calque est sauté). */
  image(layer: MediaLayer): CanvasImageSource | null | undefined;
  /** Masque de détourage (alpha) aligné sur l'image source entière — fourni
   *  par la segmentation (étape 2). Absent : l'image est dessinée telle quelle. */
  mask?(layer: MediaLayer): CanvasImageSource | null | undefined;
  /** Étage Retouch par calque (fx-bridge.ts) : image traitée de `req`, à req.outW×req.outH.
   *  null = calque dessiné comme avant. Le canvas rendu ne vaut que jusqu'au prochain appel. */
  fx?(layer: MediaLayer, req: LayerFxRequest): LayerFxResult | null | undefined;
}

export interface RenderOptions {
  /** Ne pas dessiner cet élément (ex. texte en cours d'édition sur l'aperçu). */
  skipItemId?: string;
}

/** Ce que l'étage Retouch reçoit pour un calque média (après incrustation / détourage). */
export interface LayerFxRequest {
  /** Image à traiter et sa partie utile (px de `src`). */
  src: CanvasImageSource; crop: CropPx;
  /** Partie du média ENTIER que `src` montre (média entier = {0,0,1,1} ; après incrustation = recadrage du clip). */
  srcRect: Crop;
  /** Partie du média montrée par le calque (recadrage du clip, sinon le média entier). */
  region: Crop;
  /** Taille d'affichage du média entier (px). */
  srcSize: { w: number; h: number };
  /** Taille de traitement (fxOutSize) et cadre de destination. */
  outW: number; outH: number; frameW: number; frameH: number;
  /** px de sortie → px du cadre (fxToFrame, ordre de setTransform). */
  toFrame: [number, number, number, number, number, number];
  /** Temps de la timeline (s) : graines du grain et des fuites de lumière. */
  timelineTime: number;
}
/** Image retouchée à dessiner à la place de la source (même géométrie). */
export interface LayerFxResult { canvas: CanvasImageSource; crop: CropPx }

// ── Filtres ─────────────────────────────────────────────────────────────

export interface ColorOverlay {
  color: string;
  /** Mode de fusion Canvas (overlay, soft-light, multiply, screen…). */
  mode: GlobalCompositeOperation;
  alpha: number;
}

/** Recette d'un filtre : fonctions CSS `filter` + calques de couleur fusionnés. */
export interface FilterRecipe {
  brightness?: number;
  contrast?: number;
  saturate?: number;
  sepia?: number;
  grayscale?: number;
  /** Degrés. */
  hueRotate?: number;
  overlays?: ColorOverlay[];
  /** 0..1 */
  vignette?: number;
}

export interface FilterPreset {
  id: string;
  name: string;
  recipe: FilterRecipe;
}

const ov = (color: string, mode: GlobalCompositeOperation, alpha: number): ColorOverlay => ({ color, mode, alpha });

/** Préréglages proches des filtres Instagram (recettes inspirées de CSSgram,
 *  réglées à l'œil sur des Reels). L'intensité les mélange avec l'original. */
export const FILTER_PRESETS: FilterPreset[] = [
  { id: "none", name: "Normal", recipe: {} },
  { id: "clarendon", name: "Clarendon", recipe: { contrast: 1.2, saturate: 1.35, overlays: [ov("rgb(127,187,227)", "overlay", 0.2)] } },
  { id: "juno", name: "Juno", recipe: { contrast: 1.15, saturate: 1.4, sepia: 0.08, brightness: 1.05, overlays: [ov("rgb(240,192,96)", "soft-light", 0.18)] } },
  { id: "lark", name: "Lark", recipe: { contrast: 0.9, brightness: 1.08, saturate: 1.1, overlays: [ov("rgb(34,37,63)", "color-dodge", 1), ov("rgb(242,242,242)", "darken", 0.8)] } },
  { id: "gingham", name: "Gingham", recipe: { brightness: 1.05, hueRotate: -10, overlays: [ov("rgb(230,230,250)", "soft-light", 1)] } },
  { id: "valencia", name: "Valencia", recipe: { contrast: 1.08, brightness: 1.08, sepia: 0.08, overlays: [ov("rgb(58,3,57)", "exclusion", 0.5)] } },
  { id: "reyes", name: "Reyes", recipe: { sepia: 0.22, brightness: 1.1, contrast: 0.85, saturate: 0.75, overlays: [ov("rgb(239,205,173)", "soft-light", 0.5)] } },
  { id: "ludwig", name: "Ludwig", recipe: { contrast: 1.05, saturate: 1.1, brightness: 1.05, overlays: [ov("rgb(125,105,24)", "overlay", 0.12)], vignette: 0.25 } },
  { id: "aden", name: "Aden", recipe: { hueRotate: -20, contrast: 0.9, saturate: 0.85, brightness: 1.2, overlays: [ov("rgb(66,10,14)", "darken", 0.2)] } },
  { id: "slumber", name: "Slumber", recipe: { saturate: 0.66, brightness: 1.05, overlays: [ov("rgb(69,41,12)", "lighten", 0.4), ov("rgb(125,105,24)", "soft-light", 0.5)] } },
  { id: "crema", name: "Crema", recipe: { contrast: 0.9, saturate: 0.9, sepia: 0.15, brightness: 1.05, overlays: [ov("rgb(232,215,195)", "multiply", 0.2)] } },
  { id: "nashville", name: "Nashville", recipe: { sepia: 0.2, contrast: 1.2, brightness: 1.05, saturate: 1.2, overlays: [ov("rgb(247,176,153)", "darken", 0.56), ov("rgb(0,70,150)", "lighten", 0.4)] } },
  { id: "perpetua", name: "Perpetua", recipe: { overlays: [ov("rgb(0,91,154)", "soft-light", 0.3), ov("rgb(230,193,61)", "soft-light", 0.25)] } },
  { id: "earlybird", name: "Earlybird", recipe: { contrast: 0.9, sepia: 0.2, overlays: [ov("rgb(208,186,142)", "overlay", 0.6)], vignette: 0.3 } },
  { id: "hudson", name: "Hudson", recipe: { brightness: 1.2, contrast: 0.9, saturate: 1.1, overlays: [ov("rgb(166,177,255)", "multiply", 0.3)] } },
  { id: "xpro2", name: "X-Pro II", recipe: { sepia: 0.3, contrast: 1.1, overlays: [ov("rgb(230,231,224)", "color-burn", 0.4)], vignette: 0.6 } },
  { id: "lofi", name: "Lo-Fi", recipe: { saturate: 1.1, contrast: 1.5, vignette: 0.45 } },
  { id: "moon", name: "Moon", recipe: { grayscale: 1, contrast: 1.1, brightness: 1.1, overlays: [ov("rgb(160,160,160)", "soft-light", 1), ov("rgb(56,56,56)", "lighten", 1)] } },
  { id: "inkwell", name: "Inkwell", recipe: { sepia: 0.3, contrast: 1.1, brightness: 1.1, grayscale: 1 } },
  { id: "willow", name: "Willow", recipe: { grayscale: 0.5, contrast: 0.95, brightness: 0.9, overlays: [ov("rgb(212,169,175)", "overlay", 0.4)] } },
];
export const FILTER_IDS: readonly string[] = FILTER_PRESETS.map((f) => f.id);
const FILTERS = new Map(FILTER_PRESETS.map((f) => [f.id, f.recipe]));

// ── Polices ─────────────────────────────────────────────────────────────

export interface TextFont {
  /** Nom stocké dans TextStyle.font. */
  name: string;
  /** Pile CSS utilisée pour dessiner. */
  css: string;
  /** Famille Google Fonts (paramètre css2) quand elle est chargée de là. */
  google?: string;
  /** Graisse du texte non gras (400 par défaut). */
  weight?: number;
  /** Fichier woff2 chargé par FontFace sous le nom `face` (polices d'Instagram). */
  file?: string;
  face?: string;
  /** Police dessinée quand le texte est en gras (sinon gras de synthèse). */
  boldAs?: string;
  /** Ancien nom gardé pour les projets existants, absent des menus. */
  hidden?: boolean;
}

/** Polices d'Instagram, sous les noms du menu de l'app Edits (Adam, 09/11/2026) :
 *  fichiers des sites publics d'Instagram (instagram.com, edits.instagram.com,
 *  about.instagram.com), servis par le CRM (public/fonts/ig, CORS ouvert pour
 *  le Content Tracker et l'aperçu du connecteur Claude). Modern = Instagram Sans
 *  Condensed Regular, Modern Bold = Condensed Bold, Classic = Instagram Sans
 *  Bold : les mêmes fichiers qu'Instagram. Classic Medium / Light = Instagram
 *  Sans UI Medium / Light, les plus proches publiées (celles d'Edits restent
 *  dans l'app). « Instagram Sans » (ancien défaut) se dessine en Modern. */
const IG_FONTS = "/video-editor/fonts/ig/"; // Lab (LE2) : seulement pour un projet avec du texte ; la retouche de la lightbox n'en a pas, les polices ne sont donc pas livrées (public/video-editor retiré)
const MODERN_CSS = '"IG Modern", "Roboto Condensed", "Arial Narrow", sans-serif';
export const TEXT_FONTS: TextFont[] = [
  { name: "Modern", css: MODERN_CSS, face: "IG Modern", file: `${IG_FONTS}modern.woff2`, boldAs: "Modern Bold" },
  { name: "Modern Bold", css: '"IG Modern Bold", "Roboto Condensed", "Arial Narrow", sans-serif', face: "IG Modern Bold", file: `${IG_FONTS}modern-bold.woff2` },
  { name: "Classic", css: '"IG Classic", "Inter", "Helvetica Neue", Arial, sans-serif', face: "IG Classic", file: `${IG_FONTS}classic.woff2` },
  { name: "Classic Medium", css: '"IG Classic Medium", "Inter", "Helvetica Neue", Arial, sans-serif', face: "IG Classic Medium", file: `${IG_FONTS}classic-medium.woff2`, boldAs: "Classic" },
  { name: "Classic Light", css: '"IG Classic Light", "Inter", "Helvetica Neue", Arial, sans-serif', face: "IG Classic Light", file: `${IG_FONTS}classic-light.woff2`, boldAs: "Classic" },
  { name: "Instagram Sans", css: MODERN_CSS, face: "IG Modern", file: `${IG_FONTS}modern.woff2`, boldAs: "Modern Bold", hidden: true },
  { name: "Inter", css: '"Inter", "Helvetica Neue", Arial, sans-serif', google: "Inter:ital,wght@0,400;0,700;1,400;1,700" },
  { name: "Roboto Condensed", css: '"Roboto Condensed", "Arial Narrow", sans-serif', google: "Roboto+Condensed:ital,wght@0,400;0,600;0,700;1,400;1,600;1,700" },
  { name: "Bebas Neue", css: '"Bebas Neue", Impact, sans-serif', google: "Bebas+Neue" },
  { name: "Playfair Display", css: '"Playfair Display", Georgia, serif', google: "Playfair+Display:ital,wght@0,400;0,700;1,400;1,700" },
  { name: "Pacifico", css: '"Pacifico", cursive', google: "Pacifico" },
  { name: "Courier Prime", css: '"Courier Prime", "Courier New", monospace', google: "Courier+Prime:ital,wght@0,400;0,700;1,400;1,700" },
  { name: "Comic Neue", css: '"Comic Neue", "Comic Sans MS", cursive', google: "Comic+Neue:ital,wght@0,400;0,700;1,400;1,700" },
  { name: "Archivo Black", css: '"Archivo Black", "Arial Black", sans-serif', google: "Archivo+Black" },
  { name: "Helvetica Neue", css: '"Helvetica Neue", Helvetica, Arial, sans-serif' },
  { name: "Georgia", css: "Georgia, serif" },
  { name: "Impact", css: "Impact, sans-serif" },
];
const FONT_CSS = new Map(TEXT_FONTS.map((f) => [f.name, f.css]));
const FONT_WEIGHT = new Map(TEXT_FONTS.map((f) => [f.name, f.weight ?? 400]));
const FONT_BOLD = new Map(TEXT_FONTS.flatMap((f) => (f.boldAs ? [[f.name, f.boldAs] as const] : [])));
/** Polices proposées dans les menus. */
export const MENU_FONTS = TEXT_FONTS.filter((f) => !f.hidden);

export function fontStack(name: string): string {
  return FONT_CSS.get(name) ?? `"${name.replace(/"/g, "")}", "Inter", sans-serif`;
}

/** Pile CSS et graisse dessinées : en gras, la version grasse de la police
 *  quand elle existe (Modern → Modern Bold), sinon 700. */
export function fontFor(style: { font: string; bold?: boolean }): { family: string; weight: number } {
  const bold = style.bold ? FONT_BOLD.get(style.font) : undefined;
  if (bold) return { family: fontStack(bold), weight: FONT_WEIGHT.get(bold) ?? 400 };
  return { family: fontStack(style.font), weight: style.bold ? 700 : FONT_WEIGHT.get(style.font) ?? 400 };
}

let fontsReady: Promise<void> | null = null;

/** Charge une fois les polices Google (feuille css2) et attend qu'elles soient
 *  prêtes : sans ça, le premier rendu (et surtout l'export) dessinerait le
 *  texte dans la police de repli. Ne bloque jamais plus de ~5 s (hors ligne). */
/** Émojis Apple (Adam, 26/10/2026 : « jamais d'emoji Android, uniquement des emojis Apple ») :
 *  le module partagé apple-emoji.js du Content Tracker (chargé par le tableau de bord) dessine
 *  chaque émoji en image Apple sur tous les canvas. Ici : précharge les émojis de TOUS les textes
 *  du projet (calques texte, sous-titres) avant un export. */
type AppleEmojiApi = { prepare(t: string[]): Promise<unknown>; ensure(t: string[], ms?: number): Promise<boolean> };
const appleEmoji = (): AppleEmojiApi | undefined =>
  typeof window !== "undefined" ? (window as unknown as { AppleEmoji?: AppleEmojiApi }).AppleEmoji : undefined;
function projectTexts(project: unknown): string[] {
  const texts: string[] = [];
  const walk = (v: unknown, k?: string): void => {
    if (typeof v === "string") { if (k === "text" || k === "w") texts.push(v); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x));
    else if (v && typeof v === "object") for (const [kk, vv] of Object.entries(v)) walk(vv, kk);
  };
  walk(project);
  return texts;
}
// Le tableau de bord charge déjà le module (app/dashboard/layout.tsx) ; s'il n'est pas encore là
// au moment d'un export, on le charge ici et on l'attend.
const APPLE_EMOJI_SRC = "/video-editor/vendor/apple-emoji.js?v=20261116a"; // Lab (LE2) : idem, texte seulement (non livré)
let appleEmojiLoading: Promise<AppleEmojiApi | undefined> | null = null;
function loadAppleEmoji(): Promise<AppleEmojiApi | undefined> {
  const now = appleEmoji();
  if (now || typeof document === "undefined") return Promise.resolve(now);
  appleEmojiLoading ??= new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = APPLE_EMOJI_SRC;
    s.setAttribute("data-sources", "own"); // notre stockage seulement (CSP du CRM)
    s.async = true;
    s.onload = () => resolve(appleEmoji());
    s.onerror = () => { appleEmojiLoading = null; resolve(undefined); };
    document.head.appendChild(s);
  });
  return appleEmojiLoading;
}
export async function prepareEmojis(project: unknown): Promise<unknown> {
  const ae = await loadAppleEmoji();
  return ae ? ae.prepare(projectTexts(project)) : undefined;
}
/** Export : TOUS les émojis du projet en version Apple (30 s au plus), sinon on refuse
 *  d'exporter — l'émoji de l'appareil ne doit jamais être gravé dans la vidéo. */
export async function ensureEmojis(project: unknown): Promise<void> {
  const texts = projectTexts(project);
  if (!texts.some((t) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{1FA70}-\u{1FAFF}]/u.test(t))) return; // aucun émoji
  const ae = await loadAppleEmoji();
  if (!ae || !(await ae.ensure(texts))) {
    throw new Error("The Apple emojis couldn't load (network) — try again in a moment.");
  }
}

export function loadFonts(): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  fontsReady ??= (async () => {
    const withTimeout = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<void>((r) => setTimeout(r, ms))]);
    if (!document.querySelector("link[data-editor-fonts]")) {
      const families = TEXT_FONTS.filter((f) => f.google).map((f) => `family=${f.google}`).join("&");
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = `https://fonts.googleapis.com/css2?${families}&display=swap`;
      link.setAttribute("data-editor-fonts", "1");
      const loaded = new Promise<void>((resolve) => { link.onload = () => resolve(); link.onerror = () => resolve(); });
      document.head.appendChild(link);
      await withTimeout(loaded, 4000);
    }
    if (!document.fonts) return;
    const loads: Promise<unknown>[] = [];
    const faces = new Set<string>();
    for (const f of TEXT_FONTS) {
      if (!f.file || !f.face || faces.has(f.face) || typeof FontFace === "undefined") continue;
      faces.add(f.face);
      const ff = new FontFace(f.face, `url(${f.file}) format("woff2")`);
      document.fonts.add(ff);
      loads.push(ff.load().catch(() => null));
    }
    for (const f of TEXT_FONTS) {
      if (!f.google) continue;
      const fam = f.name;
      const weights = fam === "Roboto Condensed" ? [400, 600, 700] : [400, 700];
      for (const w of weights) loads.push(document.fonts.load(`${w} 48px "${fam}"`).catch(() => null));
    }
    await withTimeout(Promise.all(loads), 5000);
  })();
  return fontsReady;
}

// ── Outils ──────────────────────────────────────────────────────────────

interface Scratch { canvas: AnyCanvas; ctx: Ctx2D }
const pool = new Map<string, Scratch>();
const POOL_MAX = 24;

function createCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Canvas de travail réutilisé (un par nom et par taille — l'aperçu et un
 *  export en cours n'ont pas la même taille : pas de réallocation à chaque frame). */
function scratch(name: string, w: number, h: number, readback = false): Scratch {
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));
  const key = `${name}:${w}x${h}`;
  let s = pool.get(key);
  if (s) {
    pool.delete(key);
    pool.set(key, s);
    const c = s.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    c.filter = "none";
    c.shadowColor = "transparent";
    c.clearRect(0, 0, w, h);
    return s;
  }
  const canvas = createCanvas(w, h);
  const ctx = (canvas as OffscreenCanvas).getContext("2d", { willReadFrequently: readback }) as Ctx2D | null;
  if (!ctx) throw new Error("Canvas 2D is not available.");
  s = { canvas, ctx };
  pool.set(key, s);
  while (pool.size > POOL_MAX) {
    const oldest = pool.keys().next().value;
    if (oldest === undefined) break;
    pool.delete(oldest);
  }
  return s;
}

/** Oublie un canvas de travail (ex. « contaminé » par une source sans CORS :
 *  getImageData y échouerait ensuite même pour des sources propres). */
function dropScratch(name: string, w: number, h: number) {
  pool.delete(`${name}:${Math.max(1, Math.round(w))}x${Math.max(1, Math.round(h))}`);
}

function sourceSize(src: CanvasImageSource, media?: MediaRef): { w: number; h: number } {
  let w = 0, h = 0;
  if (typeof HTMLVideoElement !== "undefined" && src instanceof HTMLVideoElement) { w = src.videoWidth; h = src.videoHeight; }
  else if (typeof HTMLImageElement !== "undefined" && src instanceof HTMLImageElement) { w = src.naturalWidth; h = src.naturalHeight; }
  else if (typeof VideoFrame !== "undefined" && src instanceof VideoFrame) { w = src.displayWidth; h = src.displayHeight; }
  else {
    const s = src as { width?: unknown; height?: unknown };
    if (typeof s.width === "number" && typeof s.height === "number") { w = s.width; h = s.height; }
  }
  if (!(w > 0 && h > 0)) { w = media?.width ?? 0; h = media?.height ?? 0; }
  return { w, h };
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const fract = (x: number) => x - Math.floor(x);
const hash = (n: number) => fract(Math.sin(n * 12.9898 + 78.233) * 43758.5453);
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);

function rrect(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function luminance(color: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

function resetCtx(ctx: Ctx2D) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = "none";
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
}

// ── Couleur : filtre + réglages ─────────────────────────────────────────

function lerp1(v: number | undefined, k: number) {
  return v === undefined ? 1 : 1 + (v - 1) * k;
}

/** Chaîne `ctx.filter` d'un élément : préréglage (mélangé à son intensité) puis réglages. */
export function cssFilterOf(it: { filter: string; filterIntensity: number; adjust: Adjust }, extraBlurPx = 0): string {
  const parts: string[] = [];
  const r = FILTERS.get(it.filter);
  const k = clamp01(it.filterIntensity);
  if (r && k > 0) {
    if (r.grayscale) parts.push(`grayscale(${r.grayscale * k})`);
    if (r.sepia) parts.push(`sepia(${r.sepia * k})`);
    if (r.hueRotate) parts.push(`hue-rotate(${r.hueRotate * k}deg)`);
    if (r.brightness !== undefined) parts.push(`brightness(${lerp1(r.brightness, k)})`);
    if (r.contrast !== undefined) parts.push(`contrast(${lerp1(r.contrast, k)})`);
    if (r.saturate !== undefined) parts.push(`saturate(${lerp1(r.saturate, k)})`);
  }
  const a = it.adjust;
  if (a.brightness) parts.push(`brightness(${1 + a.brightness / 200})`);
  if (a.contrast || a.sharpen) parts.push(`contrast(${(1 + a.contrast / 200) * (1 + a.sharpen / 600)})`);
  if (a.saturation) parts.push(`saturate(${1 + a.saturation / 100})`);
  if (extraBlurPx > 0.05) parts.push(`blur(${extraBlurPx.toFixed(2)}px)`);
  return parts.length ? parts.join(" ") : "none";
}

/** Calques de couleur (préréglage + température, teinte, hautes lumières, ombres). */
function colorOverlaysOf(it: { filter: string; filterIntensity: number; adjust: Adjust }): ColorOverlay[] {
  const out: ColorOverlay[] = [];
  const r = FILTERS.get(it.filter);
  const k = clamp01(it.filterIntensity);
  if (r?.overlays && k > 0) for (const o of r.overlays) out.push({ ...o, alpha: o.alpha * k });
  const a = it.adjust;
  if (a.temperature > 0) out.push(ov("rgb(255,150,40)", "soft-light", (a.temperature / 100) * 0.55));
  if (a.temperature < 0) out.push(ov("rgb(40,130,255)", "soft-light", (-a.temperature / 100) * 0.55));
  if (a.tint > 0) out.push(ov("rgb(255,60,200)", "soft-light", (a.tint / 100) * 0.45));
  if (a.tint < 0) out.push(ov("rgb(60,255,110)", "soft-light", (-a.tint / 100) * 0.45));
  if (a.highlights > 0) out.push(ov("rgb(255,255,255)", "overlay", (a.highlights / 100) * 0.25));
  if (a.highlights < 0) out.push(ov("rgb(190,190,190)", "darken", (-a.highlights / 100) * 0.6));
  if (a.shadows > 0) out.push(ov("rgb(70,70,70)", "lighten", (a.shadows / 100) * 0.7));
  if (a.shadows < 0) out.push(ov("rgb(0,0,0)", "overlay", (-a.shadows / 100) * 0.35));
  return out.filter((o) => o.alpha > 0.001);
}

function vignetteOf(it: { filter: string; filterIntensity: number; adjust: Adjust }): number {
  const r = FILTERS.get(it.filter);
  const fromFilter = (r?.vignette ?? 0) * clamp01(it.filterIntensity);
  return clamp01(Math.max(fromFilter, it.adjust.vignette / 100));
}

function drawVignette(ctx: Ctx2D, W: number, H: number, amount: number, op: GlobalCompositeOperation) {
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.hypot(W, H) / 2);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${0.85 * amount})`);
  ctx.save();
  resetCtx(ctx);
  ctx.globalCompositeOperation = op;
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// ── Géométrie d'un calque média ─────────────────────────────────────────

export interface CropPx { sx: number; sy: number; sw: number; sh: number }
export interface Geo { cx: number; cy: number; dw: number; dh: number; rot: number; flipH: boolean; flipV: boolean }

function cropPx(c: Crop | undefined, size: { w: number; h: number }): CropPx {
  if (!c) return { sx: 0, sy: 0, sw: size.w, sh: size.h };
  return { sx: c.x * size.w, sy: c.y * size.h, sw: Math.max(1, c.w * size.w), sh: Math.max(1, c.h * size.h) };
}

/** Position, taille et rotation à l'écran (effets géométriques compris). */
function geometry(W: number, H: number, crop: CropPx, layer: MediaLayer): Geo {
  const tf = layer.transform;
  const base = layer.item.fit === "fill" ? Math.max(W / crop.sw, H / crop.sh) : Math.min(W / crop.sw, H / crop.sh);
  let scale = tf.scale, dx = 0, dy = 0, rot = tf.rotation;
  const ph = layer.effect.phase;
  switch (layer.effect.kind) {
    case "shake": {
      const step = Math.floor(ph * 24);
      dx = (hash(step) * 2 - 1) * 0.015;
      dy = (hash(step + 7) * 2 - 1) * 0.015;
      rot += (hash(step + 13) * 2 - 1) * 1.2;
      scale *= 1.05; // cache les bords pendant la secousse
      break;
    }
    case "bounce": {
      const k = Math.abs(Math.sin(ph * Math.PI * 2.2));
      dy = -k * 0.03;
      scale *= 1 + 0.03 * k;
      break;
    }
    case "zoomPulse":
      scale *= 1 + 0.08 * (0.5 - 0.5 * Math.cos((2 * Math.PI * ph) / 0.75));
      break;
    case "rgbSplit":
    case "vhs":
      scale *= 1.03; // les canaux décalés laisseraient une bande colorée sur les bords
      break;
  }
  const s = base * scale;
  return { cx: (tf.x + dx) * W, cy: (tf.y + dy) * H, dw: crop.sw * s, dh: crop.sh * s, rot, flipH: tf.flipH, flipV: tf.flipV };
}

function drawGeo(ctx: Ctx2D, src: CanvasImageSource, crop: CropPx, g: Geo) {
  ctx.translate(g.cx, g.cy);
  if (g.rot) ctx.rotate((g.rot * Math.PI) / 180);
  if (g.flipH || g.flipV) ctx.scale(g.flipH ? -1 : 1, g.flipV ? -1 : 1);
  ctx.drawImage(src, crop.sx, crop.sy, crop.sw, crop.sh, -g.dw / 2, -g.dh / 2, g.dw, g.dh);
}

/** Taille de traitement de l'étage Retouch : la taille dessinée, plafonnée à 1,2 × l'aire
 *  du cadre et à 4096 px de côté. Un clip plein cadre donne exactement W×H (dessin 1:1). */
export function fxOutSize(geo: Geo, W: number, H: number): { w: number; h: number } {
  const aw = Math.abs(geo.dw), ah = Math.abs(geo.dh);
  const k = Math.min(1, Math.sqrt((1.2 * W * H) / Math.max(1, aw * ah)), 4096 / Math.max(aw, ah));
  return { w: Math.max(1, Math.round(aw * k)), h: Math.max(1, Math.round(ah * k)) };
}

/** px de sortie de l'étage Retouch → px du cadre : T(cx, cy)·R(rot)·F(flipH, flipV)·
 *  [dw/outW, 0, −dw/2 ; 0, dh/outH, −dh/2], la même transformation que drawGeo. */
export function fxToFrame(geo: Geo, outW: number, outH: number): [number, number, number, number, number, number] {
  const r = (geo.rot * Math.PI) / 180;
  const cos = geo.rot ? Math.cos(r) : 1, sin = geo.rot ? Math.sin(r) : 0;
  const fx = geo.flipH ? -1 : 1, fy = geo.flipV ? -1 : 1;
  const sx = geo.dw / Math.max(1, outW), sy = geo.dh / Math.max(1, outH);
  const ex = -geo.dw / 2, ey = -geo.dh / 2;
  return [
    cos * fx * sx, sin * fx * sx,
    -sin * fy * sy, cos * fy * sy,
    geo.cx + cos * fx * ex - sin * fy * ey, geo.cy + sin * fx * ex + cos * fy * ey,
  ];
}

function coversFrame(g: Geo, W: number, H: number): boolean {
  if (Math.abs(Math.sin((g.rot * Math.PI) / 180)) > 1e-6) return false;
  const tol = 0.5;
  return g.cx - g.dw / 2 <= tol && g.cx + g.dw / 2 >= W - tol && g.cy - g.dh / 2 <= tol && g.cy + g.dh / 2 >= H - tol;
}

// ── Chroma key et détourage ─────────────────────────────────────────────

const CHROMA_MAX = 1920;

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Fond vert/bleu → transparent, pixel par pixel dans l'espace CbCr (la
 *  luminosité n'entre pas en compte : les ombres sur le fond partent aussi),
 *  avec une suppression du débordement de couleur sur les bords. Traité à la
 *  taille d'affichage (plafonnée) : même rendu relatif en aperçu et à l'export. */
function chromaKeyed(src: CanvasImageSource, crop: CropPx, key: ChromaKey, dw: number, dh: number): { canvas: AnyCanvas; crop: CropPx } | null {
  let w = Math.min(Math.abs(dw), crop.sw), h = Math.min(Math.abs(dh), crop.sh);
  const k = Math.min(1, CHROMA_MAX / Math.max(w, h));
  w = Math.max(1, Math.round(w * k));
  h = Math.max(1, Math.round(h * k));
  const s = scratch("chroma", w, h, true);
  s.ctx.drawImage(src, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
  let img: ImageData;
  try {
    img = s.ctx.getImageData(0, 0, w, h);
  } catch {
    // Source d'une autre origine sans CORS : on dessine sans incrustation, et
    // ce canvas désormais contaminé est remplacé au prochain appel.
    dropScratch("chroma", w, h);
    return null;
  }
  const d = img.data;
  const [kr, kg, kb] = hexRgb(key.color);
  const kcb = -0.168736 * kr - 0.331264 * kg + 0.5 * kb;
  const kcr = 0.5 * kr - 0.418688 * kg - 0.081312 * kb;
  const thr = key.similarity * 0.5 * 255 * Math.SQRT1_2 * 2;
  const blend = Math.max(1e-3, key.smoothness * 0.5 * 255 * Math.SQRT1_2 * 2);
  const spill = kg >= kr && kg >= kb ? 1 : kb >= kr && kb >= kg ? 2 : 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const cb = -0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 0.5 * r - 0.418688 * g - 0.081312 * b;
    const dist = Math.hypot(cb - kcb, cr - kcr);
    const a = key.smoothness > 0 ? clamp01((dist - thr) / blend) : dist > thr ? 1 : 0;
    if (a < 1) {
      if (spill === 1) d[i + 1] = Math.min(g, Math.max(r, b));
      else if (spill === 2) d[i + 2] = Math.min(b, Math.max(r, g));
      d[i + 3] = Math.round(d[i + 3] * a);
    }
  }
  s.ctx.putImageData(img, 0, 0);
  return { canvas: s.canvas, crop: { sx: 0, sy: 0, sw: w, sh: h } };
}

/** Applique un masque de détourage (aligné sur l'image source entière). */
function masked(src: CanvasImageSource, crop: CropPx, size: { w: number; h: number }, mask: CanvasImageSource, dw: number, dh: number): { canvas: AnyCanvas; crop: CropPx } {
  const w = Math.max(1, Math.round(Math.min(Math.abs(dw), crop.sw)));
  const h = Math.max(1, Math.round(Math.min(Math.abs(dh), crop.sh)));
  const s = scratch("mask", w, h);
  s.ctx.drawImage(src, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
  const ms = sourceSize(mask);
  const fx = ms.w / size.w, fy = ms.h / size.h;
  s.ctx.globalCompositeOperation = "destination-in";
  s.ctx.drawImage(mask, crop.sx * fx, crop.sy * fy, crop.sw * fx, crop.sh * fy, 0, 0, w, h);
  s.ctx.globalCompositeOperation = "source-over";
  return { canvas: s.canvas, crop: { sx: 0, sy: 0, sw: w, sh: h } };
}

// ── Calques média ───────────────────────────────────────────────────────

/** Effets qui travaillent sur l'image du calque isolée. */
const BUFFER_FX = new Set(["fisheye", "rgbSplit", "vhs", "mirrorSplit", "glow"]);

function unit(W: number, H: number) {
  return Math.min(W, H) / 1080;
}

function blurInPx(layer: MediaLayer, u: number) {
  if (layer.effect.kind !== "blurIn") return 0;
  return 28 * u * (1 - easeOut(layer.effect.phase / 0.8));
}

/** Voile plein (flash blanc, noir) des effets stroboscopiques, 0 = rien. */
function fxVeil(layer: MediaLayer): { color: string; alpha: number } | null {
  const ph = layer.effect.phase;
  if (layer.effect.kind === "flashStrobe") {
    const a = Math.max(0, 1 - fract(ph / 0.5) * 3) * 0.85;
    return a > 0.01 ? { color: "#FFFFFF", alpha: a } : null;
  }
  if (layer.effect.kind === "blackout") return fract(ph / 0.8) > 0.8 ? { color: "#000000", alpha: 1 } : null;
  return null;
}

/** Dessine un calque média sur `ctx` (avec `alpha` en plus de son opacité). */
function drawMediaLayer(ctx: Ctx2D, W: number, H: number, layer: MediaLayer, sources: FrameSources, alpha = 1, extraBlur = 0) {
  const raw = sources.image(layer);
  if (!raw) return;
  const size = sourceSize(raw, layer.media);
  if (!(size.w > 0 && size.h > 0)) return;
  let src: CanvasImageSource = raw;
  let crop = cropPx(layer.item.crop, size);
  let srcRect: Crop = { x: 0, y: 0, w: 1, h: 1 };
  const geo = geometry(W, H, crop, layer);
  if (layer.item.chromaKey) {
    const k = chromaKeyed(src, crop, layer.item.chromaKey, geo.dw, geo.dh);
    if (k) { src = k.canvas; crop = k.crop; srcRect = layer.item.crop ?? srcRect; }
  }
  if (layer.item.cutout && sources.mask) {
    const m = sources.mask(layer);
    if (m) { const r = masked(src, crop, size, m, geo.dw, geo.dh); src = r.canvas; crop = r.crop; srcRect = layer.item.crop ?? srcRect; }
  }
  if (layer.item.fx && sources.fx) {
    const o = fxOutSize(geo, W, H);
    const fxr = sources.fx(layer, { src, crop, srcRect, region: layer.item.crop ?? { x: 0, y: 0, w: 1, h: 1 }, srcSize: size,
      outW: o.w, outH: o.h, frameW: W, frameH: H, toFrame: fxToFrame(geo, o.w, o.h), timelineTime: layer.item.start + layer.local });
    if (fxr) { src = fxr.canvas; crop = fxr.crop; }
  }
  const u = unit(W, H);
  const filter = cssFilterOf(layer.item, blurInPx(layer, u) + extraBlur);
  const overlays = colorOverlaysOf(layer.item);
  const vignette = vignetteOf(layer.item);
  const veil = fxVeil(layer);
  const fx = layer.effect.kind;
  const a = clamp01(alpha * layer.opacity);
  if (a <= 0) return;
  const needsPost = overlays.length > 0 || vignette > 0 || veil !== null;
  const direct = !BUFFER_FX.has(fx) && (!needsPost || (a >= 0.999 && coversFrame(geo, W, H)));

  if (direct) {
    // Chemin rapide (cas courant : clip plein cadre) : on dessine et on fusionne
    // les calques de couleur directement — le calque couvre tout, rien en
    // dessous n'est touché.
    ctx.save();
    ctx.globalAlpha = a;
    ctx.filter = filter;
    drawGeo(ctx, src, crop, geo);
    ctx.restore();
    if (needsPost) {
      ctx.save();
      resetCtx(ctx);
      for (const o of overlays) { ctx.globalCompositeOperation = o.mode; ctx.globalAlpha = o.alpha; ctx.fillStyle = o.color; ctx.fillRect(0, 0, W, H); }
      ctx.restore();
      if (vignette > 0) drawVignette(ctx, W, H, vignette, "source-over");
      if (veil) { ctx.save(); resetCtx(ctx); ctx.globalAlpha = veil.alpha; ctx.fillStyle = veil.color; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    }
    return;
  }

  // Calque isolé : dessiné seul sur un canvas de travail, couleurs fusionnées
  // puis forme d'origine restaurée (destination-in), effets, puis composé.
  const L = scratch("layer", W, H);
  L.ctx.save();
  L.ctx.filter = filter;
  drawGeo(L.ctx, src, crop, geo);
  L.ctx.restore();
  if (overlays.length) {
    for (const o of overlays) { L.ctx.globalCompositeOperation = o.mode; L.ctx.globalAlpha = o.alpha; L.ctx.fillStyle = o.color; L.ctx.fillRect(0, 0, W, H); }
    L.ctx.globalAlpha = 1;
    L.ctx.globalCompositeOperation = "destination-in";
    L.ctx.save();
    drawGeo(L.ctx, src, crop, geo);
    L.ctx.restore();
    L.ctx.globalCompositeOperation = "source-over";
  }
  if (vignette > 0) drawVignette(L.ctx, W, H, vignette, "source-atop");
  if (veil) { L.ctx.save(); resetCtx(L.ctx); L.ctx.globalCompositeOperation = "source-atop"; L.ctx.globalAlpha = veil.alpha; L.ctx.fillStyle = veil.color; L.ctx.fillRect(0, 0, W, H); L.ctx.restore(); }
  ctx.save();
  ctx.globalAlpha = a;
  applyBufferFx(ctx, W, H, L.canvas, layer, geo, u);
  ctx.restore();
}

/** Compose l'image isolée d'un calque sur `ctx`, avec l'effet qui en a besoin. */
function applyBufferFx(ctx: Ctx2D, W: number, H: number, img: AnyCanvas, layer: MediaLayer, geo: Geo, u: number) {
  const ph = layer.effect.phase;
  switch (layer.effect.kind) {
    case "mirrorSplit": {
      ctx.drawImage(img, 0, 0, W / 2, H, 0, 0, W / 2, H);
      ctx.save();
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0, W / 2, H, 0, 0, W / 2, H);
      ctx.restore();
      return;
    }
    case "glow": {
      ctx.drawImage(img, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha *= 0.5 + 0.1 * Math.sin(ph * 4);
      ctx.filter = `blur(${(16 * u).toFixed(2)}px) brightness(1.25)`;
      ctx.drawImage(img, 0, 0);
      ctx.restore();
      return;
    }
    case "rgbSplit": {
      const o = 0.012 * W * (0.6 + 0.4 * Math.sin(ph * 6));
      ctx.drawImage(rgbSplit(img, W, H, o), 0, 0);
      return;
    }
    case "vhs": {
      const C = rgbSplit(img, W, H, 0.005 * W);
      const c = scratch("vhs", W, H);
      c.ctx.filter = `saturate(0.8) contrast(1.1) blur(${(0.6 * u).toFixed(2)}px)`;
      c.ctx.drawImage(C, 0, 0);
      c.ctx.filter = "none";
      // Bande de bruit qui défile et décale l'image, comme une cassette usée.
      const bandH = 0.045 * H, by = fract(ph * 0.35) * (H + bandH) - bandH;
      c.ctx.drawImage(C, 0, by, W, bandH, 0.015 * W, by, W, bandH);
      c.ctx.globalCompositeOperation = "source-atop";
      c.ctx.fillStyle = "rgba(0,0,0,0.18)";
      const step = Math.max(2, Math.round(4 * u));
      for (let y = 0; y < H; y += step) c.ctx.fillRect(0, y, W, Math.max(1, step / 2));
      c.ctx.fillStyle = `rgba(255,255,255,${0.04 + 0.04 * hash(Math.floor(ph * 30))})`;
      c.ctx.fillRect(0, 0, W, H);
      c.ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(c.canvas, 0, 0);
      return;
    }
    case "fisheye": {
      // Loupe « fisheye » par anneaux concentriques de plus en plus grossis
      // vers le centre : approximation bon marché d'une distorsion en barillet.
      ctx.drawImage(img, 0, 0);
      const cx = geo.cx, cy = geo.cy;
      const R = Math.hypot(Math.abs(geo.dw), Math.abs(geo.dh)) / 2;
      const N = 8;
      for (let k = 1; k <= N; k++) {
        const r = R * (1 - (k / (N + 1)) * 0.92);
        const m = 1 + 0.32 * (k / N);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.translate(cx, cy);
        ctx.scale(m, m);
        ctx.translate(-cx, -cy);
        ctx.drawImage(img, 0, 0);
        ctx.restore();
      }
      return;
    }
    default:
      ctx.drawImage(img, 0, 0);
  }
}

/** Sépare les canaux R, V, B et les recompose décalés (aberration chromatique). */
function rgbSplit(img: AnyCanvas, W: number, H: number, offset: number): AnyCanvas {
  const out = scratch("rgbOut", W, H);
  const tmp = scratch("rgbTmp", W, H);
  const channels: [string, number][] = [["#FF0000", -offset], ["#00FF00", 0], ["#0000FF", offset]];
  out.ctx.globalCompositeOperation = "lighter";
  for (const [col, dx] of channels) {
    tmp.ctx.globalCompositeOperation = "source-over";
    tmp.ctx.clearRect(0, 0, W, H);
    tmp.ctx.drawImage(img, 0, 0);
    tmp.ctx.globalCompositeOperation = "multiply";
    tmp.ctx.fillStyle = col;
    tmp.ctx.fillRect(0, 0, W, H);
    tmp.ctx.globalCompositeOperation = "destination-in";
    tmp.ctx.drawImage(img, 0, 0);
    out.ctx.drawImage(tmp.canvas, dx, 0);
  }
  out.ctx.globalCompositeOperation = "source-over";
  return out.canvas;
}

// ── Transitions ─────────────────────────────────────────────────────────

interface DrawOpts { alpha?: number; dx?: number; dy?: number; scale?: number; rot?: number; filter?: string }

function blit(ctx: Ctx2D, W: number, H: number, img: AnyCanvas, o: DrawOpts) {
  const alpha = o.alpha ?? 1;
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (o.filter) ctx.filter = o.filter;
  ctx.translate(W / 2 + (o.dx ?? 0), H / 2 + (o.dy ?? 0));
  if (o.rot) ctx.rotate((o.rot * Math.PI) / 180);
  if (o.scale !== undefined && o.scale !== 1) ctx.scale(o.scale, o.scale);
  ctx.drawImage(img, -W / 2, -H / 2);
  ctx.restore();
}

function drawTransition(ctx: Ctx2D, W: number, H: number, layer: TransitionLayer, sources: FrameSources) {
  const A = scratch("trA", W, H), B = scratch("trB", W, H);
  drawMediaLayer(A.ctx, W, H, layer.from, sources);
  drawMediaLayer(B.ctx, W, H, layer.to, sources);
  compositeTransition(ctx, W, H, layer.transition, layer.progress, A.canvas, B.canvas);
}

/** Compose l'image sortante A et l'entrante B selon la transition, à p (0..1). */
export function compositeTransition(ctx: Ctx2D, W: number, H: number, kind: TransitionKind, p: number, A: AnyCanvas, B: AnyCanvas) {
  const u = unit(W, H);
  const e = easeInOut(clamp01(p));
  const mid = Math.sin(Math.PI * clamp01(p));
  switch (kind) {
    case "fade": // fondu au noir (au fond du projet), puis depuis le noir
      if (p < 0.5) blit(ctx, W, H, A, { alpha: 1 - 2 * p });
      else blit(ctx, W, H, B, { alpha: 2 * p - 1 });
      return;
    case "slideLeft":
      blit(ctx, W, H, A, { dx: -e * W });
      blit(ctx, W, H, B, { dx: (1 - e) * W });
      return;
    case "slideUp":
      blit(ctx, W, H, A, { dy: -e * H });
      blit(ctx, W, H, B, { dy: (1 - e) * H });
      return;
    case "zoomIn":
      blit(ctx, W, H, A, { scale: 1 + e * 0.8, alpha: 1 - e });
      blit(ctx, W, H, B, { scale: 0.6 + 0.4 * e, alpha: e });
      return;
    case "zoomOut":
      blit(ctx, W, H, A, { scale: 1 - 0.4 * e, alpha: 1 - e });
      blit(ctx, W, H, B, { scale: 1.8 - 0.8 * e, alpha: e });
      return;
    case "spin":
      if (p < 0.5) { const q = easeInOut(p * 2); blit(ctx, W, H, A, { rot: q * 180, scale: 1 - 0.6 * q }); }
      else { const q = easeInOut((p - 0.5) * 2); blit(ctx, W, H, B, { rot: -(1 - q) * 180, scale: 0.4 + 0.6 * q }); }
      return;
    case "blur": {
      const f = `blur(${(40 * u * mid).toFixed(2)}px)`;
      blit(ctx, W, H, A, { alpha: 1, filter: f });
      blit(ctx, W, H, B, { alpha: e, filter: f });
      return;
    }
    case "flash":
      blit(ctx, W, H, p < 0.5 ? A : B, {});
      ctx.save();
      resetCtx(ctx);
      ctx.globalAlpha = clamp01(1 - Math.abs(2 * p - 1) * 1.2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      return;
    case "glitch": {
      const seed = Math.floor(p * 30);
      const base = p < 0.5 + (hash(seed) - 0.5) * 0.2 ? A : B;
      const other = base === A ? B : A;
      blit(ctx, W, H, base, {});
      const n = 10;
      for (let i = 0; i < n; i++) {
        if (hash(seed * 31 + i) > 0.55 * (0.4 + mid)) continue;
        const y = hash(seed * 17 + i) * H, h = (0.02 + 0.08 * hash(seed * 7 + i)) * H;
        const dx = (hash(seed * 13 + i) * 2 - 1) * 0.08 * W * mid;
        ctx.drawImage(hash(i + seed) > 0.5 ? base : other, 0, y, W, h, dx, y, W, h);
      }
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = 0.35 * mid;
      ctx.drawImage(other, 0.01 * W * mid, 0);
      ctx.restore();
      return;
    }
    case "whip": {
      const q = clamp01(p) < 0.5 ? 16 * Math.pow(p, 5) : 1 - Math.pow(-2 * p + 2, 5) / 2;
      const f = `blur(${(30 * u * mid).toFixed(2)}px)`;
      blit(ctx, W, H, A, { dx: -q * W, filter: f });
      blit(ctx, W, H, B, { dx: (1 - q) * W, filter: f });
      return;
    }
    case "dissolve":
    default:
      blit(ctx, W, H, A, {});
      blit(ctx, W, H, B, { alpha: e });
  }
}

// ── Texte ───────────────────────────────────────────────────────────────

/** Mesures du « bandeau Snapchat » relevées dans l'app (CT, 2026-09-19),
 *  valables sur une fenêtre 9:16 de même hauteur (Adam, 2026-10-06). */
export const SNAP = { font: '"Helvetica Neue", Helvetica, Arial, sans-serif', size: 0.041, band: "rgba(0,0,0,0.55)", lineH: 1.28, padY: 0.52, maxW: 0.9 };
/** Largeur maximale d'un bloc de texte (fraction du cadre), comme Instagram. */
const TEXT_MAX_W = 0.86;

/**
 * Largeur de retour à la ligne AVANT l'agrandissement du calque (pincement /
 * poignée = `transform.scale`). Le texte est mis en lignes puis agrandi : avec
 * 86 % du cadre fixes, un texte agrandi ×1,2 sortait de l'écran (Adam, 22/10 :
 * « Another night out in Miami be » à 100 % de la largeur sur un Trial Reel
 * d'Anna). On divise donc par l'agrandissement : le bloc FINI reste dans les
 * 86 %, le texte passe sur plus de lignes. Réduire (< 1) ne change rien.
 */
function wrapWidth(W: number, scale: number): number {
  return (W * TEXT_MAX_W) / Math.max(1, Math.abs(scale || 1));
}

function setFont(ctx: Ctx2D, style: TextStyle, px: number) {
  const f = fontFor(style);
  ctx.font = `${style.italic ? "italic " : ""}${f.weight} ${px}px ${f.family}`;
  ctx.letterSpacing = `${(style.letterSpacing * px).toFixed(2)}px`;
}

/** Retour à la ligne automatique (mots entiers ; un mot trop long reste seul). */
export function wrapText(ctx: Ctx2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const w of para.split(" ")) {
      const next = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(next).width > maxW) { out.push(line); line = w; }
      else line = next;
    }
    out.push(line);
  }
  return out;
}

function drawSnapBand(ctx: Ctx2D, W: number, H: number, text: string, y: number, alpha: number) {
  if (!text.trim()) return;
  const refW = Math.min(W, (H * 9) / 16);
  const px = Math.max(8, SNAP.size * refW);
  ctx.save();
  resetCtx(ctx);
  ctx.globalAlpha = alpha;
  ctx.font = `400 ${px}px ${SNAP.font}`;
  ctx.letterSpacing = "0px";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  const lines = wrapText(ctx, text, refW * SNAP.maxW);
  const lineH = px * SNAP.lineH, padY = px * SNAP.padY;
  const bandH = lines.length * lineH + padY * 2;
  const top = y * H - bandH / 2;
  ctx.fillStyle = SNAP.band;
  ctx.fillRect(0, top, W, bandH);
  ctx.fillStyle = "#FFFFFF";
  lines.forEach((line, i) => ctx.fillText(line, W / 2, top + padY + i * lineH + lineH / 2));
  ctx.restore();
}

function applyTextTransform(ctx: Ctx2D, W: number, H: number, tf: TextLayer["transform"]) {
  ctx.translate(tf.x * W, tf.y * H);
  if (tf.rotation) ctx.rotate((tf.rotation * Math.PI) / 180);
  ctx.scale(tf.scale * (tf.flipH ? -1 : 1), tf.scale * (tf.flipV ? -1 : 1));
}

function bgFill(style: TextStyle): { color: string; alpha: number } | null {
  if (style.bg === "none") return null;
  return { color: style.bgColor, alpha: style.bg === "translucent" ? 0.55 : 1 };
}

function drawTextLayer(ctx: Ctx2D, W: number, H: number, layer: TextLayer) {
  const { style, transform: tf } = layer;
  if (layer.opacity <= 0 || !layer.text) return;
  const chars = Array.from(layer.text);
  if (style.snap) return drawSnapBand(ctx, W, H, chars.slice(0, layer.visibleChars).join(""), tf.y, layer.opacity);
  const px = Math.max(4, style.size * W);
  ctx.save();
  resetCtx(ctx);
  setFont(ctx, style, px);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  // Mise en page sur le texte COMPLET : la machine à écrire ne fait pas sauter les lignes.
  const lines = wrapText(ctx, layer.text, wrapWidth(W, tf.scale));
  const widths = lines.map((l) => ctx.measureText(l).width);
  const lineH = px * style.lineHeight;
  const blockW = Math.max(1, ...widths);
  const blockH = lines.length * lineH;
  let left = layer.visibleChars;
  const visible = lines.map((l) => {
    const c = Array.from(l);
    const n = Math.max(0, Math.min(c.length, left));
    left -= c.length + 1; // +1 : l'espace ou le saut de ligne avalé par le retour à la ligne
    return c.slice(0, n).join("");
  });
  const xOf = (i: number) => (style.align === "left" ? -blockW / 2 : style.align === "right" ? blockW / 2 - widths[i] : -widths[i] / 2);
  const yOf = (i: number) => -blockH / 2 + lineH * (i + 0.5);
  applyTextTransform(ctx, W, H, tf);
  ctx.globalAlpha = layer.opacity;
  const bg = bgFill(style);
  if (bg) {
    // Bulle à la Instagram : un rectangle arrondi par ligne, réunis en UN seul
    // tracé (pas de zone plus foncée là où les lignes se chevauchent).
    const padX = px * 0.32, padY = px * 0.14, r = px * 0.3;
    ctx.beginPath();
    visible.forEach((v, i) => {
      if (!v.trim()) return;
      const w = ctx.measureText(v).width;
      rrect(ctx, xOf(i) - padX, yOf(i) - lineH / 2 - padY, w + padX * 2, lineH + padY * 2, r);
    });
    ctx.save();
    ctx.globalAlpha = layer.opacity * bg.alpha;
    ctx.fillStyle = bg.color;
    ctx.fill();
    ctx.restore();
  }
  if (style.outline) {
    ctx.lineWidth = px * 0.14;
    ctx.lineJoin = "round";
    ctx.strokeStyle = style.outlineColor;
    visible.forEach((v, i) => { if (v) ctx.strokeText(v, xOf(i), yOf(i)); });
  }
  if (style.shadow) {
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = px * 0.25 * tf.scale;
    ctx.shadowOffsetY = px * 0.06 * tf.scale;
  }
  ctx.fillStyle = style.color;
  visible.forEach((v, i) => { if (v) ctx.fillText(v, xOf(i), yOf(i)); });
  ctx.restore();
}

// ── Sous-titres ─────────────────────────────────────────────────────────

/** Taille relative d'un mot mis en valeur. */
const EMPHASIS_SCALE = 1.15;

interface WordBox { i: number; text: string; w: number; px: number }

function drawCaptionLayer(ctx: Ctx2D, W: number, H: number, layer: CaptionLayer) {
  const { style, transform: tf, item } = layer;
  if (layer.opacity <= 0 || !layer.words.length) return;
  if (style.snap) {
    // Bandeau Snapchat : même règle que le texte, le mot en cours en couleur.
    return drawSnapCaption(ctx, W, H, layer);
  }
  const px = Math.max(4, style.size * W);
  const emph = new Set(item.emphasis);
  ctx.save();
  resetCtx(ctx);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  setFont(ctx, style, px);
  const space = ctx.measureText(" ").width;
  const boxes: WordBox[] = layer.words.map((w, i) => {
    const wpx = emph.has(i) ? px * EMPHASIS_SCALE : px;
    setFont(ctx, style, wpx);
    return { i, text: w.w, w: ctx.measureText(w.w).width, px: wpx };
  });
  // Lignes (retour à la ligne mot par mot).
  const maxW = wrapWidth(W, tf.scale);
  const lines: WordBox[][] = [];
  let cur: WordBox[] = [], curW = 0;
  for (const b of boxes) {
    const add = cur.length ? space + b.w : b.w;
    if (cur.length && curW + add > maxW) { lines.push(cur); cur = [b]; curW = b.w; }
    else { cur.push(b); curW += add; }
  }
  if (cur.length) lines.push(cur);
  const lineW = lines.map((l) => l.reduce((s, b) => s + b.w, 0) + space * (l.length - 1));
  const lineH = px * style.lineHeight;
  const blockW = Math.max(1, ...lineW);
  const blockH = lines.length * lineH;
  const xOf = (i: number) => (style.align === "left" ? -blockW / 2 : style.align === "right" ? blockW / 2 - lineW[i] : -lineW[i] / 2);
  const yOf = (i: number) => -blockH / 2 + lineH * (i + 0.5);
  applyTextTransform(ctx, W, H, tf);
  ctx.globalAlpha = layer.opacity;
  const bg = bgFill(style);
  if (bg) {
    const padX = px * 0.32, padY = px * 0.14;
    ctx.beginPath();
    lines.forEach((_, i) => rrect(ctx, xOf(i) - padX, yOf(i) - lineH / 2 - padY, lineW[i] + padX * 2, lineH + padY * 2, px * 0.3));
    ctx.save();
    ctx.globalAlpha = layer.opacity * bg.alpha;
    ctx.fillStyle = bg.color;
    ctx.fill();
    ctx.restore();
  }
  const active = item.highlight ? layer.activeWord : -1;
  // « text » : le mot en cours change seulement de couleur (karaoké), sans pastille.
  const pill = item.highlightStyle !== "text";
  const pillText = luminance(item.highlightColor) > 0.6 ? "#000000" : "#FFFFFF";
  lines.forEach((line, li) => {
    let x = xOf(li);
    const y = yOf(li);
    for (const b of line) {
      setFont(ctx, style, b.px);
      const onPill = pill && b.i === active;
      if (onPill) {
        // Mot en cours : pastille de couleur derrière, texte contrasté (karaoké d'Edits).
        const padX = b.px * 0.18, h = b.px * 1.18;
        ctx.save();
        ctx.beginPath();
        rrect(ctx, x - padX, y - h / 2, b.w + padX * 2, h, b.px * 0.22);
        ctx.fillStyle = item.highlightColor;
        ctx.fill();
        ctx.restore();
      }
      const color = b.i === active ? (pill ? pillText : item.highlightColor) : emph.has(b.i) ? item.highlightColor : style.color;
      if (style.outline && !onPill) {
        ctx.lineWidth = b.px * 0.14;
        ctx.lineJoin = "round";
        ctx.strokeStyle = style.outlineColor;
        ctx.strokeText(b.text, x, y);
      }
      ctx.save();
      if (style.shadow && !onPill) {
        ctx.shadowColor = "rgba(0,0,0,0.6)";
        ctx.shadowBlur = b.px * 0.25 * tf.scale;
        ctx.shadowOffsetY = b.px * 0.06 * tf.scale;
      }
      ctx.fillStyle = color;
      ctx.fillText(b.text, x, y);
      ctx.restore();
      x += b.w + space;
    }
  });
  ctx.restore();
}

function drawSnapCaption(ctx: Ctx2D, W: number, H: number, layer: CaptionLayer) {
  const refW = Math.min(W, (H * 9) / 16);
  const px = Math.max(8, SNAP.size * refW);
  ctx.save();
  resetCtx(ctx);
  ctx.globalAlpha = layer.opacity;
  ctx.font = `400 ${px}px ${SNAP.font}`;
  ctx.letterSpacing = "0px";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const space = ctx.measureText(" ").width;
  const maxW = refW * SNAP.maxW;
  const lines: { i: number; text: string; w: number }[][] = [];
  let cur: { i: number; text: string; w: number }[] = [], curW = 0;
  layer.words.forEach((wd, i) => {
    const w = ctx.measureText(wd.w).width;
    const add = cur.length ? space + w : w;
    if (cur.length && curW + add > maxW) { lines.push(cur); cur = [{ i, text: wd.w, w }]; curW = w; }
    else { cur.push({ i, text: wd.w, w }); curW += add; }
  });
  if (cur.length) lines.push(cur);
  const lineH = px * SNAP.lineH, padY = px * SNAP.padY;
  const bandH = lines.length * lineH + padY * 2;
  const top = layer.transform.y * H - bandH / 2;
  ctx.fillStyle = SNAP.band;
  ctx.fillRect(0, top, W, bandH);
  const active = layer.item.highlight ? layer.activeWord : -1;
  lines.forEach((line, li) => {
    const lw = line.reduce((s, b) => s + b.w, 0) + space * (line.length - 1);
    let x = W / 2 - lw / 2;
    const y = top + padY + li * lineH + lineH / 2;
    for (const b of line) {
      ctx.fillStyle = b.i === active ? layer.item.highlightColor : "#FFFFFF";
      ctx.fillText(b.text, x, y);
      x += b.w + space;
    }
  });
  ctx.restore();
}

// ── Frame ───────────────────────────────────────────────────────────────

/** Dessine une frame complète. Synchrone : les sources doivent être prêtes. */
export function renderFrame(ctx: Ctx2D, W: number, H: number, frame: Frame, sources: FrameSources, opts?: RenderOptions): void {
  ctx.save();
  // try/finally : un crochet qui lève (export : contexte WebGL perdu, réessayé) ne
  // laisse jamais un niveau de save() en trop sur le canvas de sortie.
  try {
    resetCtx(ctx);
    ctx.fillStyle = frame.background || "#000000";
    ctx.fillRect(0, 0, W, H);
    for (const layer of frame.layers) {
      if (opts?.skipItemId) {
        const id = layer.kind === "transition" ? null : layer.item.id;
        if (id === opts.skipItemId) continue;
      }
      ctx.save();
      try {
        if (layer.kind === "media") drawMediaLayer(ctx, W, H, layer, sources);
        else if (layer.kind === "transition") drawTransition(ctx, W, H, layer, sources);
        else if (layer.kind === "text") drawTextLayer(ctx, W, H, layer);
        else if (layer.kind === "caption") drawCaptionLayer(ctx, W, H, layer);
      } finally {
        ctx.restore();
      }
    }
  } finally {
    ctx.restore();
  }
}

// ── Boîtes (sélection sur l'aperçu) ─────────────────────────────────────

/** Boîte orientée d'un calque, en pixels du canvas : centre, taille (avant
 *  rotation), rotation en degrés. Pour la sélection et les poignées de
 *  l'aperçu ; null quand le calque n'a pas de taille connue. */
export interface LayerBox { cx: number; cy: number; w: number; h: number; rotation: number }

export function layerBox(ctx: Ctx2D, W: number, H: number, layer: MediaLayer | TextLayer | CaptionLayer, src?: CanvasImageSource | null): LayerBox | null {
  if (layer.kind === "media") {
    const size = src ? sourceSize(src, layer.media) : { w: layer.media?.width ?? 0, h: layer.media?.height ?? 0 };
    if (!(size.w > 0 && size.h > 0)) return null;
    const g = geometry(W, H, cropPx(layer.item.crop, size), { ...layer, effect: { ...layer.effect, kind: "none" } });
    return { cx: g.cx, cy: g.cy, w: Math.abs(g.dw), h: Math.abs(g.dh), rotation: g.rot };
  }
  const style = layer.style;
  const tf = layer.transform;
  const text = layer.kind === "text" ? layer.text : layer.words.map((w) => w.w).join(" ");
  ctx.save();
  if (style.snap) {
    const refW = Math.min(W, (H * 9) / 16);
    const px = Math.max(8, SNAP.size * refW);
    ctx.font = `400 ${px}px ${SNAP.font}`;
    const n = wrapText(ctx, text, refW * SNAP.maxW).length;
    ctx.restore();
    const h = n * px * SNAP.lineH + 2 * px * SNAP.padY;
    return { cx: W / 2, cy: tf.y * H, w: W, h, rotation: 0 };
  }
  const px = Math.max(4, style.size * W);
  setFont(ctx, style, px);
  const lines = wrapText(ctx, text, wrapWidth(W, tf.scale));
  const w = Math.max(1, ...lines.map((l) => ctx.measureText(l).width)) + px * 0.64;
  ctx.restore();
  const h = lines.length * px * style.lineHeight + px * 0.28;
  return { cx: tf.x * W, cy: tf.y * H, w: w * tf.scale, h: h * tf.scale, rotation: tf.rotation };
}
