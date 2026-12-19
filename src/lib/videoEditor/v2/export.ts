// Éditeur vidéo v2 — export rapide par DÉCODAGE.
//
// Le v1 « seekait » un <video> à chaque image : lent (un seek = un décodage
// depuis l'image clé) et peu fiable. Ici, comme l'outil de texte du Content
// Tracker (video-overlay.js : mp4box → VideoDecoder → canvas → VideoEncoder),
// chaque élément vidéo est lu SÉQUENTIELLEMENT par mediabunny (démultiplexage
// + VideoDecoder matériel), chaque image du projet est composée par render.ts
// (le même dessin que l'aperçu) sur un OffscreenCanvas, puis encodée par
// WebCodecs (HEVC de préférence, sinon H.264).
//
// Son : chaque média n'est décodé qu'une fois, les segments (audioPlan) sont
// mixés dans un OfflineAudioContext (vitesse sans changer la hauteur, marche
// arrière, effets de voix, enveloppe de gain), puis encodés en AAC (WebCodecs,
// ou l'encodeur WebAssembly de mediabunny quand le navigateur n'en a pas).
//
// Multiplexage : lib/video-editor/mov-muxer.ts, la grammaire exacte d'un export
// CapCut iPhone (empreinte anti-détection voulue — voir ses commentaires) ; le
// nom de fichier suit aussi CapCut (capcutFileName).
//
// Mémoire : chaque VideoSample est fermé dès qu'il n'est plus affiché ; les
// marches arrière passent par une petite fenêtre d'ImageBitmap (0,5 s) pour ne
// jamais retenir les images du décodeur matériel (sa réserve est limitée).
//
// Retouch (fx, facultatif) : `opts.fx` (fx-bridge.ts exportFx) prépare les analyses,
// plans et LUT avant les images (part de la barre de progression : `weight`), attend
// les masques et échantillons de chaque calque retouché (beforeLayer, avec l'horodatage
// de l'image décodée : Reader.time()), puis rend le calque dans renderFrame. Une image
// dont le rendu lève une FxRetryableError (contexte WebGL perdu) est refaite (2 fois au
// plus) ; une FxFatalError arrête l'export avec son message. Débit, codec et
// multiplexage ne changent pas.
import {
  ALL_FORMATS,
  AudioBufferSink,
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedVideoPacketSource,
  Input,
  Mp4OutputFormat,
  NullTarget,
  Output,
  VideoSampleSink,
  canEncodeAudio,
  type InputVideoTrack,
  type VideoSample,
} from "mediabunny";
import { type AudioSample as MuxAudioSample, type VideoSample as MuxVideoSample, capcutFileName, muxCapCutMov } from "../mov-muxer";
import { type AudioSegment, type GainPoint, type MediaLayer, audioPlan, frameAt, gainAt, mediaLayersOf } from "./evaluate";
import { voiceFxChain, voicePitch } from "./voice-fx";
import { FRAME_EPS } from "./frame-time";
import { type Project, RATIO_SIZE, projectDuration } from "./model";
import { type Ctx2D, type FrameSources, type LayerFxRequest, type LayerFxResult, ensureEmojis, loadFonts, prepareEmojis, renderFrame } from "./render";

export interface ExportOptions {
  /** "auto" (défaut des fenêtres d'export) : voir autoQuality. */
  resolution: "1080p" | "4k" | "auto";
  fps: 30 | 60 | "auto";
  /** Progression 0..1 (audio ~10 %, images ~87 %, multiplexage le reste). */
  onProgress?: (p: number) => void;
  signal?: AbortSignal;
  /** HEVC par défaut (comme un export CapCut iPhone), H.264 en repli automatique. */
  codec?: "hevc" | "h264";
  /** Masque de détourage d'un calque (segmentation.ts), calculé sur l'image
   *  source décodée pour cette frame. */
  mask?: (layer: MediaLayer, image: CanvasImageSource | null) => CanvasImageSource | null | undefined | Promise<CanvasImageSource | null | undefined>;
  /** Retouch (fx-bridge.ts exportFx) ; absent = aucun clip retouché. */
  fx?: ExportFxHooks;
  /** Lab retouch (LE2, 2026-12-05): the output keeps the SOURCE's frame size (rounded to even) instead of the ratio's
   *  1080p / 4K frame; the bitrate follows its area (CapCut's 1080p30 rate per 1080×1920 pixels, ×1.5 above 30 fps). */
  size?: { w: number; h: number };
  /** Lab retouch (LE2): the source's own frame rate (e.g. 16, 24, 25) instead of 30 / 60. */
  exactFps?: number;
  /** Lab retouch (Edit V2): "mp4" writes a standard fast-start ISO MP4 instead of CapCut MOV. */
  container?: "capcut" | "mp4";
  /** Minimum target video bitrate in bps (e.g. source bitrate so exports never degrade). */
  minBitrate?: number;
  /** Optional output filename (used when container === "mp4"). */
  filename?: string;
}

/** Crochets Retouch de l'export (fx-bridge.ts). */
export interface ExportFxHooks {
  /** Part of the progress bar used by prepare (0..0.6). */ weight: number;
  prepare(project: Project, blob: (mediaId: string) => Promise<Blob>, onProgress: (p: number) => void, signal?: AbortSignal): Promise<void>;
  beforeLayer(layer: MediaLayer, image: CanvasImageSource | null, frameTime: number | null): Promise<void>;
  render(layer: MediaLayer, req: LayerFxRequest, frameTime: number | null): LayerFxResult | null; // throws FxRetryableError / FxFatalError
  recover(e: unknown): Promise<boolean>;
  end(): void;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  codec: "hvc1" | "avc1";
  audio: boolean;
  width: number;
  height: number;
  fps: number;
  duration: number;
}

