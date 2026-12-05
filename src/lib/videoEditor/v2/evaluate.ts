// Éditeur vidéo v2 — évaluation d'un instant du projet.
//
// `frameAt(project, t)` traduit le modèle (pistes, éléments, images-clés,
// animations, transitions) en une liste ORDONNÉE de calques prêts à dessiner,
// avec toutes les valeurs résolues. Le rendu (render.ts) ne fait plus aucun
// calcul de temps : il dessine ce qu'on lui donne. C'est ce qui garantit la
// parité aperçu / export (même évaluation, même dessin) et ce qui rend la
// logique testable sans navigateur.
//
// `audioPlan(project)` fait la même chose pour le son : la liste des segments à
// mixer, chacun avec son enveloppe de gain déjà calculée (volume, images-clés,
// fondus, ducking).
//
// Module PUR : aucun accès au DOM, partagé par le navigateur, le serveur et les tests.
import {
  type AnimProp,
  type AudioItem,
  type CaptionItem,
  type CaptionWord,
  type Ease,
  type EffectKind,
  type Item,
  type Keyframe,
  type Keyframes,
  type MediaItem,
  type MediaRef,
  type Project,
  type TextAnim,
  type TextItem,
  type TextStyle,
  type Track,
  type Transform,
  type TransitionKind,
  itemEnd,
  projectDuration,
  sourceTime,
} from "./model";

// ── Images-clés ─────────────────────────────────────────────────────────

/** Courbe d'accélération appliquée à une progression 0..1. */
export function ease(kind: Ease | undefined, p: number): number {
  const x = Math.min(1, Math.max(0, p));
  switch (kind) {
    case "in": return x * x * x;
    case "out": return 1 - Math.pow(1 - x, 3);
    case "inOut": return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case "hold": return x >= 1 ? 1 : 0;
    default: return x;
  }
}

/** Valeur d'une propriété animée au temps RELATIF `t` (s depuis le début de
 *  l'élément). L'accélération d'une image-clé s'applique au segment qui la
 *  QUITTE (comme After Effects / CapCut) ; « hold » garde la valeur jusqu'à la
 *  clé suivante. Avant la première clé et après la dernière, la valeur tient. */
export function interpolateKeyframes(kfs: readonly Keyframe[] | undefined, t: number, fallback: number): number {
  if (!kfs || kfs.length === 0) return fallback;
  if (t <= kfs[0].t) return kfs[0].v;
  const last = kfs[kfs.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i], b = kfs[i + 1];
    if (t >= a.t && t < b.t) {
      const span = b.t - a.t;
      if (span <= 0) return b.v;
      return a.v + (b.v - a.v) * ease(a.ease, (t - a.t) / span);
    }
  }
  return last.v;
}

/** Valeur courante d'une propriété animable (images-clés sinon valeur de base). */
export function propAt(it: Item, prop: AnimProp, local: number): number {
  const base = baseValue(it, prop);
  return interpolateKeyframes(it.keyframes?.[prop], local, base);
}

function baseValue(it: Item, prop: AnimProp): number {
  if (prop === "volume") return it.type === "media" || it.type === "audio" ? it.volume : 1;
  if (it.type === "audio") return prop === "opacity" || prop === "scale" ? 1 : prop === "rotation" ? 0 : 0.5;
  return it.transform[prop];
}

/** Transformation résolue à `local` (s relatif) : images-clés appliquées. */
export function resolveTransform(base: Transform, kf: Keyframes | undefined, local: number): Transform {
  if (!kf) return base;
  return {
    x: interpolateKeyframes(kf.x, local, base.x),
    y: interpolateKeyframes(kf.y, local, base.y),
    scale: interpolateKeyframes(kf.scale, local, base.scale),
    rotation: interpolateKeyframes(kf.rotation, local, base.rotation),
    opacity: interpolateKeyframes(kf.opacity, local, base.opacity),
    flipH: base.flipH,
    flipV: base.flipV,
  };
}

// ── Calques ─────────────────────────────────────────────────────────────

