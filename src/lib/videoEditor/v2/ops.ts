// Éditeur vidéo v2 — opérations PURES sur un projet.
//
// Chaque opération a la forme `(project, args) → project` : elle vérifie ses
// arguments (Error en anglais si un id ou une valeur est invalide), ne modifie
// jamais son entrée (partage structurel : seules les pistes et les éléments
// touchés sont recréés) et rend un projet « normalisé » :
//   - piste 0 = piste principale AIMANTÉE : éléments bout à bout, sans trou,
//     recalculés après chaque opération (comme Edits / CapCut) ;
//   - pistes secondaires triées par début, sans chevauchement, et supprimées
//     quand elles se vident.
// Les mêmes fonctions servent l'interface (via history.ts) et, plus tard, le
// connecteur Claude (outils MCP) : d'où les arguments en objets nommés,
// sérialisables tels quels en JSON.
//
// Conventions :
//   - temps en secondes ; `delta` des découpes = déplacement du BORD sur la
//     timeline (trimStart +0,5 = le bord gauche avance de 0,5 s) ;
//   - les bornes de geste (glisser trop loin) sont RABOTÉES, pas refusées : un
//     doigt qui dépasse ne doit pas faire planter un glisser ;
//   - `updatedAt` n'est pas touché ici (horloge = effet de bord) : c'est la
//     couche de sauvegarde qui l'estampille.
import {
  type Adjust,
  type AnimProp,
  type AudioItem,
  type CaptionItem,
  type CaptionWord,
  type ChromaKey,
  type Crop,
  DEFAULT_ADJUST,
  DEFAULT_TEXT_STYLE,
  DEFAULT_TRANSFORM,
  type Ease,
  type EffectKind,
  type Fps,
  type Item,
  type Keyframe,
  type MediaItem,
  type MediaRef,
  type MusicInfo,
  type Project,
  RATIO_SIZE,
  type Ratio,
  type TextAnim,
  type TextItem,
  type TextStyle,
  type Track,
  type TrackKind,
  type Transform,
  type TransitionKind,
  itemEnd,
  musicShapeError,
  sourceTime,
  uid,
} from "./model";
import { propAt } from "./evaluate";
import { FILTER_IDS } from "./render";
import { FX_PARTS, mergeFx, normalizeFx } from "./fx/schema";
import type { ClipFx, ClipFxPatch } from "./fx/types";

// ── Constantes ──────────────────────────────────────────────────────────

/** Durée minimale d'un élément sur la timeline (s). */
export const MIN_DURATION = 0.1;
export const DEFAULT_IMAGE_DURATION = 3;
export const DEFAULT_TEXT_DURATION = 3;
export const DEFAULT_FREEZE_DURATION = 3;
export const SPEED_MIN = 0.1;
export const SPEED_MAX = 10;
export const VOLUME_MAX = 2;
/** Taille d'une superposition à l'ajout (fraction du cadre « fit »), comme Edits. */
export const OVERLAY_SCALE = 0.5;
export const TRANSITION_KINDS: readonly TransitionKind[] = ["none", "fade", "dissolve", "slideLeft", "slideUp", "zoomIn", "zoomOut", "spin", "blur", "flash", "glitch", "whip"];
export const EFFECT_KINDS: readonly EffectKind[] = ["none", "bounce", "fisheye", "blackout", "shake", "zoomPulse", "rgbSplit", "vhs", "blurIn", "flashStrobe", "mirrorSplit", "glow"];
export const TEXT_ANIMS: readonly TextAnim[] = ["none", "fade", "pop", "slideUp", "slideDown", "typewriter", "bounce", "zoom", "wiggle"];
export const VOICE_FX: readonly NonNullable<MediaItem["voiceFx"]>[] = ["none", "robot", "chipmunk", "deep", "echo", "radio"];
export const ANIM_PROPS: readonly AnimProp[] = ["x", "y", "scale", "rotation", "opacity", "volume"];
const EASES: readonly Ease[] = ["linear", "in", "out", "inOut", "hold"];
const RATIOS = Object.keys(RATIO_SIZE) as Ratio[];
const EPS = 1e-6;
const KF_EPS = 1e-3;

// ── Validation ──────────────────────────────────────────────────────────

function fail(msg: string): never {
  throw new Error(msg);
}
function finite(v: unknown, name: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) fail(`${name} must be a finite number.`);
  return v as number;
}
function inRange(v: unknown, name: string, min: number, max: number): number {
  const n = finite(v, name);
  if (n < min - EPS || n > max + EPS) fail(`${name} must be between ${min} and ${max}.`);
  return Math.min(max, Math.max(min, n));
}
function oneOf<T extends string>(v: unknown, name: string, list: readonly T[]): T {
  if (typeof v !== "string" || !list.includes(v as T)) fail(`${name} must be one of: ${list.join(", ")}.`);
  return v as T;
}
function bool(v: unknown, name: string): boolean {
  if (typeof v !== "boolean") fail(`${name} must be true or false.`);
  return v as boolean;
}
function str(v: unknown, name: string): string {
  if (typeof v !== "string") fail(`${name} must be a string.`);
  return v as string;
}
const HEX = /^#[0-9a-fA-F]{6}$/;
function color(v: unknown, name: string): string {
  // Couleurs CSS libres acceptées (rgba(), noms…) mais jamais vides.
  if (typeof v !== "string" || !v.trim()) fail(`${name} must be a CSS color.`);
  return (v as string).trim();
}
function newId(v: unknown, p: Project): string {
  if (v === undefined) return uid();
  const id = str(v, "id");
  if (!id) fail("id must not be empty.");
  if (findItem(p, id)) fail(`An item with id ${id} already exists.`);
  return id;
}

function validateMedia(m: unknown): MediaRef {
  if (!m || typeof m !== "object") fail("media must be an object.");
  const r = m as MediaRef;
  if (!r.id || typeof r.id !== "string") fail("media.id is required.");
  oneOf(r.kind, "media.kind", ["video", "image", "audio"] as const);
  if (!r.source || typeof r.source !== "object") fail("media.source is required.");
  if (r.duration !== undefined && !(Number.isFinite(r.duration) && r.duration >= 0)) fail("media.duration must be a positive number.");
  return r;
}

function validateTransform(t: unknown): Partial<Transform> {
  if (!t || typeof t !== "object") fail("transform must be an object.");
  const src = t as Partial<Transform>;
  const out: Partial<Transform> = {};
  if (src.x !== undefined) out.x = inRange(src.x, "transform.x", -2, 3);
  if (src.y !== undefined) out.y = inRange(src.y, "transform.y", -2, 3);
  if (src.scale !== undefined) out.scale = inRange(src.scale, "transform.scale", 0.01, 20);
  if (src.rotation !== undefined) out.rotation = finite(src.rotation, "transform.rotation");
  if (src.opacity !== undefined) out.opacity = inRange(src.opacity, "transform.opacity", 0, 1);
  if (src.flipH !== undefined) out.flipH = bool(src.flipH, "transform.flipH");
  if (src.flipV !== undefined) out.flipV = bool(src.flipV, "transform.flipV");
  return out;
}

function validateStyle(s: unknown): Partial<TextStyle> {
  if (!s || typeof s !== "object") fail("style must be an object.");
  const src = s as Partial<TextStyle>;
  const out: Partial<TextStyle> = {};
  if (src.font !== undefined) { out.font = str(src.font, "style.font").trim(); if (!out.font) fail("style.font must not be empty."); }
  if (src.size !== undefined) out.size = inRange(src.size, "style.size", 0.005, 0.5);
  if (src.color !== undefined) out.color = color(src.color, "style.color");
  if (src.bg !== undefined) out.bg = oneOf(src.bg, "style.bg", ["none", "solid", "translucent"] as const);
  if (src.bgColor !== undefined) out.bgColor = color(src.bgColor, "style.bgColor");
  if (src.align !== undefined) out.align = oneOf(src.align, "style.align", ["left", "center", "right"] as const);
  if (src.bold !== undefined) out.bold = bool(src.bold, "style.bold");
  if (src.italic !== undefined) out.italic = bool(src.italic, "style.italic");
  if (src.outline !== undefined) out.outline = bool(src.outline, "style.outline");
  if (src.outlineColor !== undefined) out.outlineColor = color(src.outlineColor, "style.outlineColor");
  if (src.shadow !== undefined) out.shadow = bool(src.shadow, "style.shadow");
  if (src.snap !== undefined) out.snap = bool(src.snap, "style.snap");
  if (src.letterSpacing !== undefined) out.letterSpacing = inRange(src.letterSpacing, "style.letterSpacing", -0.2, 1);
  if (src.lineHeight !== undefined) out.lineHeight = inRange(src.lineHeight, "style.lineHeight", 0.6, 3);
  return out;
}

function validateWords(words: unknown): CaptionWord[] {
  if (!Array.isArray(words)) fail("words must be an array.");
  return (words as unknown[]).map((w, i) => {
    if (!w || typeof w !== "object") fail(`words[${i}] must be an object.`);
    const x = w as CaptionWord;
    const s = finite(x.s, `words[${i}].s`), e = finite(x.e, `words[${i}].e`);
    if (s < 0 || e < s) fail(`words[${i}] has invalid times.`);
    return { w: str(x.w, `words[${i}].w`), s, e };
  });
}

// ── Recherche ───────────────────────────────────────────────────────────

export interface ItemRef<T extends Item = Item> {
  track: Track;
  trackIndex: number;
  item: T;
  index: number;
}

/** Élément par id (avec sa piste), ou null. */
export function findItem(p: Project, id: string): ItemRef | null {
  for (let ti = 0; ti < p.tracks.length; ti++) {
    const track = p.tracks[ti];
    const index = track.items.findIndex((it) => it.id === id);
    if (index >= 0) return { track, trackIndex: ti, item: track.items[index], index };
  }
  return null;
}

/** Éléments actifs à l'instant t (début inclus, fin exclue), toutes pistes. */
export function itemsAt(p: Project, t: number): ItemRef[] {
  const out: ItemRef[] = [];
  p.tracks.forEach((track, trackIndex) => {
    track.items.forEach((item, index) => {
      if (t >= item.start - EPS && t < itemEnd(item) - EPS) out.push({ track, trackIndex, item, index });
    });
  });
  return out;
}

/** Élément de la piste principale sous la tête de lecture. */
export function mainItemAt(p: Project, t: number): MediaItem | null {
  const main = p.tracks[0];
  if (!main) return null;
  for (const it of main.items) if (it.type === "media" && t >= it.start - EPS && t < itemEnd(it) - EPS) return it;
  return null;
}

/** Points d'aimantation : 0, bords de tous les éléments, beats (convertis en
 *  temps de timeline). `excludeId` = l'élément qu'on est en train de glisser. */