/** Débit d'un export CapCut 1080p30 (référence IMG_7922.MOV). */
export const CAPCUT_BITRATE_1080 = 6_912_000;
export const AUDIO_RATE = 44100;
export const AUDIO_BITRATE = 128_000;
/** Fenêtre de décodage d'une marche arrière (s). */
const REVERSE_WINDOW = 0.5;
/** Image montrée à t : dernière image d'horodatage ≤ t + TS_EPS (même règle que le lecteur, frame-time.ts). */
const TS_EPS = FRAME_EPS;

export function exportSupported(): { video: boolean; audio: boolean } {
  return {
    video: typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined",
    audio: typeof OfflineAudioContext !== "undefined",
  };
}

function abortError(): Error {
  const e = new Error("Export cancelled.");
  e.name = "AbortError";
  return e;
}

/** Débit : celui de CapCut en 1080p30, ×1,5 à 60 i/s, ×4 en 4K. */
export function exportBitrate(resolution: "1080p" | "4k", fps: number): number {
  return Math.round(CAPCUT_BITRATE_1080 * (resolution === "4k" ? 4 : 1) * (fps > 30 ? 1.5 : 1));
}

// ── Encodeur vidéo ──────────────────────────────────────────────────────

/** Repris du v1 (encode.ts), avec les niveaux de codec adaptés à la taille et
 *  à la cadence (un niveau trop bas est refusé par l'encodeur matériel). */
async function pickVideoConfig(width: number, height: number, bitrate: number, fps: number, want: "hevc" | "h264") {
  const big = width * height > 2_300_000;
  const fast = fps > 30;
  const hevcLevels = big ? (fast ? ["L153", "L156"] : ["L150", "L153"]) : fast ? ["L123", "L150"] : ["L120", "L123", "L150"];
  const avcCodecs = big ? (fast ? ["avc1.640034", "avc1.640033"] : ["avc1.640033", "avc1.640034"]) : fast ? ["avc1.64002A", "avc1.640032"] : ["avc1.640028", "avc1.4d0028", "avc1.64002A"];
  const tries: { codec: string; kind: "hvc1" | "avc1"; extra: Record<string, unknown> }[] = [];
  if (want === "hevc") for (const l of hevcLevels) tries.push({ codec: `hvc1.1.6.${l}.b0`, kind: "hvc1", extra: { hevc: { format: "hevc" } } });
  for (const c of avcCodecs) tries.push({ codec: c, kind: "avc1", extra: { avc: { format: "avc" } } });
  for (const t of tries) {
    for (const hw of ["prefer-hardware", "no-preference"] as const) {
      const config = { codec: t.codec, width, height, bitrate, framerate: fps, latencyMode: "quality", hardwareAcceleration: hw, ...t.extra } as VideoEncoderConfig;
      try {
        if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, kind: t.kind };
      } catch { /* suivante */ }
    }
  }
  throw new Error("No video encoder available in this browser for this size.");
}

function toU8(d: AllowSharedBufferSource): Uint8Array {
  if (d instanceof ArrayBuffer) return new Uint8Array(d.slice(0));
  const v = d as ArrayBufferView;
  return new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) as ArrayBuffer);
}

function waitDequeue(codec: VideoEncoder | AudioEncoder): Promise<void> {
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const done = () => {
      if (timer) clearTimeout(timer);
      codec.removeEventListener("dequeue", done);
      resolve();
    };
    codec.addEventListener("dequeue", done);
    timer = setTimeout(done, 50);
  });
}

// ── Sources ─────────────────────────────────────────────────────────────

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;

function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function ctx2d(c: AnyCanvas, opts?: CanvasRenderingContext2DSettings): Ctx2D {
  const ctx = (c as OffscreenCanvas).getContext("2d", opts) as Ctx2D | null;
  if (!ctx) throw new Error("Canvas 2D is not available.");
  return ctx;
}

interface VideoSrc { track: InputVideoTrack; sink: VideoSampleSink }

/** Fichiers du projet : un Blob, un Input mediabunny et un décodeur par média. */
class MediaPool {
  private blobs = new Map<string, Promise<Blob>>();
  private inputs = new Map<string, Promise<Input>>();
  private videos = new Map<string, Promise<VideoSrc>>();
  private images = new Map<string, Promise<ImageBitmap>>();
  private opened: Input[] = [];
  private bitmaps: ImageBitmap[] = [];

  constructor(private project: Project, private resolveBlob: (mediaId: string) => Promise<Blob>) {}

  blob(id: string): Promise<Blob> {
    let p = this.blobs.get(id);
    if (!p) {
      const name = this.project.media[id]?.name ?? id;
      p = this.resolveBlob(id).catch((e: unknown) => { throw new Error(`Could not load "${name}": ${(e as Error)?.message ?? e}`); });
      this.blobs.set(id, p);
    }
    return p;
  }

  input(id: string): Promise<Input> {
    let p = this.inputs.get(id);
    if (!p) {
      p = this.blob(id).then((b) => {
        const input = new Input({ source: new BlobSource(b), formats: ALL_FORMATS });
        this.opened.push(input);
        return input;
      });
      this.inputs.set(id, p);
    }
    return p;
  }

