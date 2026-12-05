// Éditeur vidéo v2 — modèle de données (contrat commun du moteur, de l'interface,
// du stockage cloud et, plus tard, du connecteur Claude).
//
// Demande d'Adam (2026-10-07) : un éditeur « très similaire à l'app Edits
// d'Instagram », intégré au CRM et au Content Tracker, pilotable plus tard par
// Claude (connecteur MCP). Ce fichier ne contient QUE des types, des valeurs par
// défaut et des fonctions pures : il est partagé par le navigateur, le serveur
// (routes /api/editor) et les tests. Spécification : docs/editor-v2/SPEC.md.
//
// Unités : secondes (temps de la timeline) ; positions et tailles en fraction
// du cadre (0..1, centre = 0,5) pour rester indépendantes de la résolution.
import type { ClipFx } from "./fx/types";

export type Ratio = "9:16" | "4:5" | "1:1" | "16:9";
export const RATIO_SIZE: Record<Ratio, { w: number; h: number }> = {
  "9:16": { w: 1080, h: 1920 },
  "4:5": { w: 1080, h: 1350 },
  "1:1": { w: 1080, h: 1080 },
  "16:9": { w: 1920, h: 1080 },
};
export type Fps = 30 | 60;

/** Où se trouve le fichier d'un média. */
export type MediaSource =
  // Content Tracker (relais Drive signé). `cacheKey` : copie du fichier dans le
  // stockage de l'éditeur (R2), faite en fond après le premier chargement —
  // lecture immédiate ensuite, au lieu de passer par Google Drive (2,5-3 s
  // par morceau ; Adam, 2026-10-20).
  | { type: "ct"; contentId: string; cacheKey?: string }
  | { type: "r2"; key: string } // déposé par l'éditeur sur R2 (crm/editor/media/…)
  | { type: "local"; fileKey: string } // pas encore envoyé (IndexedDB du navigateur)
  // Emplacement vide d'un projet créé depuis un modèle (lib/editor-templates) :
  // on le remplit avec un clip choisi (ops.swapMedia), sinon rien ne s'affiche.
  | { type: "slot" };

export interface MediaRef {
  id: string;
  kind: "video" | "image" | "audio";
  name: string;
  source: MediaSource;
  /** Durée réelle du fichier (s) — vidéo et audio. */
  duration?: number;
  width?: number;
  height?: number;
  hasAudio?: boolean;
  /** Modèle du Content Tracker d'où vient le média (pour l'export vers Edit). */
  ctModel?: string;
  ctFolderId?: string;
}

export type Ease = "linear" | "in" | "out" | "inOut" | "hold";
export interface Keyframe {
  /** Temps RELATIF au début de l'élément (s). */
  t: number;
  v: number;
  ease?: Ease;
}
/** Propriétés animables (images-clés). */
export type AnimProp = "x" | "y" | "scale" | "rotation" | "opacity" | "volume";
export type Keyframes = Partial<Record<AnimProp, Keyframe[]>>;

export interface Transform {
  /** Centre de l'élément en fraction du cadre (0,5 / 0,5 = centré). */
  x: number;
  y: number;
  /** 1 = l'élément remplit le cadre (selon `fit`). */
  scale: number;
  /** Degrés. */
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  opacity: number; // 0..1
}
export const DEFAULT_TRANSFORM: Transform = { x: 0.5, y: 0.5, scale: 1, rotation: 0, flipH: false, flipV: false, opacity: 1 };

/** Réglages (-100..100, 0 = neutre). */
export interface Adjust {
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  tint: number;
  highlights: number;
  shadows: number;
  vignette: number; // 0..100
  sharpen: number; // 0..100
}
export const DEFAULT_ADJUST: Adjust = { brightness: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, highlights: 0, shadows: 0, vignette: 0, sharpen: 0 };

export interface Crop {
  /** Rectangle gardé, en fraction du média source. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export type TransitionKind = "none" | "fade" | "dissolve" | "slideLeft" | "slideUp" | "zoomIn" | "zoomOut" | "spin" | "blur" | "flash" | "glitch" | "whip";
export interface Transition {
  kind: TransitionKind;
  /** Durée (s), prise à cheval sur la coupe. */
  duration: number;
}