export function snapPoints(p: Project, excludeId?: string): number[] {
  const pts: number[] = [0];
  for (const tr of p.tracks) {
    for (const it of tr.items) {
      if (it.id === excludeId) continue;
      pts.push(it.start, itemEnd(it));
      if (it.type === "audio" && it.beats) {
        for (const b of it.beats) {
          const tl = it.start + (b - it.inPoint) / it.speed;
          if (tl >= it.start - EPS && tl <= itemEnd(it) + EPS) pts.push(tl);
        }
      }
    }
  }
  return [...new Set(pts.map((x) => Math.round(x * 1e6) / 1e6))].sort((a, b) => a - b);
}

function req(p: Project, id: unknown): ItemRef {
  const key = str(id, "id");
  const ref = findItem(p, key);
  if (!ref) fail(`Item not found: ${key}`);
  if (ref!.track.locked) fail("This track is locked.");
  return ref!;
}
function reqMedia(p: Project, id: unknown): ItemRef<MediaItem> {
  const ref = req(p, id);
  if (ref.item.type !== "media") fail("This operation needs a video or photo item.");
  return ref as ItemRef<MediaItem>;
}
function reqSound(p: Project, id: unknown): ItemRef<MediaItem | AudioItem> {
  const ref = req(p, id);
  if (ref.item.type !== "media" && ref.item.type !== "audio") fail("This operation needs a video or audio item.");
  return ref as ItemRef<MediaItem | AudioItem>;
}
function reqTextual(p: Project, id: unknown): ItemRef<TextItem | CaptionItem> {
  const ref = req(p, id);
  if (ref.item.type !== "text" && ref.item.type !== "caption") fail("This operation needs a text or caption item.");
  return ref as ItemRef<TextItem | CaptionItem>;
}

// ── Pistes et normalisation ─────────────────────────────────────────────

const KIND_ORDER: TrackKind[] = ["main", "overlay", "text", "caption", "audio"];

function kindFor(it: Item): TrackKind {
  return it.type === "media" ? "overlay" : it.type === "text" ? "text" : it.type === "caption" ? "caption" : "audio";
}
function accepts(track: Track, it: Item): boolean {
  if (track.kind === "main" || track.kind === "overlay") return it.type === "media";
  return kindFor(it) === track.kind;
}
function isFree(track: Track, start: number, end: number, ignoreId?: string): boolean {
  return track.items.every((o) => o.id === ignoreId || itemEnd(o) <= start + EPS || o.start >= end - EPS);
}
function newTrack(kind: TrackKind): Track {
  return { id: uid(), kind, items: [] };
}
/** Position d'insertion d'une nouvelle piste : après la dernière piste du même
 *  genre, sinon selon l'ordre main → overlay → text → caption → audio. */
function newTrackIndex(tracks: Track[], kind: TrackKind): number {
  let idx = -1;
  tracks.forEach((t, i) => { if (t.kind === kind) idx = i; });
  if (idx >= 0) return idx + 1;
  const rank = KIND_ORDER.indexOf(kind);
  tracks.forEach((t, i) => { if (KIND_ORDER.indexOf(t.kind) <= rank) idx = i; });
  return idx + 1;
}

/** Place `it` sur une piste secondaire libre du bon genre : d'abord `preferIndex`
 *  (si libre), puis les autres, sinon une nouvelle piste (juste après
 *  `preferIndex` quand il est donné). Modifie le tableau `tracks` (copie locale). */
function placeItem(tracks: Track[], it: Item, preferIndex?: number): void {
  const kind = kindFor(it);
  const end = itemEnd(it);
  const ok = (t: Track) => t.kind !== "main" && accepts(t, it) && !t.locked && isFree(t, it.start, end, it.id);
  let target = -1;
  // La piste libre la plus PROCHE de celle visée (pas la première venue).
  const from = preferIndex ?? 0;
  let best = Infinity;
  tracks.forEach((t, i) => { if (ok(t) && Math.abs(i - from) < best) { best = Math.abs(i - from); target = i; } });
  if (target < 0) {
    const at = preferIndex !== undefined && tracks[preferIndex] && tracks[preferIndex].kind === kind ? preferIndex + 1 : newTrackIndex(tracks, kind);
    tracks.splice(at, 0, newTrack(kind));
    target = at;
  }
  const tr = tracks[target];
  tracks[target] = { ...tr, items: [...tr.items, it] };
}

function sameNumber(a: number, b: number) {
  return Math.abs(a - b) < 1e-9;
}

/** Piste principale bout à bout, pistes secondaires triées, pistes vides retirées. */
export function normalize(p: Project): Project {
  let changed = false;
  const tracks: Track[] = [];
  p.tracks.forEach((tr, i) => {
    if (i === 0) {
      let t = 0;
      let itemsChanged = false;
      const items = tr.items.map((it) => {
        const at = t;
        t += it.duration;
        if (sameNumber(it.start, at)) return it;
        itemsChanged = true;
        return { ...it, start: at };
      });
      tracks.push(itemsChanged ? { ...tr, items } : tr);
      if (itemsChanged) changed = true;
      return;
    }
    if (tr.items.length === 0) { changed = true; return; }
    const sorted = tr.items.every((it, k) => k === 0 || tr.items[k - 1].start <= it.start);
    if (sorted) tracks.push(tr);
    else { changed = true; tracks.push({ ...tr, items: [...tr.items].sort((a, b) => a.start - b.start) }); }
  });
  if (!changed) return p;
  return { ...p, tracks };
}

/** Garantit une piste principale en tête (projets anciens ou bricolés). */
function ensureMain(p: Project): Project {
  if (p.tracks[0]?.kind === "main") return p;
  const idx = p.tracks.findIndex((t) => t.kind === "main");
  if (idx < 0) return { ...p, tracks: [newTrack("main"), ...p.tracks] };
  const tracks = [...p.tracks];
  const [main] = tracks.splice(idx, 1);
  return { ...p, tracks: [main, ...tracks] };
}

function done(p: Project, tracks: Track[]): Project {
  return normalize({ ...p, tracks });
}

/** Remplace un élément (même piste, même position). */
function replaceAt(p: Project, ref: ItemRef, next: Item): Project {
  const tracks = [...p.tracks];
  const items = [...ref.track.items];
  items[ref.index] = next;
  tracks[ref.trackIndex] = { ...ref.track, items };
  return done(p, tracks);
}

/** Met à jour un élément dont la durée ou le début ont pu changer : sur une
 *  piste secondaire, s'il chevauche un voisin, il passe sur une piste libre. */
function updateResizable(p: Project, ref: ItemRef, next: Item): Project {
  if (ref.trackIndex === 0 || isFree(ref.track, next.start, itemEnd(next), next.id)) return replaceAt(p, ref, next);
  const tracks = [...p.tracks];
  tracks[ref.trackIndex] = { ...ref.track, items: ref.track.items.filter((x) => x.id !== next.id) };
  placeItem(tracks, next, ref.trackIndex);
  return done(p, tracks);
}

function withMedia(p: Project, m: MediaRef): Project {
  if (p.media[m.id] === m) return p;
  return { ...p, media: { ...p.media, [m.id]: m } };
}

/** Bornes de temps source disponibles pour un élément (fin = durée du média,
 *  infinie pour une photo, un arrêt sur image ou une durée inconnue). */
function sourceMax(p: Project, it: MediaItem | AudioItem): number {
  const m = p.media[it.mediaId];
  if (it.type === "media" && (it.freeze || m?.kind === "image")) return Infinity;
  return m?.duration && m.duration > 0 ? m.duration : Infinity;
}
function isStill(p: Project, it: Item): boolean {
  return it.type === "media" && (it.freeze || p.media[it.mediaId]?.kind === "image");
}

// ── Construction des éléments ───────────────────────────────────────────

function mediaItem(id: string, mediaId: string, start: number, duration: number, inPoint: number, overlay: boolean): MediaItem {
  return {
    id, type: "media", mediaId, start, duration, inPoint, speed: 1, reverse: false, freeze: false,
    volume: 1, muted: false, fadeIn: 0, fadeOut: 0, fit: "fit",
    transform: overlay ? { ...DEFAULT_TRANSFORM, scale: OVERLAY_SCALE } : { ...DEFAULT_TRANSFORM },
    adjust: { ...DEFAULT_ADJUST }, filter: "none", filterIntensity: 1, effect: "none", cutout: false,
  };
}

/** Index d'insertion sur la piste principale pour un temps donné : la coupe la plus proche. */
function cutIndexAt(main: Track, at: number): number {
  let best = main.items.length, bestD = Infinity;
  let t = 0;
  for (let i = 0; i <= main.items.length; i++) {
    const d = Math.abs(t - at);
    if (d < bestD - EPS) { bestD = d; best = i; }
    if (i < main.items.length) t += main.items[i].duration;
  }
  return best;
}

/** Index d'insertion pour un élément glissé dont le bord gauche est à `start` :
 *  avant le premier élément dont le centre dépasse le centre du glissé. */
function dropIndex(others: Item[], start: number, duration: number): number {
  const center = start + duration / 2;
  let t = 0;
  for (let i = 0; i < others.length; i++) {
    if (t + others[i].duration / 2 > center) return i;
    t += others[i].duration;
  }
  return others.length;
}

// ── Ajouts ──────────────────────────────────────────────────────────────

export interface AddMediaArgs {
  media: MediaRef;
  /** Id du nouvel élément (généré sinon) — utile pour le sélectionner ensuite. */
  id?: string;
  /** Piste principale (défaut) ou superposition. */
  track?: "main" | "overlay";
  /** Piste précise (principale ou superposition). */
  trackId?: string;
  /** Temps visé (tête de lecture) : coupe la plus proche sur la piste
   *  principale, début de l'élément sur une superposition. */
  at?: number;
  /** Index d'insertion sur la piste principale (prioritaire sur `at`). */
  index?: number;
  /** Durée sur la timeline (défaut : tout le média, 3 s pour une photo). */
  duration?: number;
  inPoint?: number;
}