  video(id: string): Promise<VideoSrc> {
    let p = this.videos.get(id);
    if (!p) {
      const name = this.project.media[id]?.name ?? id;
      p = (async () => {
        const input = await this.input(id);
        const track = await input.getPrimaryVideoTrack();
        if (!track) throw new Error(`"${name}" has no video track.`);
        if (!(await track.canDecode())) throw new Error(`This browser cannot decode "${name}".`);
        return { track, sink: new VideoSampleSink(track) };
      })();
      this.videos.set(id, p);
    }
    return p;
  }

  image(id: string): Promise<ImageBitmap> {
    let p = this.images.get(id);
    if (!p) {
      p = this.blob(id).then(async (b) => {
        const bmp = await createImageBitmap(b);
        this.bitmaps.push(bmp);
        return bmp;
      });
      this.images.set(id, p);
    }
    return p;
  }

  dispose() {
    for (const b of this.bitmaps) b.close();
    for (const i of this.opened) { try { i.dispose(); } catch { /* déjà fermé */ } }
    this.bitmaps = [];
    this.opened = [];
  }
}

/** Image source « droite » : rotation et miroir des métadonnées appliqués. */
async function sampleToBitmap(s: VideoSample, maxSide: number): Promise<ImageBitmap> {
  const dw = s.displayWidth, dh = s.displayHeight;
  const k = Math.min(1, maxSide / Math.max(dw, dh));
  const resize: ImageBitmapOptions | undefined = k < 1 ? { resizeWidth: Math.max(1, Math.round(dw * k)), resizeHeight: Math.max(1, Math.round(dh * k)), resizeQuality: "high" } : undefined;
  if (s.rotation === 0 && !s.flip) {
    const vf = s.toVideoFrame();
    try {
      return await createImageBitmap(vf, resize);
    } finally {
      vf.close();
    }
  }
  const c = makeCanvas(dw, dh);
  s.drawWithFit(ctx2d(c), { fit: "fill" });
  return createImageBitmap(c, resize);
}

interface Reader {
  /** Prépare l'image au temps source `t` (asynchrone : décodage). */
  prepare(t: number): Promise<void>;
  /** Image prête, à utiliser tout de suite (pendant le rendu synchrone). */
  image(): CanvasImageSource | null;
  /** Horodatage média (s) de cette image (Retouch) ; null si aucune. */
  time(): number | null;
  close(): Promise<void>;
}

/** Lecture vers l'avant : un itérateur de décodage, deux images retenues au plus. */
class ForwardReader implements Reader {
  private iter: AsyncGenerator<VideoSample, void, unknown> | null = null;
  private cur: VideoSample | null = null;
  private next: VideoSample | null = null;
  private done = false;
  private lastT = -Infinity;
  private rot: { canvas: AnyCanvas; ctx: Ctx2D } | null = null;

  constructor(private src: VideoSrc) {}

  async prepare(t: number): Promise<void> {
    // Retour en arrière, ou saut de plus de 3 s : on repart de l'image clé la plus proche.
    if (!this.iter || t < this.lastT - TS_EPS || (this.cur && t - this.cur.timestamp > 3)) await this.restart(t);
    this.lastT = t;
    for (;;) {
      if (!this.next && !this.done) {
        const r = await this.iter!.next();
        if (r.done) this.done = true;
        else this.next = r.value;
      }
      if (this.next && this.next.timestamp <= t + TS_EPS) {
        this.cur?.close();
        this.cur = this.next;
        this.next = null;
        continue;
      }
      break;
    }
  }

  time(): number | null {
    return (this.cur ?? this.next)?.timestamp ?? null;
  }

  image(): CanvasImageSource | null {
    const s = this.cur ?? this.next;
    if (!s) return null;
    if (s.rotation === 0 && !s.flip) return s.toCanvasImageSource();
    // Vidéo tournée (iPhone en portrait) : redressée dans un canvas de la taille d'affichage.
    const w = s.displayWidth, h = s.displayHeight;
    if (!this.rot || this.rot.canvas.width !== w || this.rot.canvas.height !== h) {
      const canvas = makeCanvas(w, h);
      this.rot = { canvas, ctx: ctx2d(canvas) };
    }
    s.drawWithFit(this.rot.ctx, { fit: "fill" });
    return this.rot.canvas;
  }

  private async restart(t: number) {
    await this.close();
    this.iter = this.src.sink.samples(Math.max(0, t));
    this.done = false;
  }

  async close() {
    this.cur?.close();
    this.next?.close();
    this.cur = this.next = null;
    const it = this.iter;
    this.iter = null;
    if (it) await it.return(undefined).catch(() => undefined);
  }
}

/** Marche arrière : fenêtres de 0,5 s décodées vers l'avant, gardées en
 *  ImageBitmap (les images du décodeur sont rendues aussitôt), lues à l'envers. */
class ReverseReader implements Reader {
  private frames: { ts: number; bmp: ImageBitmap }[] = [];
  private lo = Infinity;
  private hi = -Infinity;
  private current: ImageBitmap | null = null;
  private ts: number | null = null;

  constructor(private src: VideoSrc, private maxSide: number) {}