export interface EffectState {
  kind: EffectKind;
  /** Secondes écoulées depuis le début de l'élément (horloge de l'effet). */
  phase: number;
  /** Progression dans l'élément, 0..1. */
  progress: number;
}

export interface MediaLayer {
  kind: "media";
  item: MediaItem;
  media: MediaRef | undefined;
  trackId: string;
  trackIndex: number;
  /** Temps relatif à l'élément (peut sortir de [0, durée] pendant une transition). */
  local: number;
  /** Temps source (s) de l'image à afficher. */
  sourceTime: number;
  /** Transformation résolue (images-clés). */
  transform: Transform;
  /** Opacité finale (transformation × images-clés). */
  opacity: number;
  effect: EffectState;
}

/** Deux éléments d'une même piste pendant une transition (à cheval sur la coupe). */
export interface TransitionLayer {
  kind: "transition";
  transition: TransitionKind;
  /** 0 au début de la fenêtre, 1 à la fin (linéaire — le rendu applique sa courbe). */
  progress: number;
  duration: number;
  from: MediaLayer;
  to: MediaLayer;
  trackId: string;
  trackIndex: number;
}

export interface TextAnimState {
  /** 0 → 1 pendant l'entrée (1 = entrée terminée). */
  inProgress: number;
  /** 1 → 0 pendant la sortie (1 = pas encore sorti). */
  outProgress: number;
}

export interface TextLayer {
  kind: "text";
  item: TextItem;
  trackId: string;
  trackIndex: number;
  text: string;
  style: TextStyle;
  /** Caractères visibles (machine à écrire) ; = longueur du texte sinon. */
  visibleChars: number;
  /** Transformation résolue : images-clés PUIS animation d'entrée/sortie. */
  transform: Transform;
  opacity: number;
  anim: TextAnimState;
  local: number;
}

export interface CaptionLayer {
  kind: "caption";
  item: CaptionItem;
  trackId: string;
  trackIndex: number;
  words: CaptionWord[];
  style: TextStyle;
  /** Index du mot en cours (karaoké), -1 avant le premier mot. */
  activeWord: number;
  transform: Transform;
  opacity: number;
  local: number;
}

export type Layer = MediaLayer | TransitionLayer | TextLayer | CaptionLayer;

export interface Frame {
  t: number;
  background: string;
  /** Du bas vers le haut : piste principale, superpositions, textes et sous-titres. */
  layers: Layer[];
}

const ADJACENT = 1e-3;

/** Transition effective entre deux éléments consécutifs d'une piste (null si
 *  aucune, ou s'ils ne se touchent pas). Durée bornée par les deux éléments :
 *  la moitié de la transition est prise sur chacun. */
export function transitionBetween(a: Item | undefined, b: Item | undefined): { kind: TransitionKind; duration: number } | null {
  if (!a || !b || a.type !== "media" || b.type !== "media") return null;
  const tr = a.transition;
  if (!tr || tr.kind === "none" || !(tr.duration > 0)) return null;
  if (Math.abs(b.start - itemEnd(a)) > ADJACENT) return null;
  const duration = Math.min(tr.duration, a.duration, b.duration);
  return duration > 0.001 ? { kind: tr.kind, duration } : null;
}

/** Temps source, prolongé au-delà des bords de l'élément quand une transition
 *  a besoin d'images avant son début ou après sa fin (les « poignées »). Borné
 *  par la durée réelle du média ; sans durée connue, l'image du bord tient. */
export function sourceTimeExtended(it: MediaItem, t: number, media: MediaRef | undefined): number {
  if (it.freeze) return it.inPoint;
  if (media?.kind === "image") return 0;
  const local = t - it.start;
  if (local >= 0 && local <= it.duration) return sourceTime(it, t);
  let st = it.reverse ? it.inPoint + (it.duration - local) * it.speed : it.inPoint + local * it.speed;
  const lo = 0;
  const hi = media?.duration && media.duration > 0 ? Math.max(0, media.duration - 0.001) : null;
  if (hi === null) st = Math.min(Math.max(st, it.inPoint), it.inPoint + it.duration * it.speed);
  else st = Math.min(Math.max(st, lo), hi);
  return st;
}

