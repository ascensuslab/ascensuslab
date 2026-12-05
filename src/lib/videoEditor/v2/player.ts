// Éditeur vidéo v2 — lecture temps réel de l'aperçu.
//
// Un <video> par élément vidéo visible (réserve réutilisée), l'élément suivant
// préchargé ~1,5 s avant la coupe (déjà positionné sur son point d'entrée :
// la coupe ne « saute » pas), une horloge maîtresse, et chaque image dessinée
// par render.ts — la même fonction que l'export.
//
// Leçon du v1 (Adam, 2026-09-14, « 5 fps ») : recaler les vidéos à chaque
// image fait sauter la lecture. Ici, pendant la lecture, c'est la vidéo de la
// piste principale qui donne l'heure quand elle joue normalement ; l'horloge
// (performance.now) ne sert que pour les photos, les marches arrière, les
// arrêts sur image et les trous. Les autres sources ne sont recalées que si
// elles dérivent vraiment (> 0,3 s).
//
// Son (étape 2) : chaque <video>/<audio> est branché sur WebAudio
// (MediaElementAudioSourceNode → gain → effet de voix → sortie), avec les MÊMES
// effets que l'export (voice-fx.ts) et un volume qui peut dépasser 100 %. Le
// contexte audio naît au premier « play » (geste de l'utilisateur, règle
// d'autoplay) et se réveille au premier toucher s'il est suspendu. Un fichier
// servi sans en-têtes CORS ne peut pas passer par WebAudio (le navigateur n'y
// laisserait que du silence) : il garde le volume de l'élément (100 % max) et
// la voix d'origine.
//
// Approximations assumées de l'aperçu (l'export, lui, est exact) :
//   - marche arrière et arrêt sur image : par « seek » à chaque image ;
//   - hauteur (chipmunk, deep) par lignes à retard en temps réel ;
//   - son coupé pendant une marche arrière.
//
// Retouch (fx) : le crochet facultatif `fx` (fx-bridge.ts) reçoit, pour chaque calque
// retouché, l'horodatage MÉDIA de l'image réellement affichée (frame-time.ts) : le mediaTime
// de requestVideoFrameCallback de l'image présentée depuis le dernier seek, à l'arrêt comme en
// lecture, sinon currentTime ramené à la règle de l'export — jamais layer.sourceTime, qui peut
// dériver de DRIFT_MAX. À l'arrêt, une vidéo cherche t + PAUSED_SEEK_LEAD : elle affiche alors
// l'image que l'export rend à t, même pile au début d'une image (Chrome tronque currentTime à
// la µs et montrait sinon l'image d'avant). refreshMedia() recharge un média depuis sa copie
// locale (source sans CORS : WebGL ne peut pas la lire).
import {
  type AudioSegment,
  type Frame,
  type MediaLayer,
  audioPlan,
  frameAt,
  gainAt,
  mediaLayersOf,
  segmentSourceTime,
  sourceTimeExtended,
} from "./evaluate";
import { type MediaItem, type MediaRef, type Project, itemEnd, projectDuration } from "./model";
import { type FrameSources, type LayerFxRequest, type LayerFxResult, loadFonts, renderFrame } from "./render";
import { type FxChain, type VoiceFx, voiceFxChain } from "./voice-fx";
import { displayedFrameTime, PAUSED_SEEK_LEAD } from "./frame-time";

export interface PlayerState {
  playing: boolean;
  /** Lecture en attente de données (réseau). */
  buffering: boolean;
  time: number;
  duration: number;
}

export interface PlayerOptions {
  canvas: HTMLCanvasElement;
  /** URL lisible d'un média (blob:, R2 signée, relais du CT…). */
  resolveUrl: (media: MediaRef) => string | null | Promise<string | null>;
  /** Masque de détourage d'un calque (segmentation.ts), calculé sur l'image
   *  affichée (`image`). Synchrone : null tant qu'il n'est pas prêt. */
  mask?: (layer: MediaLayer, image: CanvasImageSource | null) => CanvasImageSource | null | undefined;
  /** Retouch (fx-bridge.ts previewFx) : image retouchée d'un calque. `frameTime` = horodatage
   *  média de l'image affichée ; `image` = la source brute (masques vivants). Synchrone. */
  fx?: (layer: MediaLayer, req: LayerFxRequest, frameTime: number, image: CanvasImageSource | null) => LayerFxResult | null | undefined;
  onTime?: (t: number) => void;
  onState?: (s: PlayerState) => void;
  onEnd?: () => void;
  /** Avance du préchargement de l'élément suivant (s). */
  preloadAhead?: number;
  /** <video> actifs au plus (visibles + préchargés). Téléphone : 3 — les
   *  décodeurs matériels de l'iPhone sont peu nombreux, un de trop fait
   *  tomber la lecture. Défaut : 6. */
  maxVideos?: number;
  /** Première image vidéo prête (une seule fois) : l'éditeur lance alors le
   *  travail de fond (vignettes, forme d'onde, copie locale). */
  onFirstFrame?: () => void;
}