export type EffectKind =
  | "none" | "bounce" | "fisheye" | "blackout" | "shake" | "zoomPulse" | "rgbSplit" | "vhs"
  | "blurIn" | "flashStrobe" | "mirrorSplit" | "glow";

export interface ChromaKey {
  color: string; // #RRGGBB
  similarity: number; // 0..1
  smoothness: number; // 0..1
}

interface ItemBase {
  id: string;
  /** Début sur la timeline (s). */
  start: number;
  /** Durée sur la timeline (s), vitesse déjà appliquée. */
  duration: number;
  keyframes?: Keyframes;
}

/** Vidéo ou image (piste principale ou superposition / incrustation). */
export interface MediaItem extends ItemBase {
  type: "media";
  mediaId: string;
  /** Point d'entrée dans le média source (s). Image : 0. */
  inPoint: number;
  /** 0,1..10 ; durée source utilisée = duration × speed. */
  speed: number;
  reverse: boolean;
  /** Arrêt sur image : la première image de l'élément tient toute sa durée. */
  freeze: boolean;
  volume: number; // 0..2
  muted: boolean;
  fadeIn: number; // s (audio)
  fadeOut: number;
  fit: "fill" | "fit";
  transform: Transform;
  crop?: Crop;
  adjust: Adjust;
  /** Préréglage de filtre (FILTER_PRESETS), appliqué avant `adjust`. */
  filter: string;
  filterIntensity: number; // 0..1
  effect: EffectKind;
  /** Transition vers l'élément SUIVANT de la même piste. */
  transition?: Transition;
  chromaKey?: ChromaKey;
  /** Détourage (suppression du fond) — calculé dans le navigateur. */
  cutout: boolean;
  voiceFx?: "none" | "robot" | "chipmunk" | "deep" | "echo" | "radio";
  /** Retouch (fx) : neutre quand absent. */
  fx?: ClipFx;
}

export type TextAnim = "none" | "fade" | "pop" | "slideUp" | "slideDown" | "typewriter" | "bounce" | "zoom" | "wiggle";
export interface TextStyle {
  font: string; // famille (TEXT_FONTS)
  size: number; // fraction de la largeur du cadre (0,06 = 6 %)
  color: string;
  /** Fond : aucun, plein (bulle à la Instagram), translucide. */
  bg: "none" | "solid" | "translucent";
  bgColor: string;
  align: "left" | "center" | "right";
  bold: boolean;
  italic: boolean;
  outline: boolean;
  outlineColor: string;
  shadow: boolean;
  /** Style « bandeau Snapchat » (mêmes proportions que l'app, fenêtre 9:16). */
  snap: boolean;
  letterSpacing: number;
  lineHeight: number;
}
export const DEFAULT_TEXT_STYLE: TextStyle = {
  font: "Modern", size: 0.065, color: "#FFFFFF", bg: "none", bgColor: "#000000", align: "center",
  bold: true, italic: false, outline: false, outlineColor: "#000000", shadow: false, snap: false, letterSpacing: 0, lineHeight: 1.2,
};

export interface TextItem extends ItemBase {
  type: "text";
  text: string;
  style: TextStyle;
  transform: Transform;
  animIn: TextAnim;
  animOut: TextAnim;
}

/** Sous-titres automatiques : un élément = une courte phrase, mots horodatés. */
export interface CaptionWord {
  w: string;
  /** Temps ABSOLUS sur la timeline (s). */
  s: number;
  e: number;
}
export interface CaptionItem extends ItemBase {
  type: "caption";
  words: CaptionWord[];
  style: TextStyle;
  transform: Transform;
  /** Mot en cours surligné (karaoké), couleur du surlignage. */
  highlight: boolean;
  highlightColor: string;
  /** Forme du surlignage : pastille de couleur derrière le mot (défaut, comme
   *  Edits) ou mot écrit dans la couleur (karaoké « texte »). */
  highlightStyle?: "pill" | "text";
  /** Mots mis en valeur à la main (indices dans `words`). */
  emphasis: number[];
}