function mediaLayer(p: Project, track: Track, trackIndex: number, it: MediaItem, t: number): MediaLayer {
  const media = p.media[it.mediaId];
  const local = t - it.start;
  const clamped = Math.min(Math.max(0, local), it.duration);
  const transform = resolveTransform(it.transform, it.keyframes, clamped);
  return {
    kind: "media",
    item: it,
    media,
    trackId: track.id,
    trackIndex,
    local,
    sourceTime: sourceTimeExtended(it, t, media),
    transform,
    opacity: Math.min(1, Math.max(0, transform.opacity)),
    effect: { kind: it.effect, phase: Math.max(0, local), progress: it.duration > 0 ? clamped / it.duration : 0 },
  };
}

/** Calques d'une piste de médias (principale ou superposition) à l'instant t. */
function mediaTrackLayers(p: Project, track: Track, trackIndex: number, t: number): Layer[] {
  const items = track.items;
  for (let i = 0; i < items.length; i++) {
    const cur = items[i];
    if (cur.type !== "media" || t < cur.start || t >= itemEnd(cur)) continue;
    const prev = items[i - 1], next = items[i + 1];
    const trPrev = transitionBetween(prev, cur);
    if (trPrev && prev.type === "media" && t < cur.start + trPrev.duration / 2) {
      const from = cur.start - trPrev.duration / 2;
      return [transitionLayer(p, track, trackIndex, prev, cur, trPrev, (t - from) / trPrev.duration, t)];
    }
    const trNext = transitionBetween(cur, next);
    const end = itemEnd(cur);
    if (trNext && next && next.type === "media" && t >= end - trNext.duration / 2) {
      const from = end - trNext.duration / 2;
      return [transitionLayer(p, track, trackIndex, cur, next, trNext, (t - from) / trNext.duration, t)];
    }
    return [mediaLayer(p, track, trackIndex, cur, t)];
  }
  return [];
}

function transitionLayer(
  p: Project, track: Track, trackIndex: number, a: MediaItem, b: MediaItem,
  tr: { kind: TransitionKind; duration: number }, progress: number, t: number,
): TransitionLayer {
  return {
    kind: "transition",
    transition: tr.kind,
    progress: Math.min(1, Math.max(0, progress)),
    duration: tr.duration,
    from: mediaLayer(p, track, trackIndex, a, t),
    to: mediaLayer(p, track, trackIndex, b, t),
    trackId: track.id,
    trackIndex,
  };
}

// ── Animations de texte ─────────────────────────────────────────────────

/** Durée maximale d'une animation d'entrée ou de sortie (s). */
export const TEXT_ANIM_MAX = 0.45;

interface AnimDelta { opacity: number; scale: number; dx: number; dy: number; rotation: number }
const NO_ANIM: AnimDelta = { opacity: 1, scale: 1, dx: 0, dy: 0, rotation: 0 };

const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
function easeOutBack(x: number): number {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}
function easeOutBounce(x: number): number {
  const n1 = 7.5625, d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) { x -= 1.5 / d1; return n1 * x * x + 0.75; }
  if (x < 2.5 / d1) { x -= 2.25 / d1; return n1 * x * x + 0.9375; }
  x -= 2.625 / d1;
  return n1 * x * x + 0.984375;
}

/** Effet d'une animation à la progression q (0 = invisible, 1 = posé).
 *  `dir` = +1 pour l'entrée, -1 pour la sortie (les glissements continuent
 *  dans le même sens au lieu de revenir en arrière). */