export function addMedia(p: Project, a: AddMediaArgs): Project {
  const m = validateMedia(a?.media);
  if (m.kind === "audio") return addAudio(p, { media: m, id: a.id, start: a.at, inPoint: a.inPoint, duration: a.duration });
  p = ensureMain(p);
  if (a.track !== undefined) oneOf(a.track, "track", ["main", "overlay"] as const);
  const id = newId(a.id, p);
  const inPoint = m.kind === "image" ? 0 : a.inPoint === undefined ? 0 : inRange(a.inPoint, "inPoint", 0, Math.max(0, (m.duration ?? Infinity) - MIN_DURATION));
  const avail = m.kind === "video" ? (m.duration ?? 0) - inPoint : Infinity;
  if (m.kind === "video" && !(avail > 0) && a.duration === undefined) fail("Media duration is unknown.");
  let duration = a.duration === undefined ? (m.kind === "video" ? avail : DEFAULT_IMAGE_DURATION) : finite(a.duration, "duration");
  duration = Math.max(MIN_DURATION, Math.min(duration, avail > 0 ? avail : duration));
  let target = a.trackId !== undefined ? p.tracks.findIndex((t) => t.id === a.trackId) : -1;
  if (a.trackId !== undefined) {
    if (target < 0) fail(`Track not found: ${a.trackId}`);
    if (p.tracks[target].kind !== "main" && p.tracks[target].kind !== "overlay") fail("Videos and photos go on the main track or an overlay track.");
    if (p.tracks[target].locked) fail("This track is locked.");
  } else target = a.track === "overlay" ? -1 : 0;
  const isMain = target === 0;
  const pm = withMedia(p, m);
  const tracks = [...pm.tracks];
  if (isMain) {
    const main = tracks[0];
    if (main.locked) fail("This track is locked.");
    const index = a.index !== undefined ? Math.round(inRange(a.index, "index", 0, main.items.length)) : a.at !== undefined ? cutIndexAt(main, finite(a.at, "at")) : main.items.length;
    const it = mediaItem(id, m.id, 0, duration, inPoint, false);
    const items = [...main.items];
    items.splice(index, 0, it);
    tracks[0] = { ...main, items };
    return done(pm, tracks);
  }
  const start = Math.max(0, a.at === undefined ? 0 : finite(a.at, "at"));
  placeItem(tracks, mediaItem(id, m.id, start, duration, inPoint, true), target >= 0 ? target : undefined);
  return done(pm, tracks);
}

/** Superposition (incrustation) : `addMedia` sur une piste overlay. */
export function addOverlay(p: Project, a: Omit<AddMediaArgs, "track" | "index">): Project {
  return addMedia(p, { ...a, track: "overlay" });
}

export interface AddTextArgs {
  text: string;
  id?: string;
  start?: number;
  duration?: number;
  style?: Partial<TextStyle>;
  transform?: Partial<Transform>;
  animIn?: TextAnim;
  animOut?: TextAnim;
  trackId?: string;
}

export function addText(p: Project, a: AddTextArgs): Project {
  p = ensureMain(p);
  const text = str(a?.text, "text");
  const id = newId(a.id, p);
  const start = Math.max(0, a.start === undefined ? 0 : finite(a.start, "start"));
  const duration = a.duration === undefined ? DEFAULT_TEXT_DURATION : Math.max(MIN_DURATION, finite(a.duration, "duration"));
  const it: TextItem = {
    id, type: "text", start, duration, text,
    style: { ...DEFAULT_TEXT_STYLE, ...(a.style ? validateStyle(a.style) : {}) },
    transform: { ...DEFAULT_TRANSFORM, ...(a.transform ? validateTransform(a.transform) : {}) },
    animIn: a.animIn === undefined ? "none" : oneOf(a.animIn, "animIn", TEXT_ANIMS),
    animOut: a.animOut === undefined ? "none" : oneOf(a.animOut, "animOut", TEXT_ANIMS),
  };
  const tracks = [...p.tracks];
  placeItem(tracks, it, trackIndexOf(p, a.trackId, "text"));
  return done(p, tracks);
}

function trackIndexOf(p: Project, trackId: string | undefined, kind: TrackKind): number | undefined {
  if (trackId === undefined) return undefined;
  const i = p.tracks.findIndex((t) => t.id === trackId);
  if (i < 0) fail(`Track not found: ${trackId}`);
  if (p.tracks[i].kind !== kind) fail(`Track ${trackId} is not a ${kind} track.`);
  if (p.tracks[i].locked) fail("This track is locked.");
  return i;
}

/** Style par défaut des sous-titres : plus petits, ombrés, au tiers bas (au-dessus de l'interface des Reels). */
export const DEFAULT_CAPTION_STYLE: TextStyle = { ...DEFAULT_TEXT_STYLE, size: 0.055, shadow: true };
export const DEFAULT_CAPTION_Y = 0.68;
export const DEFAULT_HIGHLIGHT = "#FACC15";

export interface AddCaptionsArgs {
  /** Mots horodatés (temps ABSOLUS de la timeline). */
  words: CaptionWord[];
  /** Mots par phrase affichée (défaut 4). */
  maxWords?: number;
  /** Silence qui force une nouvelle phrase (s, défaut 0,6). */
  maxGap?: number;
  /** Caractères par phrase (espaces compris), comme le zcap du CT (24). Sans limite par défaut. */
  maxChars?: number;
  style?: Partial<TextStyle>;
  transform?: Partial<Transform>;
  highlight?: boolean;
  highlightColor?: string;
  highlightStyle?: CaptionItem["highlightStyle"];
  /** Remplace les sous-titres existants (toutes les pistes de sous-titres). */
  replace?: boolean;
  /** Préfixe des ids générés (`<prefix>-0`, `-1`…) — utile aux tests et au connecteur. */
  idPrefix?: string;
}

/** Découpe une liste de mots en phrases courtes, comme les sous-titres d'Edits
 *  (et le zcap du CT : 4 mots / 24 caractères au plus, coupure sur un silence
 *  ou une fin de phrase). Un mot plus long que `maxChars` reste seul. */
export function chunkWords(words: CaptionWord[], maxWords = 4, maxGap = 0.6, maxChars = Infinity): CaptionWord[][] {
  const sorted = [...words].sort((a, b) => a.s - b.s);
  const out: CaptionWord[][] = [];
  let cur: CaptionWord[] = [];
  let chars = 0;
  for (const w of sorted) {
    const prev = cur[cur.length - 1];
    const len = Array.from(w.w).length;
    if (cur.length && (cur.length >= maxWords || w.s - prev.e > maxGap || /[.!?…]$/.test(prev.w) || chars + 1 + len > maxChars)) {
      out.push(cur);
      cur = [];
      chars = 0;
    }
    chars += (cur.length ? 1 : 0) + len;
    cur.push(w);
  }
  if (cur.length) out.push(cur);
  return out;
}

export function addCaptions(p: Project, a: AddCaptionsArgs): Project {
  p = ensureMain(p);
  const words = validateWords(a?.words);
  if (!words.length) fail("words must not be empty.");
  const maxWords = a.maxWords === undefined ? 4 : Math.round(inRange(a.maxWords, "maxWords", 1, 20));
  const maxGap = a.maxGap === undefined ? 0.6 : inRange(a.maxGap, "maxGap", 0, 10);
  const maxChars = a.maxChars === undefined ? Infinity : Math.round(inRange(a.maxChars, "maxChars", 4, 200));
  const style = { ...DEFAULT_CAPTION_STYLE, ...(a.style ? validateStyle(a.style) : {}) };
  const transform = { ...DEFAULT_TRANSFORM, y: DEFAULT_CAPTION_Y, ...(a.transform ? validateTransform(a.transform) : {}) };
  const highlight = a.highlight === undefined ? true : bool(a.highlight, "highlight");
  const highlightColor = a.highlightColor === undefined ? DEFAULT_HIGHLIGHT : color(a.highlightColor, "highlightColor");
  const highlightStyle = a.highlightStyle === undefined ? undefined : oneOf(a.highlightStyle, "highlightStyle", ["pill", "text"] as const);
  const phrases = chunkWords(words, maxWords, maxGap, maxChars);
  let tracks = [...p.tracks];
  if (a.replace) tracks = tracks.filter((t) => t.kind !== "caption" || t.locked);
  const track = newTrack("caption");
  phrases.forEach((ph, i) => {
    const start = ph[0].s;
    const nextStart = phrases[i + 1]?.[0].s ?? Infinity;
    const end = Math.min(Math.max(ph[ph.length - 1].e, start + MIN_DURATION), nextStart);
    const id = a.idPrefix ? `${a.idPrefix}-${i}` : uid();
    const it: CaptionItem = {
      id, type: "caption", start, duration: Math.max(MIN_DURATION, end - start), words: ph,
      style, transform, highlight, highlightColor, emphasis: [],
      ...(highlightStyle ? { highlightStyle } : {}),
    };
    track.items.push(it);
  });
  tracks.splice(newTrackIndex(tracks, "caption"), 0, track);
  return done(p, tracks);
}

export interface AddAudioArgs {
  media: MediaRef;
  id?: string;
  start?: number;
  inPoint?: number;
  duration?: number;
  role?: AudioItem["role"];
  volume?: number;
  trackId?: string;
  /** Son d'une bibliothèque de réseau (Instagram, TikTok) : porte sa licence. */
  music?: MusicInfo;
}

export function addAudio(p: Project, a: AddAudioArgs): Project {
  p = ensureMain(p);
  const m = validateMedia(a?.media);
  if (m.kind === "image") fail("A photo has no sound.");
  if (m.kind === "video" && m.hasAudio === false) fail("This video has no sound.");
  const id = newId(a.id, p);
  const max = m.duration && m.duration > 0 ? m.duration : Infinity;
  const inPoint = a.inPoint === undefined ? 0 : inRange(a.inPoint, "inPoint", 0, Math.max(0, max - MIN_DURATION));
  if (max === Infinity && a.duration === undefined) fail("Media duration is unknown.");
  const duration = Math.max(MIN_DURATION, Math.min(a.duration === undefined ? max - inPoint : finite(a.duration, "duration"), max - inPoint));
  const it: AudioItem = {
    id, type: "audio", mediaId: m.id, start: Math.max(0, a.start === undefined ? 0 : finite(a.start, "start")), duration, inPoint, speed: 1,
    volume: a.volume === undefined ? 1 : inRange(a.volume, "volume", 0, VOLUME_MAX), muted: false, fadeIn: 0, fadeOut: 0,
    role: a.role === undefined ? (m.kind === "video" ? "extracted" : "music") : oneOf(a.role, "role", ["music", "voiceover", "sfx", "extracted"] as const),
  };
  if (a.music !== undefined) {
    const bad = musicShapeError(a.music);
    if (bad) fail(bad);
    it.music = { ...a.music };
  }
  const pm = withMedia(p, m);
  const tracks = [...pm.tracks];
  placeItem(tracks, it, trackIndexOf(pm, a.trackId, "audio"));
  return done(pm, tracks);
}

// ── Déplacer, découper, dupliquer, supprimer ────────────────────────────

