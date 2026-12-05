// Retouch (fx) — décodage pour l'analyse (spec §6.3) : mediabunny 1.61,
// Input(BlobSource) → piste vidéo principale → CanvasSink au grand côté de 720 px
// (« fill », 2 canvas en anneau), rotation et miroir des métadonnées appliqués (images
// dans l'orientation d'affichage, comme <video> et ForwardReader.image()).
// Sondes : espace colorimétrique, HDR, premier horodatage de la piste VIDÉO (tsOrigin), cadence
// réelle (paquets), durée. Photo : createImageBitmap au grand côté de 1280 px.
// Règles pures (couverture, cadence) incluses ici pour que le Worker et le fil principal
// les appliquent à l'identique. Aucun accès au DOM à l'import.

import { ALL_FORMATS, BlobSource, CanvasSink, Input, type InputVideoTrack } from "mediabunny";
import {
  ANALYSIS_LONG_HZ, ANALYSIS_LONG_RANGE_S, ANALYSIS_LONG_SIDE, ANALYSIS_MAX_HZ, ANALYSIS_PAD_S, ANALYSIS_RANGE_MAX_S, ANALYSIS_WHOLE_MAX_S, STILL_LONG_SIDE,
  type AnalysisFrame, type FxaHeader,
} from "../types";

/** Plage analysée d'un média (spec §6.1) : entier jusqu'à 120 s, sinon l'enveloppe des plages
 *  utilisées ± 3 s (180 s au plus) ; "too-long" sinon. */
export function coverageRange(duration: number, ranges?: [number, number][] | null): [number, number] | "too-long" {
  const dur = Math.max(0, Number.isFinite(duration) ? duration : 0);
  if (dur <= ANALYSIS_WHOLE_MAX_S + 1e-6) return [0, dur];
  const ok = (ranges ?? []).filter((r) => Number.isFinite(r[0]) && Number.isFinite(r[1]));
  if (!ok.length) return "too-long";
  let a = Infinity, b = -Infinity;
  for (const [x, y] of ok) { a = Math.min(a, x, y); b = Math.max(b, x, y); }
  a = Math.max(0, a - ANALYSIS_PAD_S); b = Math.min(dur, b + ANALYSIS_PAD_S);
  if (b - a > ANALYSIS_RANGE_MAX_S + 1e-6) return "too-long";
  return [a, b];
}

/** Cadence d'analyse : min(30, fps) ; min(15, fps) au-delà de 60 s analysées. */
export function analysisRate(fps: number, span: number): number {
  const f = Math.max(1, Math.round(Number.isFinite(fps) && fps > 0 ? fps : 30));
  return Math.min(span > ANALYSIS_LONG_RANGE_S ? ANALYSIS_LONG_HZ : ANALYSIS_MAX_HZ, f);
}

/** Taille de l'image d'analyse (grand côté ≤ long, jamais agrandie). */
export function analysisSize(w: number, h: number, long = ANALYSIS_LONG_SIDE): { aw: number; ah: number } {
  const k = Math.min(1, long / Math.max(1, w, h));
  return { aw: Math.max(2, Math.round(w * k)), ah: Math.max(2, Math.round(h * k)) };
}

export interface VideoProbe {
  /** Taille d'affichage (rotation appliquée), px. */
  w: number;
  h: number;
  dur: number;
  fps: number;
  hdr: boolean;
  tsOrigin: number;
  rotation: 0 | 90 | 180 | 270;
  colorSpace?: FxaHeader["media"]["colorSpace"];
}

export interface OpenedVideo {
  probe: VideoProbe;
  /** Taille des images livrées par frames(). */
  aw: number;
  ah: number;
  /** Images décodées de [t0, t1), dans l'ordre de présentation. Chaque canvas ne vaut que jusqu'au suivant. */
  frames(t0: number, t1: number): AsyncGenerator<AnalysisFrame, void, unknown>;
  dispose(): void;
}