function animDelta(kind: TextAnim, q: number, dir: 1 | -1): AnimDelta {
  if (q >= 1) return NO_ANIM;
  const x = Math.max(0, q);
  switch (kind) {
    case "fade": return { ...NO_ANIM, opacity: x };
    case "pop": return { ...NO_ANIM, opacity: Math.min(1, x * 3), scale: 0.5 + 0.5 * easeOutBack(x) };
    case "slideUp": return { ...NO_ANIM, opacity: x, dy: dir * (1 - easeOutCubic(x)) * 0.08 };
    case "slideDown": return { ...NO_ANIM, opacity: x, dy: -dir * (1 - easeOutCubic(x)) * 0.08 };
    case "bounce": return { ...NO_ANIM, opacity: Math.min(1, x * 4), dy: -dir * (1 - easeOutBounce(x)) * 0.12 };
    case "zoom": return { ...NO_ANIM, opacity: x, scale: 0.3 + 0.7 * easeOutCubic(x) };
    case "wiggle": return { ...NO_ANIM, opacity: Math.min(1, x * 3), rotation: Math.sin(x * Math.PI * 6) * 12 * (1 - x) };
    default: return NO_ANIM; // none, typewriter (géré par visibleChars)
  }
}

/** Durée de la machine à écrire : ~45 ms par caractère, bornée par la moitié de l'élément. */
function typewriterSpan(chars: number, dur: number): number {
  return Math.min(dur * 0.5, Math.max(0.3, chars * 0.045));
}

function textLayer(track: Track, trackIndex: number, it: TextItem, t: number): TextLayer {
  const local = t - it.start;
  const dur = it.duration;
  const A = Math.min(TEXT_ANIM_MAX, dur / 3);
  const chars = Array.from(it.text).length;
  const inSpan = it.animIn === "typewriter" ? typewriterSpan(chars, dur) : A;
  const outSpan = it.animOut === "typewriter" ? typewriterSpan(chars, dur) : A;
  const inProgress = inSpan > 0 ? Math.min(1, Math.max(0, local / inSpan)) : 1;
  const outProgress = outSpan > 0 ? Math.min(1, Math.max(0, (dur - local) / outSpan)) : 1;
  const a = animDelta(it.animIn, inProgress, 1);
  const b = animDelta(it.animOut, outProgress, -1);
  let visibleChars = chars;
  if (it.animIn === "typewriter") visibleChars = Math.min(visibleChars, Math.round(chars * inProgress));
  if (it.animOut === "typewriter") visibleChars = Math.min(visibleChars, Math.round(chars * outProgress));
  const base = resolveTransform(it.transform, it.keyframes, Math.min(Math.max(0, local), dur));
  const transform: Transform = {
    ...base,
    x: base.x + a.dx + b.dx,
    y: base.y + a.dy + b.dy,
    scale: base.scale * a.scale * b.scale,
    rotation: base.rotation + a.rotation + b.rotation,
    opacity: base.opacity * a.opacity * b.opacity,
  };
  return {
    kind: "text", item: it, trackId: track.id, trackIndex, text: it.text, style: it.style,
    visibleChars, transform, opacity: Math.min(1, Math.max(0, transform.opacity)),
    anim: { inProgress, outProgress }, local,
  };
}

/** Index du mot en cours : le dernier mot commencé (il reste surligné
 *  pendant le petit silence qui suit, comme dans Edits). */
export function activeWordIndex(words: readonly CaptionWord[], t: number): number {
  let idx = -1;
  for (let i = 0; i < words.length; i++) {
    if (words[i].s <= t + 1e-6) idx = i;
    else break;
  }
  return idx;
}

function captionLayer(track: Track, trackIndex: number, it: CaptionItem, t: number): CaptionLayer {
  const local = t - it.start;
  const transform = resolveTransform(it.transform, it.keyframes, Math.min(Math.max(0, local), it.duration));
  return {
    kind: "caption", item: it, trackId: track.id, trackIndex, words: it.words, style: it.style,
    activeWord: activeWordIndex(it.words, t), transform,
    opacity: Math.min(1, Math.max(0, transform.opacity)), local,
  };
}