export interface MoveArgs {
  id: string;
  /** Nouveau début (bord gauche) sur la timeline. Sur la piste principale, il
   *  sert à choisir la place dans l'ordre (aimantée). */
  start?: number;
  /** Piste d'arrivée (changement de piste). */
  trackId?: string;
  /** Index d'arrivée sur la piste principale (prioritaire sur `start`). */
  index?: number;
}

function shiftWords(it: Item, delta: number): Item {
  if (it.type !== "caption" || delta === 0) return it;
  return { ...it, words: it.words.map((w) => ({ ...w, s: w.s + delta, e: w.e + delta })) };
}

export function moveItem(p: Project, a: MoveArgs): Project {
  const ref = req(p, a?.id);
  const it = ref.item;
  const start = a.start === undefined ? undefined : finite(a.start, "start");
  let ti = ref.trackIndex;
  if (a.trackId !== undefined) {
    ti = p.tracks.findIndex((t) => t.id === a.trackId);
    if (ti < 0) fail(`Track not found: ${a.trackId}`);
    if (!accepts(p.tracks[ti], it)) fail(`This item cannot go on a ${p.tracks[ti].kind} track.`);
    if (p.tracks[ti].locked) fail("This track is locked.");
  }
  const tracks = [...p.tracks];
  // Retirer de la piste d'origine.
  tracks[ref.trackIndex] = { ...ref.track, items: ref.track.items.filter((x) => x.id !== it.id) };
  if (ti === 0) {
    const main = tracks[0];
    const index = a.index !== undefined
      ? Math.round(inRange(a.index, "index", 0, main.items.length))
      : start !== undefined ? dropIndex(main.items, start, it.duration) : ref.trackIndex === 0 ? ref.index : main.items.length;
    const items = [...main.items];
    // Une superposition qui rejoint la piste principale reprend la taille plein cadre.
    const moved: Item = ref.trackIndex === 0 || it.type !== "media" ? it : { ...it, transform: { ...it.transform, scale: 1, x: 0.5, y: 0.5 } };
    items.splice(index, 0, moved);
    tracks[0] = { ...main, items };
    return done(p, tracks);
  }
  const newStart = Math.max(0, start ?? it.start);
  const moved = shiftWords({ ...it, start: newStart }, newStart - it.start);
  // Si on change explicitement de piste et qu'elle est libre, on y va ; sinon
  // la piste libre la plus proche (une nouvelle au besoin), comme CapCut.
  placeItem(tracks, moved, ti);
  return done(p, tracks);
}

export function trimStart(p: Project, a: { id: string; delta: number }): Project {
  const ref = req(p, a?.id);
  const it = ref.item;
  let delta = finite(a.delta, "delta");
  // Bornes communes : durée minimale ; hors piste principale, ni avant 0 ni sur le voisin de gauche.
  delta = Math.min(delta, it.duration - MIN_DURATION);
  if (ref.trackIndex !== 0) {
    const prevEnd = ref.track.items.reduce((m, o) => (o.id !== it.id && itemEnd(o) <= it.start + EPS ? Math.max(m, itemEnd(o)) : m), 0);
    delta = Math.max(delta, prevEnd - it.start);
  }
  if ((it.type === "media" || it.type === "audio") && !isStill(p, it)) {
    const rev = it.type === "media" && it.reverse;
    if (!rev) delta = Math.max(delta, -it.inPoint / it.speed);
    else delta = Math.max(delta, it.duration - (sourceMax(p, it) - it.inPoint) / it.speed);
  }
  if (Math.abs(delta) < EPS) return p;
  const kf = shiftKeyframes(it, -delta);
  let next: Item = { ...it, start: ref.trackIndex === 0 ? it.start : it.start + delta, duration: it.duration - delta, keyframes: kf };
  if ((next.type === "media" || next.type === "audio") && !isStill(p, next) && !(next.type === "media" && next.reverse)) {
    next = { ...next, inPoint: Math.max(0, next.inPoint + delta * next.speed) };
  }
  return replaceAt(p, ref, cleanKeyframes(next));
}

export function trimEnd(p: Project, a: { id: string; delta: number }): Project {
  const ref = req(p, a?.id);
  const it = ref.item;
  let delta = finite(a.delta, "delta");
  delta = Math.max(delta, MIN_DURATION - it.duration);
  if (ref.trackIndex !== 0) {
    const nextStart = ref.track.items.reduce((m, o) => (o.id !== it.id && o.start >= itemEnd(it) - EPS ? Math.min(m, o.start) : m), Infinity);
    delta = Math.min(delta, nextStart - itemEnd(it));
  }
  if ((it.type === "media" || it.type === "audio") && !isStill(p, it)) {
    const rev = it.type === "media" && it.reverse;
    if (!rev) delta = Math.min(delta, (sourceMax(p, it) - it.inPoint) / it.speed - it.duration);
    else delta = Math.min(delta, it.inPoint / it.speed);
  }
  if (Math.abs(delta) < EPS) return p;
  let next: Item = { ...it, duration: it.duration + delta };
  if (next.type === "media" && next.reverse && !isStill(p, next)) next = { ...next, inPoint: Math.max(0, next.inPoint - delta * next.speed) };
  return replaceAt(p, ref, next);
}

function shiftKeyframes(it: Item, by: number): Item["keyframes"] {
  if (!it.keyframes || by === 0) return it.keyframes;
  const out: NonNullable<Item["keyframes"]> = {};
  for (const prop of Object.keys(it.keyframes) as AnimProp[]) {
    const list = it.keyframes[prop];
    if (list) out[prop] = list.map((k) => ({ ...k, t: k.t + by }));
  }
  return out;
}
function scaleKeyframes(it: Item, k: number): Item["keyframes"] {
  if (!it.keyframes || k === 1) return it.keyframes;
  const out: NonNullable<Item["keyframes"]> = {};
  for (const prop of Object.keys(it.keyframes) as AnimProp[]) {
    const list = it.keyframes[prop];
    if (list) out[prop] = list.map((x) => ({ ...x, t: x.t * k }));
  }
  return out;
}
function cleanKeyframes<T extends Item>(it: T): T {
  if (it.keyframes === undefined) return it;
  const entries = Object.entries(it.keyframes).filter(([, v]) => v && v.length);
  if (entries.length) return it;
  const { keyframes: _drop, ...rest } = it;
  void _drop;
  return rest as T;
}

export function split(p: Project, a: { id: string; at: number; newId?: string }): Project {
  const ref = req(p, a?.id);
  const it = ref.item;
  const at = finite(a.at, "at");
  const L = at - it.start;
  if (L < MIN_DURATION - EPS || it.duration - L < MIN_DURATION - EPS) fail("Split point must be inside the item.");
  const id = newId(a.newId, p);
  let left: Item, right: Item;
  const rightKf = shiftKeyframes(it, -L);
  if (it.type === "media") {
    const still = isStill(p, it);
    const leftIn = still ? it.inPoint : it.reverse ? it.inPoint + (it.duration - L) * it.speed : it.inPoint;
    const rightIn = still ? it.inPoint : it.reverse ? it.inPoint : it.inPoint + L * it.speed;
    // La moitié gauche perd la transition (la coupe du split est franche) ;
    // la droite garde celle vers l'élément suivant.
    const { transition: _t, ...base } = it;
    void _t;
    left = { ...base, duration: L, inPoint: leftIn, fadeOut: 0 };
    right = { ...it, id, start: at, duration: it.duration - L, inPoint: rightIn, fadeIn: 0, keyframes: rightKf };
  } else if (it.type === "audio") {
    left = { ...it, duration: L, fadeOut: 0 };
    right = { ...it, id, start: at, duration: it.duration - L, inPoint: it.inPoint + L * it.speed, fadeIn: 0, keyframes: rightKf };
  } else if (it.type === "caption") {
    const lw = it.words.filter((w) => w.s < at);
    const rw = it.words.filter((w) => w.s >= at);
    const lIdx = new Set(it.emphasis.filter((i) => i < lw.length));
    const rIdx = it.emphasis.filter((i) => i >= lw.length).map((i) => i - lw.length);
    left = { ...it, duration: L, words: lw, emphasis: [...lIdx] };
    right = { ...it, id, start: at, duration: it.duration - L, words: rw, emphasis: rIdx, keyframes: rightKf };
  } else {
    left = { ...it, duration: L };
    right = { ...it, id, start: at, duration: it.duration - L, keyframes: rightKf };
  }
  const tracks = [...p.tracks];
  const items = [...ref.track.items];
  items.splice(ref.index, 1, cleanKeyframes(left), cleanKeyframes(right));
  tracks[ref.trackIndex] = { ...ref.track, items };
  return done(p, tracks);
}

export function duplicate(p: Project, a: { id: string; newId?: string }): Project {
  const ref = req(p, a?.id);
  const id = newId(a.newId, p);
  const it = ref.item;
  const tracks = [...p.tracks];
  if (ref.trackIndex === 0) {
    const items = [...ref.track.items];
    items.splice(ref.index + 1, 0, { ...it, id });
    tracks[0] = { ...ref.track, items };
    return done(p, tracks);
  }
  const copy = shiftWords({ ...it, id, start: itemEnd(it) }, it.duration);
  placeItem(tracks, copy, ref.trackIndex);
  return done(p, tracks);
}

export function remove(p: Project, a: { id: string }): Project {
  const ref = req(p, a?.id);
  const tracks = [...p.tracks];
  tracks[ref.trackIndex] = { ...ref.track, items: ref.track.items.filter((x) => x.id !== ref.item.id) };
  return done(p, tracks);
}

export interface PasteArgs {
  /** Élément copié (presse-papiers de l'éditeur), venu de ce projet ou d'un autre. */
  item: Item;
  /** Temps visé (tête de lecture). */
  at: number;
  /** Clip copié depuis la piste principale : il y revient, à la coupe la plus proche. */
  main?: boolean;
  /** Fiche du média, ajoutée au projet s'il ne l'a pas encore (copie d'un autre projet). */
  media?: MediaRef;
  newId?: string;
}

/** Colle une copie d'élément : piste principale (coupe la plus proche de `at`)
 *  pour un clip qui en vient, sinon une piste libre de son genre, à partir de `at`. */