export interface AudioItem extends ItemBase {
  type: "audio";
  mediaId: string;
  inPoint: number;
  speed: number;
  volume: number; // 0..2
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
  role: "music" | "voiceover" | "sfx" | "extracted";
  /** Repères de beat (s, relatifs au média source) — détectés ou posés à la main. */
  beats?: number[];
  voiceFx?: MediaItem["voiceFx"];
  /** Son d'une bibliothèque de réseau (Instagram ou TikTok) : sa licence
   *  limite les réseaux où le montage peut être publié (`projectLicence`). */
  music?: MusicInfo;
}

/** Réseau d'où vient un son de bibliothèque (Adam, 2026-10-08). */
export type SoundNetwork = "instagram" | "tiktok";
/** Origine d'un son : un réseau, ou un fichier déposé par l'équipe dans « Our
 *  sounds » (« upload » : aucune restriction de réseau — Adam, 2026-10-10). */
export type SoundSource = SoundNetwork | "upload";
/** Réseaux de publication couverts par une licence. */
export type PostNetwork = "instagram" | "facebook" | "tiktok";

/**
 * Son choisi dans « Add music » : bibliothèque d'Instagram (HikerAPI) ou de
 * TikTok (ScrapeCreators), gardé dans « Our sounds ». La licence suit le
 * réseau : un son d'Instagram ne se publie que sur Instagram/Facebook, un son
 * de TikTok que sur TikTok.
 */
export interface MusicInfo {
  source: SoundSource;
  /** Identifiant du son chez le réseau : audio_cluster_id (musique) ou
   *  audio_asset_id (son original) sur Instagram, id de musique sur TikTok. */
  audioId: string;
  title: string;
  artist: string;
  /** Musique sous licence, ou son original d'un créateur. */
  kind?: "music" | "original";
  /** Durée annoncée par le réseau (ms). */
  trackMs?: number;
  /** Le fichier reçu est un extrait, plus court que le morceau annoncé. */
  clip?: boolean;
  /** Début suggéré (ms) : passage mis en avant par Instagram, ou celui d'une
   *  trend. Sert de point d'entrée à l'ajout. */
  suggestedStartMs?: number;
}

/** Réseaux couverts par la licence d'un son. */
export const SOUND_LICENCE: Record<SoundNetwork, PostNetwork[]> = {
  instagram: ["instagram", "facebook"],
  tiktok: ["tiktok"],
};

/** Le son vient-il d'un réseau (donc sous licence) ? Un son déposé n'en a pas. */
export const isNetworkSource = (s: SoundSource): s is SoundNetwork => s === "instagram" || s === "tiktok";

export type Item = MediaItem | TextItem | CaptionItem | AudioItem;

export type TrackKind = "main" | "overlay" | "text" | "caption" | "audio";
export interface Track {
  id: string;
  kind: TrackKind;
  items: Item[];
  muted?: boolean;
  hidden?: boolean;
  locked?: boolean;
}

export interface Project {
  version: 2;
  id: string;
  name: string;
  ratio: Ratio;
  fps: Fps;
  background: string;
  /** Ordre d'affichage : la piste 0 est la piste principale (aimantée, éléments
   *  bout à bout) ; les suivantes se dessinent par-dessus, dans l'ordre. Les
   *  pistes audio ne se dessinent pas. */
  tracks: Track[];
  media: Record<string, MediaRef>;
  /** Couper le son des vidéos quand une musique joue (le « duck » simple). */
  duckUnderMusic: boolean;
  createdAt: string;
  updatedAt: string;
  /** E-mail du créateur (CRM). */
  owner: string;
  /** Destination par défaut de l'export dans le Content Tracker. */
  target?: { ctFolderId: string; ctModel: string };
}

export const uid = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function newProject(owner: string, ratio: Ratio = "9:16", name = "Untitled"): Project {
  const now = new Date().toISOString();
  return {
    version: 2, id: uid(), name, ratio, fps: 30, background: "#000000",
    tracks: [{ id: uid(), kind: "main", items: [] }],
    media: {}, duckUnderMusic: false, createdAt: now, updatedAt: now, owner,
  };
}

export const itemEnd = (it: Item): number => it.start + it.duration;

/** Durée totale : fin du dernier élément visible ou audible. */
export function projectDuration(p: Project): number {
  let end = 0;
  for (const tr of p.tracks) for (const it of tr.items) end = Math.max(end, itemEnd(it));
  return end;
}