/** Ce que openVideo lit d'un fichier ouvert (sous-ensemble des API de mediabunny). */
export interface ProbeInput { computeDuration(): Promise<number> }
export interface ProbeTrack {
  getDisplayWidth(): Promise<number>;
  getDisplayHeight(): Promise<number>;
  getRotation(): Promise<number>;
  getFirstTimestamp(): Promise<number>;
  computePacketStats(): Promise<{ averagePacketRate: number }>;
  hasHighDynamicRange(): Promise<boolean>;
  getColorSpace(): Promise<{ primaries?: string | null; transfer?: string | null; matrix?: string | null; fullRange?: boolean | null }>;
}

/** Sondes d'une piste vidéo. tsOrigin = premier horodatage de la piste VIDÉO (celui des images
 *  de frameTs), jamais input.getFirstTimestamp() : c'est le plus petit de TOUTES les pistes, donc
 *  le décalage d'amorçage de l'AAC (−2112/44100 s sur les fichiers du banc) dès qu'il y a du son. */
export async function probeVideo(input: ProbeInput, track: ProbeTrack): Promise<VideoProbe> {
  const [w, h, rotation, dur, first, stats] = await Promise.all([
    track.getDisplayWidth(), track.getDisplayHeight(), track.getRotation(), input.computeDuration(), track.getFirstTimestamp(), track.computePacketStats(),
  ]);
  let hdr = false;
  let colorSpace: VideoProbe["colorSpace"];
  try { hdr = await track.hasHighDynamicRange(); } catch { hdr = false; }
  try {
    const cs = await track.getColorSpace();
    colorSpace = {};
    if (cs.primaries) colorSpace.primaries = cs.primaries;
    if (cs.transfer) colorSpace.transfer = cs.transfer;
    if (cs.matrix) colorSpace.matrix = cs.matrix;
    if (cs.fullRange != null) colorSpace.fullRange = cs.fullRange;
  } catch { colorSpace = undefined; }
  return { w, h, dur, fps: stats.averagePacketRate || 30, hdr, tsOrigin: Number.isFinite(first) ? first : 0, rotation: rotation as VideoProbe["rotation"], colorSpace };
}

/** Ouvre une vidéo pour l'analyse ; null si le fichier n'a pas de piste vidéo. Lève si le navigateur ne la décode pas. */
export async function openVideo(blob: Blob): Promise<OpenedVideo | null> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track: InputVideoTrack | null = await input.getPrimaryVideoTrack();
    if (!track) { input.dispose(); return null; }
    if (!(await track.canDecode())) throw new Error("This browser cannot decode this video for retouch.");
    const probe = await probeVideo(input, track);
    const { aw, ah } = analysisSize(probe.w, probe.h);
    const sink = new CanvasSink(track, { width: aw, height: ah, fit: "fill", poolSize: 2 });
    return {
      probe,
      aw, ah,
      async *frames(t0: number, t1: number) {
        for await (const wc of sink.canvases(t0, t1)) yield { image: wc.canvas as unknown as TexImageSource, timestamp: wc.timestamp };
      },
      dispose() { try { input.dispose(); } catch { /* déjà fermé */ } },
    };
  } catch (e) {
    try { input.dispose(); } catch { /* déjà fermé */ }
    throw e;
  }
}

/** Photo au grand côté de STILL_LONG_SIDE (le bitmap de l'appelant n'est jamais fermé). */
export async function stillBitmap(src: Blob | ImageBitmap): Promise<{ bmp: ImageBitmap; w: number; h: number; own: boolean }> {
  const base = src instanceof Blob ? await createImageBitmap(src) : src;
  const w = base.width, h = base.height;
  const k = Math.min(1, STILL_LONG_SIDE / Math.max(1, w, h));
  if (k >= 1) return { bmp: base, w, h, own: src instanceof Blob };
  const bmp = await createImageBitmap(base, { resizeWidth: Math.max(1, Math.round(w * k)), resizeHeight: Math.max(1, Math.round(h * k)), resizeQuality: "high" });
  if (src instanceof Blob) base.close();
  return { bmp, w, h, own: true };
}