export function pasteItem(p: Project, a: PasteArgs): Project {
  const src = a?.item;
  if (!src || typeof src !== "object") fail("item must be an object.");
  oneOf(src.type, "item.type", ["media", "text", "caption", "audio"] as const);
  const duration = Math.max(MIN_DURATION, finite(src.duration, "item.duration"));
  const at = Math.max(0, finite(a.at, "at"));
  p = ensureMain(p);
  if (src.type === "media" || src.type === "audio") {
    const mediaId = str(src.mediaId, "item.mediaId");
    if (!p.media[mediaId] && a.media !== undefined) {
      const m = validateMedia(a.media);
      if (m.id !== mediaId) fail("media.id does not match the item.");
      p = withMedia(p, m);
    }
    if (!p.media[mediaId]) fail("The media of this item is missing.");
  }
  const id = newId(a.newId, p);
  // Les images-clés sont relatives au début de l'élément : elles suivent telles quelles.
  let it: Item;
  if (src.type === "text" || src.type === "caption") {
    const style = { ...DEFAULT_TEXT_STYLE, ...validateStyle(src.style ?? {}) };
    const transform = { ...DEFAULT_TRANSFORM, ...validateTransform(src.transform ?? {}) };
    it = src.type === "text"
      ? { ...src, id, start: at, duration, style, transform, text: str(src.text, "item.text") }
      // Mots en temps ABSOLUS : décalés avec l'élément.
      : shiftWords({ ...src, id, start: at, duration, style, transform, words: validateWords(src.words) }, at - finite(src.start, "item.start"));
  } else if (src.type === "media") {
    it = { ...src, id, start: at, duration, transform: { ...DEFAULT_TRANSFORM, ...validateTransform(src.transform ?? {}) } };
  } else {
    it = { ...src, id, start: at, duration };
  }
  const tracks = [...p.tracks];
  if (a.main && it.type === "media") {
    const main = tracks[0];
    if (main.locked) fail("This track is locked.");
    const items = [...main.items];
    items.splice(cutIndexAt(main, at), 0, it);
    tracks[0] = { ...main, items };
    return done(p, tracks);
  }
  placeItem(tracks, it);
  return done(p, tracks);
}

/** Passe un calque (superposition, texte, sous-titre) devant (`dir` 1) ou
 *  derrière (`dir` -1) le prochain calque qui le chevauche dans le temps : il
 *  rejoint la piste juste au-delà si elle est libre, sinon une nouvelle piste.
 *  La piste principale reste toujours au fond. */
export function shiftLayer(p: Project, a: { id: string; dir: 1 | -1 }): Project {
  const ref = req(p, a?.id);
  const it = ref.item;
  if (a.dir !== 1 && a.dir !== -1) fail("dir must be 1 or -1.");
  if (ref.trackIndex === 0) fail("The main track always stays at the back.");
  if (it.type === "audio") fail("Audio items have no layer.");
  const dir = a.dir;
  const end = itemEnd(it);
  const overlaps = (tr: Track) => tr.kind !== "audio" && tr.items.some((o) => o.id !== it.id && o.start < end - EPS && itemEnd(o) > it.start + EPS);
  let j = ref.trackIndex + dir;
  while (j > 0 && j < p.tracks.length && !overlaps(p.tracks[j])) j += dir;
  if (j <= 0 || j >= p.tracks.length) fail(dir > 0 ? "This item is already in front." : "This item is already at the back.");
  const tracks = [...p.tracks];
  tracks[ref.trackIndex] = { ...ref.track, items: ref.track.items.filter((x) => x.id !== it.id) };
  const k = j + dir;
  const next = tracks[k];
  if (k > 0 && next && next.kind !== "main" && accepts(next, it) && !next.locked && isFree(next, it.start, end)) {
    tracks[k] = { ...next, items: [...next.items, it] };
  } else {
    tracks.splice(dir > 0 ? j + 1 : j, 0, { ...newTrack(kindFor(it)), items: [it] });
  }
  return done(p, tracks);
}

/** Remplace le média d'un élément en gardant sa place et sa durée (raccourcie
 *  si le nouveau média est trop court). */
export function replaceMedia(p: Project, a: { id: string; media: MediaRef }): Project {
  const ref = reqSound(p, a?.id);
  const m = validateMedia(a.media);
  const it = ref.item;
  if (it.type === "audio" && m.kind === "image") fail("A photo has no sound.");
  if (it.type === "media" && m.kind === "audio") fail("Use an audio item for an audio file.");
  const pm = withMedia(p, m);
  let next: MediaItem | AudioItem;
  if (it.type === "media" && m.kind === "image") {
    next = { ...it, mediaId: m.id, inPoint: 0, speed: 1, reverse: false, freeze: false };
  } else {
    const max = m.duration && m.duration > 0 ? m.duration : Infinity;
    const need = it.duration * it.speed;
    if (it.type === "media" && it.freeze) {
      next = { ...it, mediaId: m.id, inPoint: Math.min(it.inPoint, Math.max(0, max - 0.001)) };
    } else {
      const inPoint = Math.max(0, Math.min(it.inPoint, max - need));
      const duration = Math.max(MIN_DURATION, Math.min(it.duration, (max - inPoint) / it.speed));
      next = { ...it, mediaId: m.id, inPoint, duration };
    }
  }
  return updateResizable(pm, { ...ref, track: pm.tracks[ref.trackIndex] }, next);
}

/** Décale le contenu sans changer la place ni la durée. `delta` en secondes
 *  SOURCE (positif = on montre un passage plus loin dans le média). Sur un
 *  arrêt sur image, choisit une autre image. */
export function slip(p: Project, a: { id: string; delta: number }): Project {
  const ref = reqSound(p, a?.id);
  const it = ref.item;
  const delta = finite(a.delta, "delta");
  if (it.type === "media" && p.media[it.mediaId]?.kind === "image") fail("A photo cannot be slipped.");
  const max = sourceMax(p, it);
  const span = it.type === "media" && it.freeze ? 0 : it.duration * it.speed;
  const hi = max === Infinity ? Infinity : Math.max(0, max - span - (span === 0 ? 0.001 : 0));
  const inPoint = Math.min(hi, Math.max(0, it.inPoint + delta));
  if (sameNumber(inPoint, it.inPoint)) return p;
  return replaceAt(p, ref, { ...it, inPoint });
}

// ── Vitesse et lecture ──────────────────────────────────────────────────

export function setSpeed(p: Project, a: { id: string; speed: number }): Project {
  const ref = reqSound(p, a?.id);
  const it = ref.item;
  const speed = inRange(a.speed, "speed", SPEED_MIN, SPEED_MAX);
  if (isStill(p, it)) fail("Speed only applies to videos and audio.");
  if (sameNumber(speed, it.speed)) return p;
  const k = it.speed / speed;
  const next = { ...it, speed, duration: Math.max(MIN_DURATION, it.duration * k), keyframes: scaleKeyframes(it, k) } as MediaItem | AudioItem;
  return updateResizable(p, ref, cleanKeyframes(next));
}

export function setReverse(p: Project, a: { id: string; reverse: boolean }): Project {
  const ref = reqMedia(p, a?.id);
  const reverse = bool(a.reverse, "reverse");
  if (p.media[ref.item.mediaId]?.kind !== "video") fail("Reverse only applies to videos.");
  if (ref.item.reverse === reverse) return p;
  return replaceAt(p, ref, { ...ref.item, reverse });
}

/** Insère un arrêt sur image à `at` : l'élément est coupé en deux et une image
 *  fixe de `duration` s est glissée entre les deux (piste principale : tout ce
 *  qui suit est poussé ; superposition : la suite de la même piste aussi). */
export function freezeFrame(p: Project, a: { id: string; at: number; duration?: number; newId?: string }): Project {
  const ref = reqMedia(p, a?.id);
  const it = ref.item;
  if (p.media[it.mediaId]?.kind !== "video") fail("Freeze frame only applies to videos.");
  if (it.freeze) fail("This item is already a freeze frame.");
  const at = finite(a.at, "at");
  if (at < it.start - EPS || at > itemEnd(it) + EPS) fail("Freeze time must be inside the item.");
  const dur = a.duration === undefined ? DEFAULT_FREEZE_DURATION : inRange(a.duration, "duration", MIN_DURATION, 60);
  const id = newId(a.newId, p);
  const { transition: _t, keyframes: _k, ...base } = it;
  void _t; void _k;
  const frozen: MediaItem = {
    ...base, id, start: at, duration: dur, inPoint: sourceTime(it, Math.min(at, itemEnd(it) - 1e-3)),
    speed: 1, reverse: false, freeze: true, fadeIn: 0, fadeOut: 0,
  };
  // Coupe si le point est vraiment à l'intérieur ; sinon on insère avant/après.
  let q = p;
  let insertAfterId: string | null = null;
  const L = at - it.start;
  if (L >= MIN_DURATION && it.duration - L >= MIN_DURATION) {
    q = split(p, { id: it.id, at });
    insertAfterId = it.id;
  } else if (it.duration - L < MIN_DURATION) insertAfterId = it.id;
  const r = findItem(q, it.id)!;
  const items = [...r.track.items];
  const pos = insertAfterId ? r.index + 1 : r.index;
  if (r.trackIndex !== 0) {
    // Image fixe collée au morceau de gauche (ou à la place de l'élément),
    // puis la suite de la piste décalée pour lui faire de la place.
    frozen.start = insertAfterId ? itemEnd(r.item) : r.item.start;
    for (let i = pos; i < items.length; i++) items[i] = shiftWords({ ...items[i], start: items[i].start + dur }, dur);
  }
  items.splice(pos, 0, frozen);
  const tracks = [...q.tracks];
  tracks[r.trackIndex] = { ...r.track, items };
  return done(q, tracks);
}

// ── Réglages par élément ────────────────────────────────────────────────

export function setVolume(p: Project, a: { id: string; volume?: number; muted?: boolean; fadeIn?: number; fadeOut?: number }): Project {
  const ref = reqSound(p, a?.id);
  const it = ref.item;
  const next = { ...it };
  if (a.volume !== undefined) next.volume = inRange(a.volume, "volume", 0, VOLUME_MAX);
  if (a.muted !== undefined) next.muted = bool(a.muted, "muted");
  if (a.fadeIn !== undefined) next.fadeIn = Math.min(it.duration, inRange(a.fadeIn, "fadeIn", 0, 60));
  if (a.fadeOut !== undefined) next.fadeOut = Math.min(it.duration, inRange(a.fadeOut, "fadeOut", 0, 60));
  return replaceAt(p, ref, next);
}

export function setTransform(p: Project, a: { id: string; transform?: Partial<Transform>; fit?: MediaItem["fit"] }): Project {
  const ref = req(p, a?.id);
  const it = ref.item;
  if (it.type === "audio") fail("Audio items have no transform.");
  let next: Item = it;
  if (a.transform !== undefined) next = { ...next, transform: { ...it.transform, ...validateTransform(a.transform) } } as Item;
  if (a.fit !== undefined) {
    if (it.type !== "media") fail("Only videos and photos have a fit mode.");
    next = { ...(next as MediaItem), fit: oneOf(a.fit, "fit", ["fill", "fit"] as const) };
  }
  return replaceAt(p, ref, next);
}