/** Un son de bibliothèque réellement utilisé par le montage. */
export interface UsedMusic {
  itemId: string;
  mediaId: string;
  music: MusicInfo;
}

/**
 * Sons de bibliothèque que le montage fait entendre (élément audio non coupé,
 * piste non coupée), un par son. Retirer ou couper le son lève sa licence.
 */
export function projectMusic(p: Project): UsedMusic[] {
  const out: UsedMusic[] = [];
  const seen = new Set<string>();
  for (const tr of p.tracks) {
    for (const it of tr.items) {
      if (it.type !== "audio" || !it.music || it.muted || tr.muted) continue;
      const key = `${it.music.source}:${it.music.audioId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ itemId: it.id, mediaId: it.mediaId, music: it.music });
    }
  }
  return out;
}

/** Un son sous licence (Instagram ou TikTok) utilisé par le montage. */
export type LicensedMusic = UsedMusic & { music: MusicInfo & { source: SoundNetwork } };

export interface ProjectLicence {
  music: LicensedMusic[];
  /** Réseaux d'où viennent les sons utilisés. */
  sources: SoundNetwork[];
  /** Réseaux où le montage peut être publié ; null = aucune restriction ;
   *  [] = sons de réseaux différents mélangés (aucun réseau ne convient). */
  allowed: PostNetwork[] | null;
  mixed: boolean;
}

/** Drapeau de licence du projet et de son export. Un son déposé par l'équipe
 *  (« upload ») ne restreint rien et n'est pas listé. */
export function projectLicence(p: Project): ProjectLicence {
  const music = projectMusic(p).filter((u): u is LicensedMusic => isNetworkSource(u.music.source));
  const sources = [...new Set(music.map((u) => u.music.source))];
  if (!sources.length) return { music, sources, allowed: null, mixed: false };
  const allowed = sources.reduce<PostNetwork[]>((acc, s) => acc.filter((n) => SOUND_LICENCE[s].includes(n)), [...SOUND_LICENCE[sources[0]]]);
  return { music, sources, allowed, mixed: sources.length > 1 };
}

/** Le montage peut-il partir sur ce réseau ? (réseau inconnu = non s'il y a une licence) */
export function licenceAllows(l: Pick<ProjectLicence, "allowed">, network: string): boolean {
  if (!l.allowed) return true;
  return (l.allowed as string[]).includes(network.trim().toLowerCase());
}

const SOURCE_LABEL: Record<SoundSource, string> = { instagram: "Instagram", tiktok: "TikTok", upload: "Our sounds" };

/** Contrôle de forme d'une fiche son reçue du navigateur (null = bonne). */
export function musicShapeError(m: unknown): string | null {
  if (!m || typeof m !== "object" || Array.isArray(m)) return "Invalid music info.";
  const x = m as Record<string, unknown>;
  const text = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
  const ms = (v: unknown) => v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 3_600_000);
  if (x.source !== "instagram" && x.source !== "tiktok" && x.source !== "upload") return "Invalid music source.";
  if (typeof x.audioId !== "string" || !/^\d{1,30}$/.test(x.audioId)) return "Invalid music id.";
  if (!text(x.title, 300) || !text(x.artist, 300)) return "Invalid music title.";
  if (x.kind !== undefined && x.kind !== "music" && x.kind !== "original") return "Invalid music type.";
  if (!ms(x.trackMs) || !ms(x.suggestedStartMs)) return "Invalid music length.";
  if (x.clip !== undefined && typeof x.clip !== "boolean") return "Invalid music info.";
  return null;
}

/** « ♪ Titre · Artiste (Instagram) » — étiquette de l'écran d'export. */
export const musicLabel = (m: MusicInfo): string => `♪ ${m.title}${m.artist ? ` · ${m.artist}` : ""} (${SOURCE_LABEL[m.source]})`;

/** Temps source (s) d'un élément média/audio au temps `t` de la timeline. */
export function sourceTime(it: MediaItem | AudioItem, t: number): number {
  const local = Math.min(Math.max(0, t - it.start), it.duration);
  if (it.type === "media" && it.freeze) return it.inPoint;
  if (it.type === "media" && it.reverse) return it.inPoint + (it.duration - local) * it.speed;
  return it.inPoint + local * it.speed;
}