/** Liste ordonnée des calques à dessiner à l'instant `t`. */
export function frameAt(p: Project, t: number): Frame {
  const layers: Layer[] = [];
  const order: number[] = [];
  // Piste principale d'abord, puis les superpositions, puis textes et
  // sous-titres — chaque groupe dans l'ordre du tableau des pistes.
  p.tracks.forEach((tr, i) => { if (tr.kind === "main") order.push(i); });
  p.tracks.forEach((tr, i) => { if (tr.kind === "overlay") order.push(i); });
  p.tracks.forEach((tr, i) => { if (tr.kind === "text" || tr.kind === "caption") order.push(i); });
  for (const ti of order) {
    const track = p.tracks[ti];
    if (track.hidden) continue;
    if (track.kind === "main" || track.kind === "overlay") {
      layers.push(...mediaTrackLayers(p, track, ti, t));
      continue;
    }
    for (const it of track.items) {
      if (t < it.start || t >= itemEnd(it)) continue;
      if (it.type === "text") layers.push(textLayer(track, ti, it, t));
      else if (it.type === "caption") layers.push(captionLayer(track, ti, it, t));
    }
  }
  return { t, background: p.background, layers };
}

/** Tous les calques média d'une frame (les deux côtés d'une transition inclus) —
 *  pour savoir quelles sources préparer avant de dessiner. */
export function mediaLayersOf(frame: Frame): MediaLayer[] {
  const out: MediaLayer[] = [];
  for (const l of frame.layers) {
    if (l.kind === "media") out.push(l);
    else if (l.kind === "transition") out.push(l.from, l.to);
  }
  return out;
}

// ── Audio ───────────────────────────────────────────────────────────────

export type VoiceFx = NonNullable<MediaItem["voiceFx"]>;

/** Point de l'enveloppe de gain : temps de la timeline (s), gain linéaire. */
export interface GainPoint { t: number; v: number }

export interface AudioSegment {
  itemId: string;
  mediaId: string;
  /** Son d'une vidéo (piste image) ou élément audio. */
  source: "media" | "audio";
  role?: AudioItem["role"];
  /** Bornes sur la timeline (s). */
  start: number;
  end: number;
  /** Plage source utilisée [bas, haut] (s). En marche arrière, la lecture va du haut vers le bas. */
  sourceStart: number;
  sourceEnd: number;
  speed: number;
  reverse: boolean;
  /** Enveloppe (interpolation linéaire entre points, valeur tenue hors bornes). */
  gain: GainPoint[];
  voiceFx: VoiceFx;
}

/** Durée des rampes du ducking (s) : évite un « clic » quand la musique démarre. */
export const DUCK_RAMP = 0.08;

/** Gain d'un segment au temps t de la timeline. */
export function gainAt(seg: Pick<AudioSegment, "gain">, t: number): number {
  const g = seg.gain;
  if (g.length === 0) return 0;
  if (t <= g[0].t) return g[0].v;
  if (t >= g[g.length - 1].t) return g[g.length - 1].v;
  for (let i = 0; i < g.length - 1; i++) {
    const a = g[i], b = g[i + 1];
    if (t >= a.t && t <= b.t) return b.t > a.t ? a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t) : b.v;
  }
  return g[g.length - 1].v;
}

function duckFactor(intervals: [number, number][], t: number): number {
  let f = 1;
  for (const [a, b] of intervals) {
    if (t <= a - DUCK_RAMP || t >= b + DUCK_RAMP) continue;
    if (t >= a && t <= b) return 0;
    const d = t < a ? (a - t) / DUCK_RAMP : (t - b) / DUCK_RAMP;
    f = Math.min(f, Math.min(1, Math.max(0, d)));
  }
  return f;
}