export function setCrop(p: Project, a: { id: string; crop: Crop | null }): Project {
  const ref = reqMedia(p, a?.id);
  if (a.crop === null) {
    const { crop: _c, ...rest } = ref.item;
    void _c;
    return replaceAt(p, ref, rest as MediaItem);
  }
  if (!a.crop || typeof a.crop !== "object") fail("crop must be an object or null.");
  const c = {
    x: inRange(a.crop.x, "crop.x", 0, 1), y: inRange(a.crop.y, "crop.y", 0, 1),
    w: inRange(a.crop.w, "crop.w", 0.01, 1), h: inRange(a.crop.h, "crop.h", 0.01, 1),
  };
  if (c.x + c.w > 1 + EPS || c.y + c.h > 1 + EPS) fail("crop must stay inside the media.");
  return replaceAt(p, ref, { ...ref.item, crop: c });
}

export function setAdjust(p: Project, a: { id: string; adjust: Partial<Adjust> }): Project {
  const ref = reqMedia(p, a?.id);
  if (!a.adjust || typeof a.adjust !== "object") fail("adjust must be an object.");
  const next = { ...ref.item.adjust };
  for (const key of Object.keys(a.adjust) as (keyof Adjust)[]) {
    if (!(key in DEFAULT_ADJUST)) fail(`Unknown adjust setting: ${key}`);
    const lo = key === "vignette" || key === "sharpen" ? 0 : -100;
    next[key] = inRange(a.adjust[key], `adjust.${key}`, lo, 100);
  }
  return replaceAt(p, ref, { ...ref.item, adjust: next });
}

export function setFilter(p: Project, a: { id: string; filter: string; intensity?: number }): Project {
  const ref = reqMedia(p, a?.id);
  const filter = oneOf(a.filter, "filter", FILTER_IDS);
  const filterIntensity = a.intensity === undefined ? ref.item.filterIntensity : inRange(a.intensity, "intensity", 0, 1);
  return replaceAt(p, ref, { ...ref.item, filter, filterIntensity });
}

export function setEffect(p: Project, a: { id: string; effect: EffectKind }): Project {
  const ref = reqMedia(p, a?.id);
  return replaceAt(p, ref, { ...ref.item, effect: oneOf(a.effect, "effect", EFFECT_KINDS) });
}

/** Transition entre cet élément et le SUIVANT de la même piste. */
export function setTransition(p: Project, a: { id: string; kind: TransitionKind; duration?: number }): Project {
  const ref = reqMedia(p, a?.id);
  const kind = oneOf(a.kind, "kind", TRANSITION_KINDS);
  if (kind === "none") {
    if (!ref.item.transition) return p;
    const { transition: _t, ...rest } = ref.item;
    void _t;
    return replaceAt(p, ref, rest as MediaItem);
  }
  const next = ref.track.items[ref.index + 1];
  if (!next || Math.abs(next.start - itemEnd(ref.item)) > 1e-3) fail("A transition needs a next item right after this one.");
  const want = a.duration === undefined ? ref.item.transition?.duration ?? 0.5 : inRange(a.duration, "duration", 0.05, 5);
  const duration = Math.max(0.05, Math.min(want, ref.item.duration, next.duration));
  return replaceAt(p, ref, { ...ref.item, transition: { kind, duration } });
}

export function setChromaKey(p: Project, a: { id: string; chromaKey: ChromaKey | null }): Project {
  const ref = reqMedia(p, a?.id);
  if (a.chromaKey === null) {
    const { chromaKey: _k, ...rest } = ref.item;
    void _k;
    return replaceAt(p, ref, rest as MediaItem);
  }
  if (!a.chromaKey || typeof a.chromaKey !== "object") fail("chromaKey must be an object or null.");
  if (typeof a.chromaKey.color !== "string" || !HEX.test(a.chromaKey.color)) fail("chromaKey.color must be #RRGGBB.");
  const chromaKey: ChromaKey = {
    color: a.chromaKey.color.toUpperCase(),
    similarity: inRange(a.chromaKey.similarity, "chromaKey.similarity", 0, 1),
    smoothness: inRange(a.chromaKey.smoothness, "chromaKey.smoothness", 0, 1),
  };
  return replaceAt(p, ref, { ...ref.item, chromaKey });
}

export function setCutout(p: Project, a: { id: string; cutout: boolean }): Project {
  const ref = reqMedia(p, a?.id);
  return replaceAt(p, ref, { ...ref.item, cutout: bool(a.cutout, "cutout") });
}

/** Retouches d'un clip (Retouch) : patch fusionné partie par partie ; null = tout retirer. */
export function setFx(p: Project, a: { id: string; fx: ClipFxPatch | null }): Project {
  const ref = reqMedia(p, a?.id);
  const drop = () => {
    if (ref.item.fx === undefined) return p;
    const { fx: _f, ...rest } = ref.item;
    void _f;
    return replaceAt(p, ref, rest as MediaItem);
  };
  if (a.fx === null) return drop();
  if (!a.fx || typeof a.fx !== "object") fail("Retouch settings must be an object or null.");
  const next = mergeFx(ref.item.fx, a.fx);
  // Une photo (ou un arrêt sur image) ne bouge pas : y DEMANDER la stabilisation est refusé.
  // Celle d'un clip figé après coup reste enregistrée (le rendu l'ignore, fxNeeds still).
  if (next?.stabilize && a.fx.stabilize && isStill(p, ref.item)) fail("Stabilization works on videos only.");
  return next ? replaceAt(p, ref, { ...ref.item, fx: next }) : drop();
}

/** « Apply to all clips » : le fx du clip `fromId` sur chaque clip média de la piste principale (photos : sans stabilisation). */
export function copyFxToAll(p: Project, a: { fromId: string }): Project {
  const ref = reqMedia(p, a?.fromId);
  const main = p.tracks[0];
  if (!main) return p;
  if (main.locked) fail("This track is locked.");
  const src = normalizeFx(ref.item.fx, "lenient");
  let changed = false;
  const items = main.items.map((it) => {
    if (it.type !== "media" || it.id === ref.item.id) return it;
    let f: ClipFx | undefined = src ? (JSON.parse(JSON.stringify(src)) as ClipFx) : undefined;
    if (f && isStill(p, it)) {
      delete f.stabilize;
      f = normalizeFx(f, "lenient");
    }
    if (!f) {
      if (it.fx === undefined) return it;
      const { fx: _f, ...rest } = it;
      void _f;
      changed = true;
      return rest as MediaItem;
    }
    changed = true;
    return { ...it, fx: f };
  });
  if (!changed) return p;
  const tracks = [...p.tracks];
  tracks[0] = { ...main, items };
  return done(p, tracks);
}

export function setVoiceFx(p: Project, a: { id: string; voiceFx: NonNullable<MediaItem["voiceFx"]> }): Project {
  const ref = reqSound(p, a?.id);
  return replaceAt(p, ref, { ...ref.item, voiceFx: oneOf(a.voiceFx, "voiceFx", VOICE_FX) });
}

/** Style d'un texte ou d'un sous-titre. `applyToTrack` : le même style sur
 *  tous les éléments de la piste (les sous-titres se règlent d'un coup dans Edits). */
export function setTextStyle(p: Project, a: { id: string; style: Partial<TextStyle>; applyToTrack?: boolean }): Project {
  const ref = reqTextual(p, a?.id);
  const patch = validateStyle(a.style);
  if (!a.applyToTrack) return replaceAt(p, ref, { ...ref.item, style: { ...ref.item.style, ...patch } });
  const tracks = [...p.tracks];
  tracks[ref.trackIndex] = {
    ...ref.track,
    items: ref.track.items.map((x) => (x.type === "text" || x.type === "caption" ? { ...x, style: { ...x.style, ...patch } } : x)),
  };
  return done(p, tracks);
}

export function setText(p: Project, a: { id: string; text?: string; animIn?: TextAnim; animOut?: TextAnim }): Project {
  const ref = req(p, a?.id);
  if (ref.item.type !== "text") fail("This operation needs a text item.");
  const it = ref.item as TextItem;
  const next: TextItem = { ...it };
  if (a.text !== undefined) next.text = str(a.text, "text");
  if (a.animIn !== undefined) next.animIn = oneOf(a.animIn, "animIn", TEXT_ANIMS);
  if (a.animOut !== undefined) next.animOut = oneOf(a.animOut, "animOut", TEXT_ANIMS);
  return replaceAt(p, ref, next);
}

/** Mots, surlignage et mots mis en valeur d'un sous-titre. */
export function setCaption(p: Project, a: { id: string; words?: CaptionWord[]; highlight?: boolean; highlightColor?: string; highlightStyle?: CaptionItem["highlightStyle"]; emphasis?: number[] }): Project {
  const ref = req(p, a?.id);
  if (ref.item.type !== "caption") fail("This operation needs a caption item.");
  const it = ref.item as CaptionItem;
  const next: CaptionItem = { ...it };
  if (a.words !== undefined) {
    next.words = validateWords(a.words).sort((x, y) => x.s - y.s);
    next.emphasis = next.emphasis.filter((i) => i < next.words.length);
  }
  if (a.highlight !== undefined) next.highlight = bool(a.highlight, "highlight");
  if (a.highlightColor !== undefined) next.highlightColor = color(a.highlightColor, "highlightColor");
  if (a.highlightStyle !== undefined) next.highlightStyle = oneOf(a.highlightStyle, "highlightStyle", ["pill", "text"] as const);
  if (a.emphasis !== undefined) {
    if (!Array.isArray(a.emphasis)) fail("emphasis must be an array.");
    next.emphasis = [...new Set(a.emphasis.map((i) => Math.round(inRange(i, "emphasis index", 0, next.words.length - 1))))].sort((x, y) => x - y);
  }
  return replaceAt(p, ref, next);
}

/** Nouveau texte d'un sous-titre en gardant son minutage : même nombre de mots
 *  → chaque mot garde ses instants (on corrige l'orthographe sans décaler le
 *  karaoké) ; sinon les mots se partagent la même plage au prorata de leur
 *  longueur (un mot long dure plus longtemps qu'un « a »). */
export function retimeWords(words: readonly CaptionWord[], text: string, start: number, end: number): CaptionWord[] {
  const toks = text.trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return [];
  if (toks.length === words.length) return words.map((w, i) => ({ ...w, w: toks[i] }));
  const s0 = words.length ? words[0].s : start;
  const e0 = words.length ? Math.max(words[words.length - 1].e, s0 + 0.05) : Math.max(end, start + 0.05);
  const weights = toks.map((tk) => Array.from(tk).length + 1);
  const total = weights.reduce((x, y) => x + y, 0);
  let at = s0;
  return toks.map((tk, i) => {
    const d = ((e0 - s0) * weights[i]) / total;
    const w = { w: tk, s: at, e: at + d };
    at += d;
    return w;
  });
}