  async prepare(t: number): Promise<void> {
    if (!(t >= this.lo - TS_EPS && t <= this.hi + TS_EPS)) await this.load(Math.max(0, t - REVERSE_WINDOW), t + 0.05);
    let best: { ts: number; bmp: ImageBitmap } | null = null;
    for (const f of this.frames) {
      if (f.ts <= t + TS_EPS) best = f;
      else break;
    }
    const pick = best ?? this.frames[0] ?? null;
    this.current = pick?.bmp ?? null;
    this.ts = pick?.ts ?? null;
  }

  image(): CanvasImageSource | null {
    return this.current;
  }

  time(): number | null {
    return this.ts;
  }

  private async load(a: number, b: number) {
    this.clear();
    for await (const s of this.src.sink.samples(a, b)) {
      try {
        this.frames.push({ ts: s.timestamp, bmp: await sampleToBitmap(s, this.maxSide) });
      } finally {
        s.close();
      }
    }
    this.frames.sort((x, y) => x.ts - y.ts);
    this.lo = a;
    this.hi = b;
  }

  private clear() {
    for (const f of this.frames) f.bmp.close();
    this.frames = [];
    this.current = null;
    this.ts = null;
  }

  async close() {
    this.clear();
  }
}

/** Arrêt sur image : une seule image, décodée une fois. */
class FreezeReader implements Reader {
  private bmp: ImageBitmap | null = null;
  private ts: number | null = null;
  private loaded = false;

  constructor(private src: VideoSrc, private at: number, private maxSide: number) {}

  async prepare(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    const s = (await this.src.sink.getSample(this.at)) ?? (await this.src.sink.getSample(0));
    if (!s) return;
    this.ts = s.timestamp;
    try {
      this.bmp = await sampleToBitmap(s, this.maxSide);
    } finally {
      s.close();
    }
  }

  image(): CanvasImageSource | null {
    return this.bmp;
  }

  time(): number | null {
    return this.bmp ? this.ts : null;
  }

  async close() {
    this.bmp?.close();
    this.bmp = null;
  }
}

// ── Audio ───────────────────────────────────────────────────────────────

interface DecodedAudio { rate: number; offset: number; ch: [Float32Array, Float32Array] }

/** Décode une seule fois la plage utile du son d'un média. mediabunny d'abord
 *  (lit les MOV/MP4 de l'iPhone sans tout charger), decodeAudioData en repli. */
async function decodeAudio(pool: MediaPool, mediaId: string, lo: number, hi: number): Promise<DecodedAudio | null> {
  try {
    const input = await pool.input(mediaId);
    const track = await input.getPrimaryAudioTrack();
    if (!track) return null;
    if (!(await track.canDecode())) throw new Error("undecodable");
    const sink = new AudioBufferSink(track);
    const parts: { ts: number; buf: AudioBuffer }[] = [];
    for await (const wb of sink.buffers(Math.max(0, lo), hi)) parts.push({ ts: wb.timestamp, buf: wb.buffer });
    if (!parts.length) return null;
    const rate = parts[0].buf.sampleRate;
    const offset = parts[0].ts;
    const last = parts[parts.length - 1];
    const total = Math.max(1, Math.round((last.ts - offset) * rate) + last.buf.length);
    const ch: [Float32Array, Float32Array] = [new Float32Array(total), new Float32Array(total)];
    for (const p of parts) {
      const at = Math.max(0, Math.round((p.ts - offset) * rate));
      for (let c = 0; c < 2; c++) {
        const src = p.buf.getChannelData(Math.min(c, p.buf.numberOfChannels - 1));
        ch[c].set(src.subarray(0, Math.min(src.length, total - at)), at);
      }
    }
    return { rate, offset, ch };
  } catch {
    try {
      const data = await (await pool.blob(mediaId)).arrayBuffer();
      const buf = await new OfflineAudioContext(2, 1, AUDIO_RATE).decodeAudioData(data);
      const ch: [Float32Array, Float32Array] = [
        new Float32Array(buf.getChannelData(0)),
        new Float32Array(buf.getChannelData(Math.min(1, buf.numberOfChannels - 1))),
      ];
      return { rate: buf.sampleRate, offset: 0, ch };
    } catch {
      return null;
    }
  }
}

/** Étirement / changement de hauteur par grains superposés (OLA, fenêtre de
 *  Hann, 75 % de recouvrement). `timeRatio` > 1 accélère sans changer la
 *  hauteur ; `pitchRatio` > 1 monte la voix sans changer la durée. Simple et
 *  rapide (quelques ms par seconde de son) ; assez propre pour la voix. */
export function granular(input: Float32Array, rate: number, timeRatio: number, pitchRatio: number): Float32Array {
  const outLen = Math.max(1, Math.floor(input.length / timeRatio));
  const N = Math.max(64, Math.round(rate * 0.06) & ~1);
  const hop = N >> 2;
  const out = new Float32Array(outLen + N);
  const norm = new Float32Array(outLen + N);
  const win = new Float32Array(N);
  for (let k = 0; k < N; k++) win[k] = 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N);
  const len = input.length;
  for (let o = -hop * 3; o < outLen; o += hop) {
    // Le grain est centré sur la même position relative dans l'entrée.
    const center = (o + N / 2) * timeRatio;
    const start = center - (N / 2) * pitchRatio;
    for (let k = 0; k < N; k++) {
      const oi = o + k;
      if (oi < 0 || oi >= outLen) continue;
      const x = start + k * pitchRatio;
      if (x < 0 || x >= len - 1) continue;
      const i0 = Math.floor(x);
      const f = x - i0;
      out[oi] += (input[i0] * (1 - f) + input[i0 + 1] * f) * win[k];
      norm[oi] += win[k];
    }
  }
  for (let i = 0; i < outLen; i++) out[i] = norm[i] > 1e-3 ? out[i] / norm[i] : 0;
  return out.subarray(0, outLen);
}