function envelope(
  it: MediaItem | AudioItem, duck: [number, number][] | null,
): GainPoint[] {
  const start = it.start, end = itemEnd(it);
  const kfs = it.keyframes?.volume;
  const vol = (t: number) => Math.max(0, interpolateKeyframes(kfs, t - start, it.volume));
  const fade = (t: number) => {
    let f = 1;
    if (it.fadeIn > 0 && t - start < it.fadeIn) f = Math.min(f, (t - start) / it.fadeIn);
    if (it.fadeOut > 0 && end - t < it.fadeOut) f = Math.min(f, (end - t) / it.fadeOut);
    return Math.max(0, Math.min(1, f));
  };
  const g = (t: number) => vol(t) * fade(t) * (duck ? duckFactor(duck, t) : 1);
  const times = new Set<number>([start, end]);
  const fi = Math.min(it.fadeIn, it.duration), fo = Math.min(it.fadeOut, it.duration);
  if (fi > 0) times.add(start + fi);
  if (fo > 0) times.add(end - fo);
  if (kfs && kfs.length) {
    for (let i = 0; i < kfs.length; i++) {
      const k = kfs[i];
      times.add(start + k.t);
      const nx = kfs[i + 1];
      if (!nx) continue;
      // Courbes non linéaires : on échantillonne (l'automation WebAudio est linéaire par morceaux).
      if (k.ease === "hold") times.add(start + nx.t - 1e-4);
      else if (k.ease && k.ease !== "linear") for (let x = k.t + 0.05; x < nx.t; x += 0.05) times.add(start + x);
    }
  }
  // Fondus combinés à des images-clés : quelques points de plus dans les rampes.
  if (kfs && kfs.length) {
    for (let x = 0.05; x < fi; x += 0.05) times.add(start + x);
    for (let x = 0.05; x < fo; x += 0.05) times.add(end - x);
  }
  if (duck) for (const [a, b] of duck) for (const x of [a - DUCK_RAMP, a, b, b + DUCK_RAMP]) times.add(x);
  return [...times]
    .filter((t) => t >= start - 1e-9 && t <= end + 1e-9)
    .sort((a, b) => a - b)
    .filter((t, i, arr) => i === 0 || t - arr[i - 1] > 1e-6)
    .map((t) => ({ t, v: g(t) }));
}

/** Segments audio à mixer (export) ou à jouer (aperçu). */
export function audioPlan(p: Project): AudioSegment[] {
  const out: AudioSegment[] = [];
  // Intervalles où une musique joue (pour le ducking des vidéos).
  const music: [number, number][] = [];
  for (const tr of p.tracks) {
    if (tr.kind !== "audio" || tr.muted) continue;
    for (const it of tr.items) {
      if (it.type === "audio" && it.role === "music" && !it.muted && (it.volume > 0 || it.keyframes?.volume?.length)) {
        music.push([it.start, itemEnd(it)]);
      }
    }
  }
  const duck = p.duckUnderMusic && music.length ? music : null;
  for (const tr of p.tracks) {
    if (tr.muted) continue;
    for (const it of tr.items) {
      if (it.duration <= 0) continue;
      if (it.type === "media") {
        const m = p.media[it.mediaId];
        if (!m || m.kind !== "video" || m.hasAudio === false || it.muted || it.freeze) continue;
        out.push({
          itemId: it.id, mediaId: it.mediaId, source: "media", start: it.start, end: itemEnd(it),
          sourceStart: it.inPoint, sourceEnd: it.inPoint + it.duration * it.speed,
          speed: it.speed, reverse: it.reverse, gain: envelope(it, duck), voiceFx: it.voiceFx ?? "none",
        });
      } else if (it.type === "audio") {
        if (it.muted || !p.media[it.mediaId]) continue;
        out.push({
          itemId: it.id, mediaId: it.mediaId, source: "audio", role: it.role, start: it.start, end: itemEnd(it),
          sourceStart: it.inPoint, sourceEnd: it.inPoint + it.duration * it.speed,
          speed: it.speed, reverse: false, gain: envelope(it, null), voiceFx: it.voiceFx ?? "none",
        });
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Temps source d'un segment audio au temps t de la timeline. */
export function segmentSourceTime(seg: AudioSegment, t: number): number {
  const local = Math.min(Math.max(0, t - seg.start), seg.end - seg.start);
  return seg.reverse ? seg.sourceEnd - local * seg.speed : seg.sourceStart + local * seg.speed;
}

export { projectDuration };