/** Texte d'un sous-titre (édition dans le panneau) : minutage gardé (retimeWords). */
export function setCaptionText(p: Project, a: { id: string; text: string }): Project {
  const ref = req(p, a?.id);
  if (ref.item.type !== "caption") fail("This operation needs a caption item.");
  const it = ref.item as CaptionItem;
  const words = retimeWords(it.words, str(a.text, "text"), it.start, itemEnd(it));
  if (!words.length) fail("text must not be empty.");
  const sameCount = words.length === it.words.length;
  return replaceAt(p, ref, { ...it, words, emphasis: sameCount ? it.emphasis : it.emphasis.filter((i) => i < words.length) });
}

export interface FindReplaceArgs {
  find: string;
  replace: string;
  /** Respecter la casse (défaut : non). */
  matchCase?: boolean;
  /** Mot entier seulement (défaut : oui — « fr » ne touche pas « free »). */
  wholeWord?: boolean;
}

function findRegex(a: FindReplaceArgs): RegExp {
  const find = str(a?.find, "find").trim();
  if (!find) fail("find must not be empty.");
  const esc = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const whole = a.wholeWord !== false;
  const body = whole ? `(?<![\\p{L}\\p{N}'])${esc}(?![\\p{L}\\p{N}'])` : esc;
  return new RegExp(body, `gu${a.matchCase ? "" : "i"}`);
}

/** Nombre d'occurrences dans tous les sous-titres (aperçu avant de remplacer). */
export function countInCaptions(p: Project, a: Omit<FindReplaceArgs, "replace">): number {
  const re = findRegex({ ...a, replace: "" });
  let n = 0;
  for (const tr of p.tracks) for (const it of tr.items) {
    if (it.type !== "caption") continue;
    n += (it.words.map((w) => w.w).join(" ").match(re) ?? []).length;
  }
  return n;
}

/** Chercher / remplacer dans TOUS les sous-titres (un mot sensible à maquiller
 *  partout : « sex » → « s€x »). Le minutage est gardé (retimeWords) ; un
 *  sous-titre vidé disparaît. */
export function replaceInCaptions(p: Project, a: FindReplaceArgs): Project {
  const re = findRegex(a);
  const rep = str(a.replace, "replace");
  let changed = false;
  const tracks = p.tracks.map((tr) => {
    if (tr.kind !== "caption" || tr.locked) return tr;
    let touched = false;
    const items: Item[] = [];
    for (const it of tr.items) {
      if (it.type !== "caption") { items.push(it); continue; }
      const text = it.words.map((w) => w.w).join(" ");
      re.lastIndex = 0;
      const next = text.replace(re, () => rep);
      if (next === text) { items.push(it); continue; }
      touched = true;
      const words = retimeWords(it.words, next, it.start, itemEnd(it));
      if (!words.length) continue;
      items.push({ ...it, words, emphasis: words.length === it.words.length ? it.emphasis : it.emphasis.filter((i) => i < words.length) });
    }
    if (!touched) return tr;
    changed = true;
    return { ...tr, items };
  });
  return changed ? done(p, tracks) : p;
}

// ── Plages, médias partagés, emplacements de modèle ─────────────────────

/** Retire la plage [from, to] (temps de la timeline) d'un élément : coupe aux
 *  deux bords puis supprime le morceau du milieu. Sur la piste principale la
 *  suite recolle (aimantée). Une plage à moins d'une durée minimale d'un bord
 *  va jusqu'au bord. L'élément d'origine garde son id (morceau de gauche). */
export function removeRange(p: Project, a: { id: string; from: number; to: number }): Project {
  const ref = req(p, a?.id);
  const it = ref.item;
  const end = itemEnd(it);
  let from = Math.max(it.start, finite(a.from, "from"));
  let to = Math.min(end, finite(a.to, "to"));
  if (to - from < MIN_DURATION - EPS) fail("The range to remove is too short.");
  if (from - it.start < MIN_DURATION) from = it.start;
  if (end - to < MIN_DURATION) to = end;
  if (from <= it.start + EPS && to >= end - EPS) return remove(p, { id: it.id });
  let q = p;
  if (to < end - EPS) q = split(q, { id: it.id, at: to });
  if (from > it.start + EPS) {
    const mid = uid();
    q = split(q, { id: it.id, at: from, newId: mid });
    return remove(q, { id: mid });
  }
  return remove(q, { id: it.id });
}

/** Plusieurs plages d'un coup (coupe des silences) : appliquées de la DROITE
 *  vers la gauche, pour que les plages précédentes gardent leurs temps malgré
 *  la piste principale qui recolle. Une plage devenue invalide est ignorée. */
export function removeRanges(p: Project, a: { ranges: { id: string; from: number; to: number }[] }): Project {
  if (!Array.isArray(a?.ranges)) fail("ranges must be an array.");
  const sorted = [...a.ranges].sort((x, y) => finite(y.from, "from") - finite(x.from, "from"));
  let q = p;
  for (const r of sorted) {
    if (!findItem(q, r.id)) continue;
    try { q = removeRange(q, r); } catch { /* plage trop courte ou hors de l'élément : ignorée */ }
  }
  return q;
}

/** Remplace un média PARTOUT où il sert (remplir un emplacement de modèle) :
 *  chaque élément garde sa place, sa durée et ses réglages ; la durée est
 *  raccourcie si le nouveau média est trop court. L'ancienne fiche disparaît. */
export function swapMedia(p: Project, a: { mediaId: string; media: MediaRef }): Project {
  const oldId = str(a?.mediaId, "mediaId");
  if (!p.media[oldId]) fail(`Media not found: ${oldId}`);
  const m = validateMedia(a.media);
  if (m.id === oldId) fail("The new media must have another id.");
  const max = m.kind !== "image" && m.duration && m.duration > 0 ? m.duration : Infinity;
  const tracks = p.tracks.map((tr) => {
    if (!tr.items.some((it) => (it.type === "media" || it.type === "audio") && it.mediaId === oldId)) return tr;
    return {
      ...tr,
      items: tr.items.map((it): Item => {
        if ((it.type !== "media" && it.type !== "audio") || it.mediaId !== oldId) return it;
        if (it.type === "media") {
          if (m.kind === "audio") fail("Use an audio item for an audio file.");
          if (m.kind === "image") return { ...it, mediaId: m.id, inPoint: 0, speed: 1, reverse: false, freeze: false };
          if (it.freeze) return { ...it, mediaId: m.id, inPoint: Math.min(it.inPoint, Math.max(0, max - 0.001)) };
        } else {
          if (m.kind === "image") fail("A photo has no sound.");
          if (m.kind === "video" && m.hasAudio === false) fail("This video has no sound.");
        }
        const need = it.duration * it.speed;
        const inPoint = Math.max(0, Math.min(it.inPoint, max - need));
        const duration = Math.max(MIN_DURATION, Math.min(it.duration, (max - inPoint) / it.speed));
        return { ...it, mediaId: m.id, inPoint, duration } as Item;
      }),
    };
  });
  const { [oldId]: _old, ...media } = p.media;
  void _old;
  return done({ ...p, media: { ...media, [m.id]: m } }, tracks);
}

/** Retire tous les éléments d'un média et sa fiche (emplacement de modèle laissé vide). */
export function removeMediaUses(p: Project, a: { mediaId: string }): Project {
  const id = str(a?.mediaId, "mediaId");
  if (!p.media[id]) fail(`Media not found: ${id}`);
  const tracks = p.tracks.map((tr) =>
    tr.items.some((it) => (it.type === "media" || it.type === "audio") && it.mediaId === id)
      ? { ...tr, items: tr.items.filter((it) => !((it.type === "media" || it.type === "audio") && it.mediaId === id)) }
      : tr,
  );
  const { [id]: _old, ...media } = p.media;
  void _old;
  return done({ ...p, media }, tracks);
}

// ── Images-clés ─────────────────────────────────────────────────────────

/** Ajoute (ou remplace) une image-clé. `t` est RELATIF au début de l'élément ;
 *  sans `v`, la valeur courante à cet instant est figée (comme le bouton ◆ d'Edits). */
export function addKeyframe(p: Project, a: { id: string; prop: AnimProp; t: number; v?: number; ease?: Ease }): Project {
  const ref = req(p, a?.id);
  const it = ref.item;
  const prop = oneOf(a.prop, "prop", ANIM_PROPS);
  if (prop === "volume" && it.type !== "media" && it.type !== "audio") fail("Only videos and audio have a volume.");
  if (prop !== "volume" && it.type === "audio") fail("Audio items only animate their volume.");
  const t = inRange(a.t, "t", 0, it.duration);
  const v = a.v === undefined ? propAt(it, prop, t) : finite(a.v, "v");
  if (prop === "volume" && (v < 0 || v > VOLUME_MAX)) fail(`v must be between 0 and ${VOLUME_MAX}.`);
  if (prop === "opacity" && (v < 0 || v > 1)) fail("v must be between 0 and 1.");
  if (prop === "scale" && v <= 0) fail("v must be greater than 0.");
  const k: Keyframe = { t, v, ...(a.ease !== undefined ? { ease: oneOf(a.ease, "ease", EASES) } : {}) };
  const list = (it.keyframes?.[prop] ?? []).filter((x) => Math.abs(x.t - t) > KF_EPS);
  list.push(k);
  list.sort((x, y) => x.t - y.t);
  return replaceAt(p, ref, { ...it, keyframes: { ...(it.keyframes ?? {}), [prop]: list } } as Item);
}

export function removeKeyframe(p: Project, a: { id: string; prop: AnimProp; t: number }): Project {
  const ref = req(p, a?.id);
  const prop = oneOf(a.prop, "prop", ANIM_PROPS);
  const t = finite(a.t, "t");
  const list = ref.item.keyframes?.[prop] ?? [];
  const kept = list.filter((x) => Math.abs(x.t - t) > KF_EPS);
  if (kept.length === list.length) fail("No keyframe at this time.");
  const kf = { ...(ref.item.keyframes ?? {}) };
  if (kept.length) kf[prop] = kept;
  else delete kf[prop];
  return replaceAt(p, ref, cleanKeyframes({ ...ref.item, keyframes: kf } as Item));
}

// ── Audio ───────────────────────────────────────────────────────────────

/** Détache le son d'une vidéo : nouvel élément audio (rôle « extracted »), à
 *  la même place, et la vidéo devient muette. */