interface VideoSlot {
  el: HTMLVideoElement;
  mediaId: string | null;
  url: string | null;
  itemId: string | null;
  pendingSeek: number | null;
  used: boolean;
  /** Une image a déjà été décodée depuis le dernier changement de fichier : pendant
   *  un seek (readyState retombe à 1 dans Chrome), l'élément garde cette image. */
  hasFrame: boolean;
  /** mediaTime de la dernière image présentée (requestVideoFrameCallback) DEPUIS LE DERNIER
   *  SEEK ; null = inconnu (seek en cours, ou rVFC absent / pas encore appelé). */
  shown: number | null;
}
interface AudioSlot {
  el: HTMLAudioElement;
  itemId: string;
  mediaId: string;
  pendingSeek: number | null;
  used: boolean;
}
/** Branchement WebAudio d'un élément (une seule source possible par élément). */
interface Route {
  gain: GainNode;
  fx: VoiceFx;
  chain: FxChain | null;
}

const POOL_MAX_DEFAULT = 6;
const DRIFT_MAX = 0.3;
const HOLD_MAX_MS = 250;
const RATE_MIN = 0.0625;
const RATE_MAX = 16;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export class Player {
  private project: Project;
  private readonly opts: PlayerOptions;
  private readonly canvas: HTMLCanvasElement;
  private t = 0;
  private playing = false;
  private buffering = false;
  private raf = 0;
  private drawRaf = 0;
  private lastNow = 0;
  private lastDraw = 0;
  private destroyed = false;
  private firstFrameSent = false;
  private frame: Frame | null = null;
  private plan: { project: Project; segments: AudioSegment[]; byItem: Map<string, AudioSegment> } | null = null;
  private slots: VideoSlot[] = [];
  private audios = new Map<string, AudioSlot>();
  private urls = new Map<string, string>();
  private urlPending = new Set<string>();
  private images = new Map<string, HTMLImageElement>();
  private noCors = new Set<string>();
  private masterItemId: string | null = null;
  private readonly poolMax: number;
  /** Élément à ne pas dessiner (texte en cours de saisie, montré par l'interface). */
  private skipItemId: string | null = null;
  private ac: AudioContext | null = null;
  private routes = new Map<HTMLMediaElement, Route>();
  /** Éléments dont la lecture avec son a été refusée (pas de geste) : muets
   *  jusqu'au prochain play() (qui, lui, vient d'un geste). */
  private forcedMute = new WeakSet<HTMLMediaElement>();

  constructor(project: Project, opts: PlayerOptions) {
    this.project = project;
    this.opts = opts;
    this.canvas = opts.canvas;
    this.poolMax = Math.max(2, Math.round(opts.maxVideos ?? POOL_MAX_DEFAULT));
    // Les polices arrivent après le premier rendu : on redessine dès qu'elles sont là.
    // Lab (LE2) : seulement quand le projet écrit du texte (askFonts, aussi à chaque setProject).
    this.askFonts();
    // Onglet masqué : requestAnimationFrame s'arrête mais les <video> continuent ;
    // on met en pause plutôt que de laisser l'image et le son se décaler.
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onVisibility);
    // Une image d'émoji Apple arrivée après le dessin → on redessine (voir prepareEmojis).
    if (typeof window !== "undefined") window.addEventListener("apple-emoji-loaded", this.onEmoji);
    this.sync();
    this.requestDraw();
  }

  private onEmoji = () => this.requestDraw();

  private fontsAsked = false;
  private askFonts(): void {
    if (this.fontsAsked || !this.project.tracks.some((tr) => tr.items.some((it) => it.type === "text" || it.type === "caption"))) return;
    this.fontsAsked = true;
    void loadFonts().then(() => this.requestDraw());
  }

  private onVisibility = () => {
    if (document.visibilityState === "hidden" && this.playing) this.pause();
  };

  // ── API ───────────────────────────────────────────────────────────────

  get time(): number { return this.t; }
  get isPlaying(): boolean { return this.playing; }
  get duration(): number { return projectDuration(this.project); }
  /** Dernière frame évaluée (pour les boîtes de sélection de l'aperçu). */
  get currentFrame(): Frame | null { return this.frame; }

  /** À appeler à chaque changement du projet (édition, annuler…). */
  setProject(p: Project): void {
    if (p === this.project) return;
    this.project = p;
    this.plan = null;
    this.askFonts();
    const d = this.duration;
    if (this.t > d) this.t = d;
    this.forgetRemovedItems();
    this.sync();
    this.requestDraw();
  }

  /** Taille du canvas (pixels réels : CSS × devicePixelRatio). */
  /** Côte à côte (Adam, 2026-10-27) : un second canevas reçoit la MÊME image sans
   *  retouche (rendu classique), à chaque dessin. null = désactivé. */
  setCompareCanvas(c: HTMLCanvasElement | null): void {
    this.compareCanvas = c;
    this.requestDraw(true);
  }

  setSize(w: number, h: number): void {
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.requestDraw(true);
  }

  play(): void {
    if (this.playing || this.destroyed) return;
    const d = this.duration;
    if (d <= 0) return;
    if (this.t >= d - 0.02) this.t = 0;
    this.playing = true;
    this.buffering = false;
    this.lastNow = performance.now();
    // Nouveau geste : le son refusé avant (autoplay) a de nouveau sa chance.
    this.forcedMute = new WeakSet<HTMLMediaElement>();
    // Dans le geste : le contexte audio démarre (ou se réveille) sans blocage d'autoplay.
    const ac = this.audio();
    if (ac && ac.state !== "running") void ac.resume().catch(() => undefined);
    // Synchronisation immédiate, DANS le geste de l'utilisateur : Safari
    // n'autorise le son que pour un play() lancé depuis le clic.
    this.sync();
    this.emitState();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.loop);
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    this.buffering = false;
    cancelAnimationFrame(this.raf);
    for (const s of this.slots) if (!s.el.paused) s.el.pause();
    for (const a of this.audios.values()) if (!a.el.paused) a.el.pause();
    // Recalage précis sur l'image affichée.
    this.sync();
    this.requestDraw();
    this.emitState();
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  /** Positionne la tête de lecture (précis à l'arrêt, utilisable en glissé). */
  seek(t: number): void {
    this.t = clamp(Number.isFinite(t) ? t : 0, 0, this.duration);
    this.lastNow = performance.now();
    this.sync(true);
    this.requestDraw();
    this.opts.onTime?.(this.t);
  }

  /** Masque un élément de l'aperçu (saisie d'un texte : le texte tapé est
   *  affiché par-dessus, pas en double dans le cadre). null = tout dessiner. */
  setSkipItem(id: string | null): void {
    if (this.skipItemId === id) return;
    this.skipItemId = id;
    this.requestDraw(true);
  }

  /** Redessine la frame courante (après un changement visuel hors projet). */
  redraw(): void {
    this.requestDraw(true);
  }

  /** Toutes les sources de l'image courante sont chargées ET calées sur le
   *  temps demandé (vignettes de la liste des projets). */
  isReady(): boolean {
    const frame = frameAt(this.project, this.t);
    if (!this.allReady(frame)) return false;
    return mediaLayersOf(frame).every((l) => {
      if (l.media?.kind !== "video") return true;
      const slot = this.slots.find((s) => s.itemId === l.item.id);
      return Boolean(slot && slot.pendingSeek === null && slot.hasFrame);
    });
  }

  /** Dessine l'image courante tout de suite, sans attendre l'image suivante. */
  drawNow(): void {
    this.draw(true);
  }

  /** Recharge un média depuis une autre URL (Retouch : source sans CORS → copie locale blob:),
   *  chaque vidéo qui le lit reprend à la même position. */
  refreshMedia(mediaId: string, url: string): void {
    if (this.destroyed) return;
    this.urls.set(mediaId, url);
    this.noCors.delete(mediaId);
    for (const s of this.slots) {
      if (s.mediaId !== mediaId || s.url === url) continue;
      const at = s.el.currentTime;
      this.setSrc(s, mediaId, url);
      s.pendingSeek = at;
    }
    if (this.images.has(mediaId)) {
      this.images.delete(mediaId);
      const m = this.project.media[mediaId];
      if (m) this.ensureImage(m);
    }
    this.sync();
    this.requestDraw(true);
  }

  /** Le son de ce média passe-t-il (ou passera-t-il) par WebAudio : volume
   *  au-delà de 100 % et effets de voix audibles dans l'aperçu ? */
  canProcessAudio(mediaId: string): boolean {
    return audioContextCtor() !== null && !this.noCors.has(mediaId);
  }

  destroy(): void {
    this.destroyed = true;
    this.playing = false;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibility);
      window.removeEventListener("apple-emoji-loaded", this.onEmoji);
      for (const ev of UNLOCK_EVENTS) document.removeEventListener(ev, this.unlock, true);
    }
    for (const r of this.routes.values()) r.chain?.stop();
    this.routes.clear();
    void this.ac?.close().catch(() => undefined);
    this.ac = null;
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.drawRaf);
    for (const s of this.slots) this.disposeEl(s.el);
    for (const a of this.audios.values()) this.disposeEl(a.el);
    this.slots = [];
    this.audios.clear();
    this.images.clear();
  }

  // ── Boucle ────────────────────────────────────────────────────────────

  private loop = (now: number) => {
    if (!this.playing || this.destroyed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.25, Math.max(0, (now - this.lastNow) / 1000));
    this.lastNow = now;
    if (!this.buffering) this.t += dt;
    // La vidéo principale qui joue normalement donne l'heure.
    const master = this.masterItemId ? this.slots.find((s) => s.itemId === this.masterItemId) : undefined;
    const mItem = master ? this.findMedia(this.masterItemId!) : null;
    if (master && mItem && !master.el.paused && !master.el.seeking && master.el.readyState >= 2) {
      const tv = mItem.start + (master.el.currentTime - mItem.inPoint) / mItem.speed;
      if (Math.abs(tv - this.t) < DRIFT_MAX && tv <= itemEnd(mItem)) this.t = tv;
    }
    const d = this.duration;
    if (this.t >= d) {
      this.t = d;
      this.playing = false;
      cancelAnimationFrame(this.raf);
      for (const s of this.slots) if (!s.el.paused) s.el.pause();
      for (const a of this.audios.values()) if (!a.el.paused) a.el.pause();
      this.sync();
      this.draw(true);
      this.opts.onTime?.(this.t);
      this.emitState();
      this.opts.onEnd?.();
      return;
    }
    this.sync();
    // En attente de données : l'horloge s'arrête au lieu de laisser la vidéo derrière.
    const waiting = this.activeVideosWaiting();
    if (waiting !== this.buffering) {
      this.buffering = waiting;
      this.emitState();
    }
    this.draw(false);
    this.opts.onTime?.(this.t);
  };

  private requestDraw(force = false) {
    if (this.destroyed || this.playing) return;
    cancelAnimationFrame(this.drawRaf);
    this.drawRaf = requestAnimationFrame(() => this.draw(force));
  }

  /** Dessine si toutes les sources sont prêtes ; sinon garde l'image
   *  précédente (pas de flash noir aux coupes), au plus HOLD_MAX_MS. */
  private draw(force: boolean) {
    if (this.destroyed) return;
    const frame = this.frame ?? frameAt(this.project, this.t);
    const now = performance.now();
    if (!force && !this.allReady(frame) && now - this.lastDraw < HOLD_MAX_MS) {
      if (!this.playing) {
        cancelAnimationFrame(this.drawRaf);
        this.drawRaf = requestAnimationFrame(() => this.draw(false));
      }
      return;
    }
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    renderFrame(ctx, this.canvas.width, this.canvas.height, frame, this.sources, this.skipItemId ? { skipItemId: this.skipItemId } : undefined);
    const cmp = this.compareCanvas;
    if (cmp) {
      if (cmp.width !== this.canvas.width) cmp.width = this.canvas.width;
      if (cmp.height !== this.canvas.height) cmp.height = this.canvas.height;
      const c2 = cmp.getContext("2d");
      if (c2) renderFrame(c2, cmp.width, cmp.height, frame, this.plainSources, this.skipItemId ? { skipItemId: this.skipItemId } : undefined);
    }
    this.lastDraw = now;
  }

  private sourceImage(layer: MediaLayer): CanvasImageSource | null {
    const m = layer.media;
    if (!m) return null;
    if (m.kind === "image") {
      const img = this.images.get(m.id);
      return img && img.complete && img.naturalWidth > 0 ? img : null;
    }
    const slot = this.slots.find((s) => s.itemId === layer.item.id);
    return slot && (slot.el.readyState >= 2 || slot.hasFrame) ? slot.el : null;
  }

  /** Horodatage média de l'image que montre le calque (règle de l'export, frame-time.ts) :
   *  photo 0 ; vidéo, le mediaTime rVFC de l'image présentée depuis le dernier seek, sinon
   *  currentTime ramené à cette règle (pendant un seek, l'élément montre encore l'ancienne image
   *  sous le nouveau currentTime : le rendu n'est alors pas gardé, voir fx/engine.ts). */
  private frameTimeOf(layer: MediaLayer): number {
    if (!layer.media || layer.media.kind === "image") return 0;
    const slot = this.slots.find((s) => s.itemId === layer.item.id);
    if (!slot) return layer.sourceTime;
    const el = slot.el;
    return displayedFrameTime(el.currentTime, el.seeking ? null : slot.shown, this.playing);
  }

  private compareCanvas: HTMLCanvasElement | null = null;
  /** Mêmes sources sans l'étage Retouch : le rendu classique de l'original. */
  private plainSources: FrameSources = {
    image: (layer) => this.sourceImage(layer),
    mask: (layer) => this.opts.mask?.(layer, this.sourceImage(layer)) ?? null,
  };

  private sources: FrameSources = {
    image: (layer) => this.sourceImage(layer),
    mask: (layer) => this.opts.mask?.(layer, this.sourceImage(layer)) ?? null,
    fx: (layer, req) => this.opts.fx?.(layer, req, this.frameTimeOf(layer), this.sourceImage(layer)) ?? null,
  };

  private allReady(frame: Frame): boolean {
    for (const l of mediaLayersOf(frame)) {
      const m = l.media;
      if (!m) continue;
      if (m.kind === "image") {
        const img = this.images.get(m.id);
        if (!img || !img.complete || !(img.naturalWidth > 0)) return false;
        continue;
      }
      const slot = this.slots.find((s) => s.itemId === l.item.id);
      if (!slot || slot.el.readyState < 2 || slot.el.seeking) return false;
    }
    return true;
  }

  private activeVideosWaiting(): boolean {
    if (!this.frame) return false;
    for (const l of mediaLayersOf(this.frame)) {
      if (l.media?.kind !== "video" || l.item.freeze || l.item.reverse) continue;
      const slot = this.slots.find((s) => s.itemId === l.item.id);
      if (!slot || slot.el.readyState < 3) return true;
    }
    return false;
  }

  private emitState() {
    this.opts.onState?.({ playing: this.playing, buffering: this.buffering, time: this.t, duration: this.duration });
  }

  // ── Synchronisation des médias ────────────────────────────────────────

  private planFor(): NonNullable<Player["plan"]> {
    if (this.plan && this.plan.project === this.project) return this.plan;
    const segments = audioPlan(this.project);
    this.plan = { project: this.project, segments, byItem: new Map(segments.map((s) => [s.itemId, s])) };
    return this.plan;
  }

  private findMedia(id: string): MediaItem | null {
    for (const tr of this.project.tracks) for (const it of tr.items) if (it.id === id && it.type === "media") return it;
    return null;
  }

  /** Met chaque source dans l'état voulu pour l'instant courant. `exact` :
   *  recalage même pour une petite dérive (seek demandé par l'utilisateur). */
  private sync(exact = false) {
    if (this.destroyed) return;
    const t = this.t;
    const frame = frameAt(this.project, t);
    this.frame = frame;
    const plan = this.planFor();
    const ahead = this.opts.preloadAhead ?? 1.5;
    this.masterItemId = null;

    // 1. Ce qui doit être chargé maintenant : calques visibles, puis éléments
    //    qui commencent bientôt (préchargés, déjà calés sur leur entrée).
    const visible: MediaLayer[] = [];
    const upcoming: { item: MediaItem; media: MediaRef }[] = [];
    const wanted = new Set<string>();
    for (const l of mediaLayersOf(frame)) {
      const m = l.media;
      if (!m) continue;
      if (m.kind === "image") { this.ensureImage(m); continue; }
      if (m.kind !== "video") continue;
      visible.push(l);
      wanted.add(l.item.id);
    }
    for (const tr of this.project.tracks) {
      if ((tr.kind !== "main" && tr.kind !== "overlay") || tr.hidden) continue;
      for (const it of tr.items) {
        if (it.type !== "media" || it.start <= t || it.start - t > ahead || wanted.has(it.id)) continue;
        const m = this.project.media[it.mediaId];
        if (!m) continue;
        if (m.kind === "image") { this.ensureImage(m); continue; }
        if (m.kind !== "video") continue;
        // Plafond : on ne précharge que s'il reste une place après les visibles.
        if (visible.length + upcoming.length >= this.poolMax) continue;
        upcoming.push({ item: it, media: m });
        wanted.add(it.id);
      }
    }

    // 2. Les éléments qui ne servent plus sont libérés AVANT d'en attribuer :
    //    l'élément qui vient de finir peut resservir (même fichier, pas de rechargement).
    for (const s of this.slots) {
      s.used = false;
      if (s.itemId && !wanted.has(s.itemId)) {
        if (!s.el.paused) s.el.pause();
        s.itemId = null;
      }
    }

    // 3. Attribution et synchronisation.
    for (const l of visible) {
      const slot = this.acquire(l.item.id, l.media!);
      if (!slot) continue;
      slot.used = true;
      const normal = !l.item.freeze && !l.item.reverse;
      if (normal && l.trackIndex === 0 && l.local >= 0 && l.local <= l.item.duration) this.masterItemId = l.item.id;
      this.syncVideo(slot, l.item, l.sourceTime, plan.byItem.get(l.item.id), exact);
    }
    for (const u of upcoming) {
      const slot = this.acquire(u.item.id, u.media);
      if (!slot) continue;
      slot.used = true;
      if (!slot.el.paused) slot.el.pause();
      if (!slot.el.muted) slot.el.muted = true;
      this.seekVideo(slot, sourceTimeExtended(u.item, u.item.start, u.media), 0.05);
    }

    // 4. Éléments audio (actifs ou sur le point de commencer).
    for (const a of this.audios.values()) a.used = false;
    for (const seg of plan.segments) {
      if (seg.source !== "audio") continue;
      const active = t >= seg.start && t < seg.end;
      const soon = seg.start > t && seg.start - t <= ahead;
      if (!active && !soon) continue;
      const m = this.project.media[seg.mediaId];
      if (!m) continue;
      const a = this.acquireAudio(seg.itemId, m);
      if (!a) continue;
      a.used = true;
      this.syncAudio(a, seg, active, exact);
    }
    for (const a of this.audios.values()) if (!a.used && !a.el.paused) a.el.pause();

    // 5. Réserve plafonnée : les éléments libres en trop sont détruits.
    let excess = this.slots.length - this.poolMax;
    if (excess > 0) {
      this.slots = this.slots.filter((s) => {
        if (excess > 0 && !s.used && s.itemId === null) { this.forgetRoute(s.el); this.disposeEl(s.el); excess--; return false; }
        return true;
      });
    }
  }

  private syncVideo(slot: VideoSlot, it: MediaItem, target: number, seg: AudioSegment | undefined, exact: boolean) {
    const el = slot.el;
    const normal = !it.freeze && !it.reverse;
    if (this.playing && normal) {
      const rate = clamp(it.speed, RATE_MIN, RATE_MAX);
      if (el.playbackRate !== rate) el.playbackRate = rate;
      el.preservesPitch = true;
      const drift = el.currentTime - target;
      if (el.paused) {
        if (Math.abs(drift) > 0.05) this.seekVideo(slot, target, 0);
        this.safePlay(el);
      } else if (Math.abs(drift) > DRIFT_MAX && !el.seeking) {
        // Petite avance : le temps que le seek aboutisse, la lecture a continué.
        this.seekVideo(slot, target + 0.05 * rate, 0);
      }
    } else {
      if (!el.paused) el.pause();
      // Image de l'export à `target` (frame-time.ts) : même pile au début d'une image.
      this.seekVideo(slot, target + PAUSED_SEEK_LEAD, exact ? 0.001 : 1 / 60);
    }
    // Hors des bornes du segment (moitié de transition prise sur la poignée), pas de son : comme à l'export.
    const inSeg = seg && this.t >= seg.start && this.t < seg.end;
    const g = seg && inSeg && this.playing && normal ? gainAt(seg, this.t) : 0;
    this.applyGain(el, slot.mediaId, g, seg?.voiceFx ?? "none");
  }

  private syncAudio(a: AudioSlot, seg: AudioSegment, active: boolean, exact: boolean) {
    const el = a.el;
    if (!active) {
      if (!el.paused) el.pause();
      this.seekAudio(a, seg.sourceStart, 0.05);
      return;
    }
    const target = segmentSourceTime(seg, this.t);
    this.applyGain(el, a.mediaId, gainAt(seg, this.t), seg.voiceFx);
    if (this.playing) {
      const rate = clamp(seg.speed, RATE_MIN, RATE_MAX);
      if (el.playbackRate !== rate) el.playbackRate = rate;
      el.preservesPitch = true;
      const drift = el.currentTime - target;
      if (el.paused) {
        if (Math.abs(drift) > 0.05) this.seekAudio(a, target, 0);
        this.safePlay(el);
      } else if (Math.abs(drift) > DRIFT_MAX && !el.seeking) this.seekAudio(a, target + 0.05 * rate, 0);
    } else {
      if (!el.paused) el.pause();
      this.seekAudio(a, target, exact ? 0.001 : 0.05);
    }
  }

  private safePlay(el: HTMLMediaElement) {
    const p = el.play();
    if (p) p.catch((e: unknown) => {
      // Lecture avec son refusée (pas de geste utilisateur) : on continue sans le son.
      if ((e as { name?: string })?.name === "NotAllowedError" && !el.muted) {
        this.forcedMute.add(el);
        el.muted = true;
        el.play().catch(() => {});
      }
    });
  }

  // ── Son : WebAudio ────────────────────────────────────────────────────

  /** Contexte audio (créé au premier appel, normalement dans le geste « play »). */
  private audio(): AudioContext | null {
    if (this.ac || this.destroyed) return this.ac;
    const Ctor = audioContextCtor();
    if (!Ctor) return null;
    try {
      this.ac = new Ctor({ latencyHint: "interactive" });
    } catch {
      return null;
    }
    // Suspendu (règle d'autoplay, onglet en veille) : réveillé au prochain toucher.
    if (typeof document !== "undefined") for (const ev of UNLOCK_EVENTS) document.addEventListener(ev, this.unlock, true);
    return this.ac;
  }

  private unlock = () => {
    if (this.ac && this.ac.state === "suspended") void this.ac.resume().catch(() => undefined);
  };

  /** Branche l'élément sur WebAudio quand c'est possible : contexte prêt,
   *  fichier local ou servi avec CORS, déjà lu sans erreur (readyState ≥ 2 :
   *  la vérification CORS est passée). Une fois branché, c'est pour la vie de
   *  l'élément. */
  private routeFor(el: HTMLMediaElement, mediaId: string | null): Route | null {
    const known = this.routes.get(el);
    if (known) return known;
    const ac = this.ac;
    if (!ac || !mediaId || this.noCors.has(mediaId) || el.readyState < 2) return null;
    const src = el.currentSrc || el.src;
    if (!(src.startsWith("blob:") || src.startsWith("data:") || el.crossOrigin === "anonymous")) return null;
    try {
      const node = ac.createMediaElementSource(el);
      const gain = ac.createGain();
      gain.gain.value = 0;
      node.connect(gain);
      gain.connect(ac.destination);
      const r: Route = { gain, fx: "none", chain: null };
      this.routes.set(el, r);
      return r;
    } catch {
      return null;
    }
  }

  private setFx(r: Route, fx: VoiceFx) {
    const ac = this.ac;
    if (!ac || r.fx === fx) return;
    r.gain.disconnect();
    // L'ancienne chaîne est débranchée de la sortie (un écho garderait sinon sa
    // boucle de retour vivante, inaudible mais calculée sans fin).
    if (r.chain) {
      r.chain.stop();
      if (r.chain.output !== r.gain) { try { r.chain.output.disconnect(); } catch { /* déjà débranchée */ } }
    }
    r.chain = null;
    r.fx = fx;
    if (fx === "none") { r.gain.connect(ac.destination); return; }
    const chain = voiceFxChain(ac, r.gain, fx, { realtimePitch: true });
    chain.output.connect(ac.destination);
    r.chain = chain;
  }

  /** Volume (gain linéaire, jusqu'à 200 %) et effet de voix d'un élément. */
  private applyGain(el: HTMLMediaElement, mediaId: string | null, g: number, fx: VoiceFx) {
    const r = this.playing ? this.routeFor(el, mediaId) : this.routes.get(el) ?? null;
    if (r && this.ac) {
      if (el.muted && !this.forcedMute.has(el)) el.muted = false;
      if (el.volume !== 1) el.volume = 1;
      this.setFx(r, fx);
      const target = Math.max(0, g);
      const param = r.gain.gain;
      if (Math.abs(param.value - target) > 0.002) param.setTargetAtTime(target, this.ac.currentTime, 0.012);
      return;
    }
    // Repli : volume de l'élément (plafonné à 100 %), voix d'origine.
    const vol = clamp(g, 0, 1);
    const muted = !(vol > 0.001) || this.forcedMute.has(el);
    if (el.muted !== muted) el.muted = muted;
    if (!muted && Math.abs(el.volume - vol) > 0.005) el.volume = vol;
  }

  private seekVideo(slot: VideoSlot, t: number, tolerance: number) {
    const el = slot.el;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : Infinity;
    const target = clamp(t, 0, dur === Infinity ? t : Math.max(0, dur - 0.01));
    if (el.seeking) { slot.pendingSeek = target; return; }
    if (el.readyState < 1) { slot.pendingSeek = target; return; }
    if (Math.abs(el.currentTime - target) <= tolerance) return;
    el.currentTime = target;
    slot.shown = null;
  }

  private seekAudio(a: AudioSlot, t: number, tolerance: number) {
    const el = a.el;
    const target = Math.max(0, t);
    if (el.seeking || el.readyState < 1) { a.pendingSeek = target; return; }
    if (Math.abs(el.currentTime - target) <= tolerance) return;
    el.currentTime = target;
  }

  // ── Réserve d'éléments ────────────────────────────────────────────────

  private urlFor(m: MediaRef): string | null {
    const u = this.urls.get(m.id);
    if (u) return u;
    if (!this.urlPending.has(m.id)) {
      this.urlPending.add(m.id);
      Promise.resolve()
        .then(() => this.opts.resolveUrl(m))
        .then((url) => {
          this.urlPending.delete(m.id);
          if (!url || this.destroyed) return;
          this.urls.set(m.id, url);
          this.sync();
          this.requestDraw();
        })
        .catch(() => { this.urlPending.delete(m.id); });
    }
    return null;
  }

  private acquire(itemId: string, m: MediaRef): VideoSlot | null {
    let slot = this.slots.find((s) => s.itemId === itemId);
    const url = this.urlFor(m);
    if (!url) return slot ?? null;
    if (!slot) {
      // Même fichier déjà chargé dans un élément libre : réutilisé tel quel.
      slot = this.slots.find((s) => !s.used && s.itemId === null && s.mediaId === m.id)
        ?? this.slots.find((s) => !s.used && s.itemId === null)
        ?? this.newSlot();
      slot.itemId = itemId;
    }
    if (slot.mediaId !== m.id || slot.url !== url) this.setSrc(slot, m.id, url);
    return slot;
  }

  private newSlot(): VideoSlot {
    const slot: VideoSlot = { el: null as unknown as HTMLVideoElement, mediaId: null, url: null, itemId: null, pendingSeek: null, used: false, hasFrame: false, shown: null };
    slot.el = this.makeVideo(slot);
    this.slots.push(slot);
    return slot;
  }

  /** Élément <video> d'une place de la réserve (remplaçable : un élément
   *  branché sur WebAudio ne peut plus lire un fichier sans CORS). */
  private makeVideo(slot: VideoSlot): HTMLVideoElement {
    const el = document.createElement("video");
    el.muted = true;
    el.playsInline = true;
    el.preload = "auto";
    el.disablePictureInPicture = true;
    el.setAttribute("playsinline", "");
    el.setAttribute("webkit-playsinline", "");
    const flush = () => {
      if (slot.el !== el) return;
      if (slot.pendingSeek !== null && !el.seeking && el.readyState >= 1) {
        const t = slot.pendingSeek;
        slot.pendingSeek = null;
        if (Math.abs(el.currentTime - t) > 0.001) { el.currentTime = t; slot.shown = null; return; }
      }
      this.requestDraw();
    };
    el.addEventListener("seeked", () => { if (slot.el === el) { slot.hasFrame = true; flush(); } });
    el.addEventListener("loadedmetadata", flush);
    el.addEventListener("loadeddata", () => {
      if (slot.el !== el) return;
      slot.hasFrame = true;
      this.requestDraw();
      if (!this.firstFrameSent) { this.firstFrameSent = true; this.opts.onFirstFrame?.(); }
    });
    el.addEventListener("error", () => {
      // Pas d'en-têtes CORS : on recharge sans (l'aperçu marche ; chroma key,
      // détourage et son WebAudio s'en passent).
      if (slot.el !== el || !el.crossOrigin || !slot.mediaId || !slot.url) return;
      this.noCors.add(slot.mediaId);
      if (this.routes.has(el)) { this.replaceVideo(slot); return; }
      el.removeAttribute("crossorigin");
      el.src = slot.url;
    });
    // Image réellement présentée (Retouch) : rappel qui se réarme tant que l'élément sert
    // cette place. Peut ne jamais se déclencher (élément hors du document) : currentTime prend
    // alors le relais (frameTimeOf). À l'arrêt, l'image présentée après un seek peut arriver
    // après le dessin de « seeked » : on redessine avec son horodatage exact.
    if ("requestVideoFrameCallback" in el) {
      const tick = (_now: number, meta: { mediaTime: number }) => {
        if (slot.el !== el || this.destroyed) return;
        if (!el.seeking && slot.shown !== meta.mediaTime) {
          slot.shown = meta.mediaTime;
          if (!this.playing) this.requestDraw();
        }
        el.requestVideoFrameCallback(tick);
      };
      el.requestVideoFrameCallback(tick);
    }
    return el;
  }

  private replaceVideo(slot: VideoSlot) {
    const old = slot.el;
    this.routes.get(old)?.chain?.stop();
    this.routes.delete(old);
    this.disposeEl(old);
    slot.el = this.makeVideo(slot);
    slot.hasFrame = false;
    slot.pendingSeek = null;
    slot.shown = null;
    if (slot.url) {
      if (slot.mediaId && !this.noCors.has(slot.mediaId) && !slot.url.startsWith("blob:") && !slot.url.startsWith("data:")) slot.el.crossOrigin = "anonymous";
      slot.el.src = slot.url;
    }
  }

  private setSrc(slot: VideoSlot, mediaId: string, url: string) {
    // Élément branché sur WebAudio + fichier sans CORS : il lui faut un élément neuf.
    if (this.routes.has(slot.el) && this.noCors.has(mediaId)) {
      slot.mediaId = mediaId;
      slot.url = url;
      this.replaceVideo(slot);
      return;
    }
    slot.mediaId = mediaId;
    slot.url = url;
    slot.pendingSeek = null;
    slot.hasFrame = false;
    slot.shown = null;
    if (this.noCors.has(mediaId) || url.startsWith("blob:") || url.startsWith("data:")) slot.el.removeAttribute("crossorigin");
    else slot.el.crossOrigin = "anonymous";
    slot.el.src = url;
  }

  private acquireAudio(itemId: string, m: MediaRef): AudioSlot | null {
    const existing = this.audios.get(itemId);
    const url = this.urlFor(m);
    if (!url) return existing ?? null;
    if (existing && existing.mediaId === m.id) return existing;
    if (existing) { this.forgetRoute(existing.el); this.disposeEl(existing.el); }
    const el = new Audio();
    el.preload = "auto";
    // CORS demandé (sauf fichier local) : sans lui, WebAudio ne recevrait que du silence.
    if (!url.startsWith("blob:") && !url.startsWith("data:") && !this.noCors.has(m.id)) el.crossOrigin = "anonymous";
    const a: AudioSlot = { el, itemId, mediaId: m.id, pendingSeek: null, used: false };
    el.addEventListener("error", () => {
      if (!el.crossOrigin || this.audios.get(itemId) !== a) return;
      this.noCors.add(m.id);
      if (this.routes.has(el)) {
        // Déjà branché : élément jeté, le prochain passage en crée un sans CORS.
        this.forgetRoute(el);
        this.disposeEl(el);
        this.audios.delete(itemId);
        return;
      }
      el.removeAttribute("crossorigin");
      el.src = url;
    });
    el.addEventListener("seeked", () => {
      if (a.pendingSeek !== null) { const t = a.pendingSeek; a.pendingSeek = null; el.currentTime = t; }
    });
    el.addEventListener("loadedmetadata", () => {
      if (a.pendingSeek !== null) { const t = a.pendingSeek; a.pendingSeek = null; el.currentTime = t; }
    });
    el.src = url;
    this.audios.set(itemId, a);
    return a;
  }

  private ensureImage(m: MediaRef) {
    if (this.images.has(m.id)) return;
    const url = this.urlFor(m);
    if (!url) return;
    const img = new Image();
    img.decoding = "async";
    if (!url.startsWith("blob:") && !url.startsWith("data:") && !this.noCors.has(m.id)) img.crossOrigin = "anonymous";
    img.onload = () => this.requestDraw(true);
    img.onerror = () => {
      if (img.crossOrigin) { this.noCors.add(m.id); this.images.delete(m.id); this.ensureImage(m); }
    };
    img.src = url;
    this.images.set(m.id, img);
  }

  /** Libère les éléments des éléments supprimés du projet. */
  private forgetRemovedItems() {
    const ids = new Set<string>();
    for (const tr of this.project.tracks) for (const it of tr.items) ids.add(it.id);
    for (const s of this.slots) if (s.itemId && !ids.has(s.itemId)) { if (!s.el.paused) s.el.pause(); s.itemId = null; }
    for (const [id, a] of this.audios) if (!ids.has(id)) { this.forgetRoute(a.el); this.disposeEl(a.el); this.audios.delete(id); }
    for (const id of this.images.keys()) if (!this.project.media[id]) this.images.delete(id);
  }

  private forgetRoute(el: HTMLMediaElement) {
    const r = this.routes.get(el);
    if (!r) return;
    r.chain?.stop();
    if (r.chain && r.chain.output !== r.gain) { try { r.chain.output.disconnect(); } catch { /* déjà débranchée */ } }
    try { r.gain.disconnect(); } catch { /* déjà débranché */ }
    this.routes.delete(el);
  }

  private disposeEl(el: HTMLMediaElement) {
    try {
      el.pause();
      el.removeAttribute("src");
      el.load();
    } catch { /* déjà libéré */ }
  }
}

const UNLOCK_EVENTS = ["pointerdown", "keydown", "touchend"] as const;

function audioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ?? null;
}