function segmentBuffer(ctx: BaseAudioContext, d: DecodedAudio, seg: AudioSegment): AudioBuffer | null {
  const len = d.ch[0].length;
  const i0 = Math.min(len, Math.max(0, Math.round((seg.sourceStart - d.offset) * d.rate)));
  const i1 = Math.min(len, Math.max(i0, Math.round((seg.sourceEnd - d.offset) * d.rate)));
  if (i1 - i0 < 2) return null;
  let chans: Float32Array[] = d.ch.map((c) => c.slice(i0, i1));
  if (seg.reverse) for (const c of chans) c.reverse();
  const pitch = voicePitch(seg.voiceFx);
  if (Math.abs(seg.speed - 1) > 1e-3 || pitch !== 1) chans = chans.map((c) => granular(c, d.rate, seg.speed, pitch));
  const n = chans[0].length;
  const buf = ctx.createBuffer(2, n, d.rate);
  buf.copyToChannel(chans[0] as Float32Array<ArrayBuffer>, 0);
  buf.copyToChannel(chans[1] as Float32Array<ArrayBuffer>, 1);
  return buf;
}

/** Enveloppe de gain avec micro-fondus de 4 ms aux bords (pas de « clic »). */
function applyEnvelope(param: AudioParam, seg: AudioSegment) {
  const ramp = Math.min(0.004, (seg.end - seg.start) / 4);
  const pts: GainPoint[] = [{ t: seg.start, v: 0 }, { t: seg.start + ramp, v: gainAt(seg, seg.start + ramp) }];
  for (const p of seg.gain) if (p.t > seg.start + ramp && p.t < seg.end - ramp) pts.push(p);
  pts.push({ t: seg.end - ramp, v: gainAt(seg, seg.end - ramp) }, { t: seg.end, v: 0 });
  param.setValueAtTime(0, Math.max(0, seg.start));
  let last = seg.start;
  for (const p of pts) {
    const t = Math.max(last + 1e-5, p.t);
    param.linearRampToValueAtTime(Math.max(0, p.v), t);
    last = t;
  }
}

async function mixAudio(project: Project, pool: MediaPool, duration: number, check: () => void): Promise<AudioBuffer | null> {
  const plan = audioPlan(project).filter((s) => s.end > s.start && s.start < duration);
  if (!plan.length) return null;
  // Plage utile par média : un seul décodage même si le média revient plusieurs fois.
  const ranges = new Map<string, [number, number]>();
  for (const s of plan) {
    const r = ranges.get(s.mediaId);
    ranges.set(s.mediaId, r ? [Math.min(r[0], s.sourceStart), Math.max(r[1], s.sourceEnd)] : [s.sourceStart, s.sourceEnd]);
  }
  const decoded = new Map<string, DecodedAudio | null>();
  for (const [id, [lo, hi]] of ranges) {
    check();
    decoded.set(id, await decodeAudio(pool, id, lo - 0.1, hi + 0.1));
  }
  const off = new OfflineAudioContext(2, Math.max(1, Math.ceil(duration * AUDIO_RATE)), AUDIO_RATE);
  let any = false;
  for (const seg of plan) {
    const d = decoded.get(seg.mediaId);
    if (!d) continue;
    const buf = segmentBuffer(off, d, seg);
    if (!buf) continue;
    const src = off.createBufferSource();
    src.buffer = buf;
    const g = off.createGain();
    applyEnvelope(g.gain, seg);
    src.connect(g);
    // Même graphe que l'aperçu (voice-fx.ts) ; la hauteur est déjà sur le tampon.
    voiceFxChain(off, g, seg.voiceFx, { span: seg }).output.connect(off.destination);
    src.start(seg.start);
    src.stop(Math.min(duration, seg.end + 0.01));
    any = true;
  }
  if (!any) return null;
  check();
  return off.startRendering();
}

/** AAC-LC 44,1 kHz stéréo : paquets bruts (1024 échantillons) + AudioSpecificConfig. */
async function encodeAac(mix: AudioBuffer, check: () => void): Promise<{ samples: MuxAudioSample[]; asc: Uint8Array } | null> {
  const viaWebCodecs = await encodeAacWebCodecs(mix, check).catch((e: unknown) => {
    if ((e as Error)?.name === "AbortError") throw e;
    return null;
  });
  if (viaWebCodecs) return viaWebCodecs;
  check();
  return encodeAacMediabunny(mix).catch(() => null);
}