export function extractAudio(p: Project, a: { id: string; newId?: string }): Project {
  const ref = reqMedia(p, a?.id);
  const it = ref.item;
  const m = p.media[it.mediaId];
  if (!m || m.kind !== "video") fail("Only videos have a sound to extract.");
  if (m.hasAudio === false) fail("This video has no sound.");
  if (it.freeze) fail("A freeze frame has no sound.");
  if (it.reverse) fail("Cannot extract the sound of a reversed clip.");
  const id = newId(a.newId, p);
  const audio: AudioItem = {
    id, type: "audio", mediaId: it.mediaId, start: it.start, duration: it.duration, inPoint: it.inPoint, speed: it.speed,
    volume: it.volume, muted: false, fadeIn: it.fadeIn, fadeOut: it.fadeOut, role: "extracted",
    ...(it.voiceFx ? { voiceFx: it.voiceFx } : {}),
    ...(it.keyframes?.volume ? { keyframes: { volume: it.keyframes.volume } } : {}),
  };
  const tracks = [...p.tracks];
  const items = [...ref.track.items];
  items[ref.index] = { ...it, muted: true };
  tracks[ref.trackIndex] = { ...ref.track, items };
  placeItem(tracks, audio);
  return done(p, tracks);
}

/** Repères de beat d'un élément audio (s, temps SOURCE). */
export function setBeats(p: Project, a: { id: string; beats: number[] }): Project {
  const ref = req(p, a?.id);
  if (ref.item.type !== "audio") fail("Beats belong to audio items.");
  if (!Array.isArray(a.beats)) fail("beats must be an array.");
  const beats = [...new Set(a.beats.map((b, i) => { const x = finite(b, `beats[${i}]`); if (x < 0) fail("beats must be positive."); return Math.round(x * 1000) / 1000; }))].sort((x, y) => x - y);
  return replaceAt(p, ref, { ...(ref.item as AudioItem), beats });
}

// ── Projet ──────────────────────────────────────────────────────────────

export function setRatio(p: Project, a: { ratio: Ratio }): Project {
  const ratio = oneOf(a?.ratio, "ratio", RATIOS);
  return ratio === p.ratio ? p : { ...p, ratio };
}

export function setBackground(p: Project, a: { color: string }): Project {
  const background = color(a?.color, "color");
  return background === p.background ? p : { ...p, background };
}

export function setFps(p: Project, a: { fps: Fps }): Project {
  if (a?.fps !== 30 && a?.fps !== 60) fail("fps must be 30 or 60.");
  return a.fps === p.fps ? p : { ...p, fps: a.fps };
}

export function setDuckUnderMusic(p: Project, a: { on: boolean }): Project {
  const on = bool(a?.on, "on");
  return on === p.duckUnderMusic ? p : { ...p, duckUnderMusic: on };
}

/** Son coupé / piste masquée / piste verrouillée. */
export function setTrack(p: Project, a: { trackId: string; muted?: boolean; hidden?: boolean; locked?: boolean }): Project {
  const i = p.tracks.findIndex((t) => t.id === a?.trackId);
  if (i < 0) fail(`Track not found: ${String(a?.trackId)}`);
  const tr = { ...p.tracks[i] };
  if (a.muted !== undefined) tr.muted = bool(a.muted, "muted");
  if (a.hidden !== undefined) tr.hidden = bool(a.hidden, "hidden");
  if (a.locked !== undefined) tr.locked = bool(a.locked, "locked");
  const tracks = [...p.tracks];
  tracks[i] = tr;
  return { ...p, tracks };
}

// ── Presets d'un clip (Adam, 2026-10-20) ────────────────────────────────
// Un preset garde TOUT ce qui fait le montage d'un clip de la piste
// principale, sans la vidéo elle-même : ses réglages (vitesse, son, cadrage,
// couleur, filtre, effet, transition, fond vert, détourage, voix, images-clés,
// retouches fx)
// et ce qui est posé PAR-DESSUS pendant qu'il passe — textes (style, place,
// animations, minutage), superpositions, musiques et sons. Appliqué à un autre
// clip, tout est reposé à la même place relative, coupé à sa durée.
//
// Hors preset : les sous-titres (ils viennent de la voix de CE clip) et le son
// extrait du clip lui-même.

/** Réglages d'un clip repris par un preset. */
export const PRESET_LOOK_KEYS = [
  "speed", "reverse", "freeze", "volume", "muted", "fadeIn", "fadeOut", "fit", "transform", "crop", "adjust",
  "filter", "filterIntensity", "effect", "transition", "chromaKey", "cutout", "voiceFx", "keyframes", "fx",
] as const;
export type ClipLook = Partial<Pick<MediaItem, (typeof PRESET_LOOK_KEYS)[number]>>;

/** Élément posé sur le clip : `offset` = début relatif au clip (s). */
export interface PresetLayer {
  offset: number;
  item: Omit<TextItem, "id" | "start"> | Omit<MediaItem, "id" | "start"> | Omit<AudioItem, "id" | "start">;
}

export interface ClipPreset {
  look: ClipLook;
  layers: PresetLayer[];
  /** Fichiers des superpositions et des sons (clé = mediaId des éléments). */
  media: Record<string, MediaRef>;
}

function windowKeyframes(kf: Item["keyframes"], cut: number, dur: number): Item["keyframes"] {
  if (!kf) return undefined;
  const out: NonNullable<Item["keyframes"]> = {};
  for (const prop of Object.keys(kf) as AnimProp[]) {
    const list = (kf[prop] ?? []).map((x) => ({ ...x, t: x.t - cut })).filter((x) => x.t >= -1e-6 && x.t <= dur + 1e-6);
    if (list.length) out[prop] = list.map((x) => ({ ...x, t: Math.max(0, Math.min(dur, x.t)) }));
  }
  return Object.keys(out).length ? out : undefined;
}

/** Ce qu'un preset garderait du clip `id` (piste principale). */
export function extractPreset(p: Project, a: { id: string }): ClipPreset {
  const ref = reqMedia(p, a?.id);
  if (ref.trackIndex !== 0) fail("Templates are made from a clip of the main track.");
  const clip = ref.item;
  const cs = clip.start, ce = itemEnd(clip);
  const look: ClipLook = {};
  for (const k of PRESET_LOOK_KEYS) {
    const v = clip[k];
    if (v !== undefined) (look as Record<string, unknown>)[k] = JSON.parse(JSON.stringify(v));
  }
  const layers: PresetLayer[] = [];
  const media: Record<string, MediaRef> = {};
  p.tracks.forEach((tr, ti) => {
    if (ti === 0 || tr.hidden || (tr.kind !== "overlay" && tr.kind !== "text" && tr.kind !== "audio")) return;
    for (const it of tr.items) {
      const from = Math.max(it.start, cs), to = Math.min(itemEnd(it), ce);
      if (to - from < MIN_DURATION - 1e-6) continue;
      if (it.type === "caption") continue;
      if ((it.type === "media" || it.type === "audio") && it.mediaId === clip.mediaId) continue; // son / image du clip lui-même
      const cut = from - it.start;
      const dur = to - from;
      const { id: _id, start: _start, ...rest } = JSON.parse(JSON.stringify(it)) as Item;
      void _id; void _start;
      const item = { ...rest, duration: dur } as PresetLayer["item"];
      if ((item.type === "media" || item.type === "audio") && cut > 0) item.inPoint = item.inPoint + cut * item.speed;
      const kf = windowKeyframes(it.keyframes, cut, dur);
      if (kf) item.keyframes = kf; else delete item.keyframes;
      if (item.type === "media" || item.type === "audio") {
        const m = p.media[item.mediaId];
        if (!m || m.source.type === "slot" || m.source.type === "local") continue; // fichier pas encore dans le cloud
        media[m.id] = JSON.parse(JSON.stringify(m));
      }
      layers.push({ offset: from - cs, item });
    }
  });
  return { look, layers, media };
}

/** Pose un preset sur le clip `id` (piste principale). */
export function applyPreset(p: Project, a: { id: string; preset: ClipPreset }): Project {
  const ref = reqMedia(p, a?.id);
  if (ref.trackIndex !== 0) fail("Templates apply to a clip of the main track.");
  const preset = a.preset;
  if (!preset || typeof preset !== "object" || !preset.look) fail("Invalid template.");
  const still = isStill(p, ref.item);
  const look = { ...preset.look };
  // Une photo n'a ni vitesse, ni son, ni lecture à l'envers.
  if (still || p.media[ref.item.mediaId]?.kind === "image") {
    delete look.speed; delete look.reverse; delete look.volume; delete look.muted; delete look.fadeIn; delete look.fadeOut; delete look.voiceFx;
  }
  // Retouch : les modèles enregistrés ne sont jamais validés par le serveur, d'où la
  // relecture lenient (un fx invalide est jeté sans bruit) ; une photo ne se stabilise pas.
  if (look.fx !== undefined) {
    const f = normalizeFx(look.fx, "lenient");
    if (f && (still || p.media[ref.item.mediaId]?.kind === "image")) delete f.stabilize;
    if (f && FX_PARTS.some((k) => f[k] !== undefined)) look.fx = f;
    else delete look.fx;
  }
  const { speed, keyframes, ...plain } = look;
  let q = replaceAt(p, ref, { ...ref.item, ...(JSON.parse(JSON.stringify(plain)) as ClipLook) });
  if (speed !== undefined && !(findItem(q, ref.item.id)!.item as MediaItem).freeze && !still) q = setSpeed(q, { id: ref.item.id, speed });
  const cur = findItem(q, ref.item.id)!;
  const clip = cur.item as MediaItem;
  const kf = windowKeyframes(keyframes, 0, clip.duration);
  q = replaceAt(q, cur, cleanKeyframes({ ...clip, keyframes: kf }));

  const placed = findItem(q, ref.item.id)!.item as MediaItem;
  const cs = placed.start, dur = placed.duration;
  const tracks = [...q.tracks];
  let mediaMap = q.media;
  for (const layer of preset.layers ?? []) {
    const off = Number(layer?.offset);
    if (!Number.isFinite(off) || off < 0 || off > dur - MIN_DURATION) continue;
    const d = Math.min(Number(layer.item?.duration) || 0, dur - off);
    if (!(d >= MIN_DURATION)) continue;
    const src = JSON.parse(JSON.stringify(layer.item)) as Item;
    const it = { ...src, id: uid(), start: cs + off, duration: d } as Item;
    if (it.type === "caption") continue;
    if (it.type === "media" || it.type === "audio") {
      const m = preset.media?.[it.mediaId];
      if (!m) continue;
      if (!mediaMap[m.id]) mediaMap = { ...mediaMap, [m.id]: m };
    }
    const k2 = windowKeyframes(it.keyframes, 0, d);
    if (k2) it.keyframes = k2; else delete it.keyframes;
    placeItem(tracks, it);
  }
  return done({ ...q, media: mediaMap }, tracks);
}