async function encodeAacWebCodecs(mix: AudioBuffer, check: () => void): Promise<{ samples: MuxAudioSample[]; asc: Uint8Array } | null> {
  if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") return null;
  const config = { codec: "mp4a.40.2", sampleRate: AUDIO_RATE, numberOfChannels: 2, bitrate: AUDIO_BITRATE, aac: { format: "aac" } } as AudioEncoderConfig;
  try {
    if (!(await AudioEncoder.isConfigSupported(config)).supported) return null;
  } catch {
    return null;
  }
  const samples: MuxAudioSample[] = [];
  let asc: Uint8Array | null = null;
  let failed: unknown = null;
  const enc = new AudioEncoder({
    output: (chunk, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d && !asc) asc = toU8(d);
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, samples: 1024 });
    },
    error: (e) => { failed = e; },
  });
  try {
    enc.configure(config);
    const L = mix.getChannelData(0), R = mix.numberOfChannels > 1 ? mix.getChannelData(1) : L;
    const STEP = 1024 * 32;
    for (let pos = 0; pos < mix.length; pos += STEP) {
      check();
      const n = Math.min(STEP, mix.length - pos);
      const planar = new Float32Array(n * 2);
      planar.set(L.subarray(pos, pos + n), 0);
      planar.set(R.subarray(pos, pos + n), n);
      const ad = new AudioData({ format: "f32-planar", sampleRate: AUDIO_RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((pos / AUDIO_RATE) * 1e6), data: planar });
      enc.encode(ad);
      ad.close();
      if (enc.encodeQueueSize > 8) await waitDequeue(enc);
      if (failed) throw failed;
    }
    await enc.flush();
  } finally {
    if (enc.state !== "closed") enc.close();
  }
  if (failed) throw failed;
  return { samples, asc: asc ?? new Uint8Array([0x12, 0x10]) };
}

let aacWasm: Promise<void> | null = null;

/** Repli : l'encodeur AAC WebAssembly de mediabunny (chargé seulement ici),
 *  dont on récupère les paquets bruts — c'est notre multiplexeur qui écrit le fichier. */
async function encodeAacMediabunny(mix: AudioBuffer): Promise<{ samples: MuxAudioSample[]; asc: Uint8Array } | null> {
  aacWasm ??= (async () => {
    if (await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: AUDIO_RATE })) return;
    const { registerAacEncoder } = await import("@mediabunny/aac-encoder");
    registerAacEncoder();
  })();
  await aacWasm;
  const samples: MuxAudioSample[] = [];
  let asc: Uint8Array | null = null;
  const output = new Output({ format: new Mp4OutputFormat(), target: new NullTarget() });
  const source = new AudioBufferSource({
    codec: "aac",
    bitrate: AUDIO_BITRATE,
    onEncodedPacket: (packet, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d && !asc) asc = toU8(d);
      samples.push({ data: packet.data.slice(), samples: 1024 });
    },
  });
  output.addAudioTrack(source);
  await output.start();
  await source.add(mix);
  source.close();
  await output.finalize();
  return samples.length ? { samples, asc: asc ?? new Uint8Array([0x12, 0x10]) } : null;
}

// ── Qualité automatique ─────────────────────────────────────────────────
//
// Adam, 31/10/2026 : plus de choix manuel, la sortie garde la meilleure qualité
// des médias visibles SANS jamais agrandir (une source 1080p montée en 4K perd
// en netteté). 4K seulement si une source couvre le cadre 4K (côté court ≥ 90 %
// de celui du cadre 4K), sinon 1080p — une source plus petite est montée en
// 1080p. 60 i/s si une vidéo source tourne à ~50-60 i/s, sinon 30 (une source
// plus lente est montée à 30). Un média illisible ici est ignoré : l'export dira
// lui-même s'il ne peut pas le lire.

export async function autoQuality(project: Project, pool: Pick<MediaPool, "video" | "image">): Promise<{ resolution: "1080p" | "4k"; fps: 30 | 60 }> {
  const base = RATIO_SIZE[project.ratio];
  const need4k = Math.min(base.w, base.h) * 2 * 0.9;
  const ids = new Set<string>();
  for (const tr of project.tracks) for (const it of tr.items) if (it.type === "media") ids.add(it.mediaId);
  let short = 0, rate = 0;
  await Promise.all([...ids].map(async (id) => {
    const m = project.media[id];
    try {
      if (m?.kind === "video") {
        const { track } = await pool.video(id);
        short = Math.max(short, Math.min(track.displayWidth, track.displayHeight));
        const st = await track.computePacketStats(90);
        rate = Math.max(rate, st.averagePacketRate || 0);
      } else if (m?.kind === "image") {
        const b = await pool.image(id);
        short = Math.max(short, Math.min(b.width, b.height));
      }
    } catch { /* ignoré, voir plus haut */ }
  }));
  return { resolution: short >= need4k ? "4k" : "1080p", fps: rate >= 47 ? 60 : 30 };
}

// ── Export ──────────────────────────────────────────────────────────────

/** A text or caption item anywhere (fonts and emojis are needed only then). */
export function hasTextItems(project: Project): boolean {
  return project.tracks.some((tr) => tr.items.some((it) => it.type === "text" || it.type === "caption"));
}

export async function exportProject(
  project: Project,
  resolveBlob: (mediaId: string) => Promise<Blob>,
  opts: ExportOptions,
): Promise<ExportResult> {
  if (!exportSupported().video) throw new Error("This browser cannot export video (WebCodecs missing).");
  const signal = opts.signal;
  const check = () => { if (signal?.aborted) throw abortError(); };
  const progress = (p: number) => opts.onProgress?.(Math.min(1, Math.max(0, p)));
  check();

  const duration = projectDuration(project);
  if (!(duration > 0)) throw new Error("The timeline is empty.");
  // Lab (LE2): fonts and Apple emojis only for a project that writes text (the lightbox's retouch never does).
  if (hasTextItems(project)) {
    await Promise.all([loadFonts(), prepareEmojis(project)]);
    await ensureEmojis(project);
  }
  const pool = new MediaPool(project, resolveBlob);
  const size = opts.size && opts.size.w >= 2 && opts.size.h >= 2 ? opts.size : null;
  const exactFps = opts.exactFps !== undefined && Number.isFinite(opts.exactFps) && opts.exactFps > 0 ? Math.min(120, Math.max(1, opts.exactFps)) : null;
  const needAuto = (opts.resolution === "auto" && !size) || (opts.fps === "auto" && !exactFps);
  const auto = needAuto ? await autoQuality(project, pool) : null;
  const resolution = opts.resolution === "auto" ? auto?.resolution ?? "1080p" : opts.resolution;
  const base = RATIO_SIZE[project.ratio];
  const k = resolution === "4k" ? 2 : 1;
  const W = size ? Math.round(size.w / 2) * 2 : Math.round((base.w * k) / 2) * 2, H = size ? Math.round(size.h / 2) * 2 : Math.round((base.h * k) / 2) * 2;
  const fps = exactFps ?? ((opts.fps === "auto" ? auto!.fps : opts.fps) === 60 ? 60 : 30);
  const total = Math.max(1, Math.round(duration * fps));
  const baseBitrate = size ? Math.round(CAPCUT_BITRATE_1080 * ((W * H) / (1080 * 1920)) * (fps > 30 ? 1.5 : 1)) : exportBitrate(resolution, fps);
  const bitrate = opts.minBitrate && Number.isFinite(opts.minBitrate) ? Math.max(baseBitrate, Math.round(opts.minBitrate)) : baseBitrate;
  const gop = Math.max(1, Math.round(fps * 4)); // une image clé toutes les 4 s, comme la référence CapCut (120 à 30 i/s)
  const maxSide = Math.max(W, H);
  const readers = new Map<string, Reader>();
  let encoder: VideoEncoder | null = null;
  try {
    // 1. Son (rapide, hors ligne).
    progress(0.01);
    let audio: { samples: MuxAudioSample[]; asc: Uint8Array } | null = null;
    if (exportSupported().audio) {
      const mix = await mixAudio(project, pool, duration, check);
      check();
      if (mix) audio = await encodeAac(mix, check);
    }
    check();
    progress(0.1);
    // Retouch : analyses, plans et LUT prêts avant la première image.
    const f0 = opts.fx ? 0.1 + opts.fx.weight : 0.1;
    if (opts.fx) await opts.fx.prepare(project, (id) => pool.blob(id), (p) => progress(0.1 + opts.fx!.weight * p), signal);

    // 2. Images.
    const { config, kind } = await pickVideoConfig(W, H, bitrate, fps, opts.codec ?? "hevc");
    const canvas = makeCanvas(W, H);
    const ctx = ctx2d(canvas, { alpha: false });
    const chunks: { data: Uint8Array; key: boolean; ts: number; dur: number }[] = [];
    let description: Uint8Array | null = null;
    let videoMeta: EncodedVideoChunkMetadata | undefined;
    let failed: unknown = null;
    const enc = new VideoEncoder({
      output: (chunk, meta) => {
        if (meta?.decoderConfig && !videoMeta) videoMeta = meta;
        const d = meta?.decoderConfig?.description;
        if (d && !description) description = toU8(d);
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        chunks.push({ data, key: chunk.type === "key", ts: chunk.timestamp, dur: chunk.duration ?? Math.round(1e6 / fps) });
      },
      error: (e) => { failed = e; },
    });
    encoder = enc;
    enc.configure(config);
    const tsOf = (i: number) => Math.round((i * 1e6) / fps);

    const readerFor = async (l: MediaLayer): Promise<Reader> => {
      let r = readers.get(l.item.id);
      if (r) return r;
      const src = await pool.video(l.item.mediaId);
      r = l.item.freeze ? new FreezeReader(src, l.item.inPoint, maxSide) : l.item.reverse ? new ReverseReader(src, maxSide) : new ForwardReader(src);
      readers.set(l.item.id, r);
      return r;
    };

    for (let i = 0; i < total; i++) {
      check();
      if (failed) throw failed;
      const t = i / fps;
      const frame = frameAt(project, t);
      const pics = new Map<string, () => CanvasImageSource | null>();
      const masks = new Map<string, CanvasImageSource>();
      const times = new Map<string, number | null>();
      const used = new Set<string>();
      for (const l of mediaLayersOf(frame)) {
        const m = l.media;
        if (!m) continue;
        if (m.kind === "image") {
          const bmp = await pool.image(m.id);
          pics.set(l.item.id, () => bmp);
          times.set(l.item.id, 0);
        } else if (m.kind === "video") {
          const r = await readerFor(l);
          await r.prepare(l.sourceTime);
          times.set(l.item.id, r.time());
          used.add(l.item.id);
          pics.set(l.item.id, () => r.image());
        }
        if (l.item.cutout && opts.mask) {
          const mk = await opts.mask(l, pics.get(l.item.id)?.() ?? null);
          if (mk) masks.set(l.item.id, mk);
        }
        if (l.item.fx && opts.fx) await opts.fx.beforeLayer(l, pics.get(l.item.id)?.() ?? null, times.get(l.item.id) ?? null);
      }
      check();
      const sources: FrameSources = {
        image: (l) => pics.get(l.item.id)?.() ?? null,
        mask: (l) => masks.get(l.item.id) ?? null,
        fx: opts.fx ? (l, req) => opts.fx!.render(l, req, times.get(l.item.id) ?? null) : undefined,
      };
      // Contexte WebGL perdu pendant le rendu (FxRetryableError) : on rétablit et on refait l'image.
      for (let attempt = 0; ; attempt++) {
        try { renderFrame(ctx, W, H, frame, sources); break; }
        catch (e) {
          if (!opts.fx || attempt >= 2 || !(await opts.fx.recover(e))) throw e;
          for (const l of mediaLayersOf(frame)) if (l.item.fx) await opts.fx.beforeLayer(l, pics.get(l.item.id)?.() ?? null, times.get(l.item.id) ?? null);
        }
      }
      const vf = new VideoFrame(canvas, { timestamp: tsOf(i), duration: tsOf(i + 1) - tsOf(i) });
      try {
        enc.encode(vf, { keyFrame: i % gop === 0 });
      } finally {
        vf.close();
      }
      // Les éléments terminés libèrent leur décodeur tout de suite (le temps
      // ne revient jamais en arrière à l'export : un élément quitté est fini).
      for (const [id, r] of readers) {
        if (used.has(id)) continue;
        readers.delete(id);
        await r.close();
      }
      while (enc.encodeQueueSize > 4) await waitDequeue(enc);
      if (i % 3 === 0) progress(f0 + (0.97 - f0) * ((i + 1) / total));
    }
    await enc.flush();
    if (failed) throw failed;
    enc.close();
    encoder = null;
    if (!description) throw new Error("The encoder returned no codec configuration.");
    progress(0.97);

    if (opts.container === "mp4") {
      // Standard fast-start ISO MP4 (plays natively on Chrome, Safari, Firefox, Windows, iOS, Android).
      const target = new BufferTarget();
      const mp4Out = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
      const vSrc = new EncodedVideoPacketSource(kind === "hvc1" ? "hevc" : "avc");
      mp4Out.addVideoTrack(vSrc);
      const aSrc = audio ? new EncodedAudioPacketSource("aac") : null;
      if (aSrc) mp4Out.addAudioTrack(aSrc);
      await mp4Out.start();
      const firstVideoMeta: EncodedVideoChunkMetadata = videoMeta ?? {
        decoderConfig: { codec: config.codec, codedWidth: W, codedHeight: H, description },
      };
      for (let j = 0; j < chunks.length; j++) {
        const c = chunks[j];
        const packet = new EncodedPacket(c.data, c.key ? "key" : "delta", c.ts / 1e6, Math.max(1, c.dur) / 1e6, j);
        await vSrc.add(packet, j === 0 ? firstVideoMeta : undefined);
      }
      vSrc.close();
      if (audio && aSrc) {
        const firstAudioMeta: EncodedAudioChunkMetadata = {
          decoderConfig: { codec: "mp4a.40.2", sampleRate: AUDIO_RATE, numberOfChannels: 2, description: audio.asc },
        };
        let samplePos = 0;
        for (let j = 0; j < audio.samples.length; j++) {
          const s = audio.samples[j];
          const packet = new EncodedPacket(s.data, "key", samplePos / AUDIO_RATE, s.samples / AUDIO_RATE, j);
          await aSrc.add(packet, j === 0 ? firstAudioMeta : undefined);
          samplePos += s.samples;
        }
        aSrc.close();
      }
      await mp4Out.finalize();
      progress(1);
      return {
        blob: new Blob([target.buffer!], { type: "video/mp4" }),
        filename: opts.filename || "edited.mp4",
        codec: kind,
        audio: Boolean(audio),
        width: W,
        height: H,
        fps,
        duration: total / fps,
      };
    }

    // 3. Multiplexage « CapCut ». Ordre de décodage = ordre de réception ;
    //    durée = écart de présentation (33333/33334 µs à 30 i/s, comme la
    //    référence) ; décalage cts si l'encodeur a réordonné des images.
    const sortedPts = chunks.map((c) => c.ts).sort((a, b) => a - b);
    const video: MuxVideoSample[] = chunks.map((c, j) => {
      const dts = sortedPts[j];
      const nextDts = j + 1 < sortedPts.length ? sortedPts[j + 1] : dts + Math.round(1e6 / fps);
      return { data: c.data, key: c.key, durationUs: Math.max(1, nextDts - dts), ctsOffsetUs: Math.max(0, c.ts - dts) };
    });
    const bytes = muxCapCutMov({
      width: W, height: H, codec: kind, codecConfig: description, video,
      audio: audio ? { sampleRate: AUDIO_RATE, channels: 2, asc: audio.asc, samples: audio.samples, bitrate: AUDIO_BITRATE } : null,
      bitrate,
    });
    progress(1);
    return {
      blob: new Blob([bytes.buffer as ArrayBuffer], { type: "video/mp4" }),
      filename: capcutFileName(),
      codec: kind,
      audio: Boolean(audio),
      width: W,
      height: H,
      fps,
      duration: total / fps,
    };
  } finally {
    try { opts.fx?.end(); } catch { /* libération facultative */ }
    if (encoder && encoder.state !== "closed") { try { encoder.close(); } catch { /* déjà fermé */ } }
    for (const r of readers.values()) await r.close().catch(() => undefined);
    readers.clear();
    pool.dispose();
  }
}
