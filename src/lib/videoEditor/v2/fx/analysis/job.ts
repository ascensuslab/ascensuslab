// Retouch (fx) — orchestration d'une analyse (spec §6) : niveaux « face » et « body »,
// étapes de progression, abandon, pause, photos. Le MÊME code tourne dans le Worker et
// sur le fil principal (repli) : seules les dépendances (tâches MediaPipe, canvas, pause)
// changent.
//   vidéo  : images décodées (CanvasSink 720 px) ; une image est analysée quand
//            ts ≥ next − 0.5/fps, puis next avance de 1/R (images RÉELLES : VFR sûr) ;
//            tous les horodatages décodés vont dans frameTs ;
//   forme  : 1 échantillon sur SHAPE_EVERY, plus le premier d'un plan probable (saut
//            d'histogramme) ; silhouette, profils, lignes du fond ;
//   fin    : plans, lignes par plan, pipeline temporel, en-tête, encodage FXA1.
// Photos : un échantillon à t = 0, tâches IMAGE, bitmap de 1280 px, rate 0.

import {
  ANALYSIS_VERSION, FX_ENGINE_ID, FxFatalError, MAX_SIDECAR_FRAMES, MAX_SIDECAR_SAMPLES, SHAPE_EVERY, V_LONG,
  type AnalysisFrame, type AnalysisFrameInfo, type AnalysisStage, type AnalyzeOptions, type FxAnalysisData, type FxAnalysisLevel, type FxaHeader,
} from "../types";
import { encodeSidecar } from "../sidecar/format";
import { headerModels, MsClock, type MediaPipeConfig, type MpMask, type VisionTasks } from "../ml/mediapipe";
import { measureFace } from "./face";
import { measureKinematics, measureShape, type SegMasks, type ShapeInput } from "./measure";
import { LineCollector, toLineGrid } from "./lines";
import { THUMB_H, THUMB_W, chiSquare, detectCuts, lumaHist, shotSpans } from "./shots";
import { runTemporal, type RawSampleRec } from "./temporal";
import { analysisRate, analysisSize, coverageRange, openVideo, stillBitmap, type OpenedVideo, type VideoProbe } from "./decode";
import type { NormLm } from "./masks-cpu";

export const TOO_LONG_MESSAGE = "Body and face retouch work on up to 3 minutes of a video.";
/** Grand côté de l'image donnée au segmenteur multiclasse (px). */
const SEG_INPUT = 384;

type Canvas2D = OffscreenCanvas | HTMLCanvasElement;
type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export interface JobDeps {
  /** Tâches MediaPipe neuves pour ce travail (fermées à la fin). */
  tasks(level: FxAnalysisLevel, still: boolean): Promise<VisionTasks>;
  /** Canvas 2D (OffscreenCanvas dans le Worker). */
  canvas(w: number, h: number): Canvas2D;
  /** Première image analysée avec succès (efface le marqueur GPU). */
  onFirstFrame?(): void;
  /** Entre deux images : pause, rendre la main (fil principal), servir les masques vivants (Worker). */
  between?(): Promise<void> | void;
  mediapipe?: MediaPipeConfig;
  now?(): number;
  /** Journal (banc, débogage) : durées cumulées par étape à la fin du travail. */
  log?(event: string, data?: Record<string, unknown>): void;
}

const perfNow = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

function abortError(): Error {
  const e = new Error("The operation was aborted.");
  e.name = "AbortError";
  return e;
}

function ctxOf(c: Canvas2D, readBack = true): Ctx2D {
  const ctx = (c as OffscreenCanvas).getContext("2d", readBack ? { willReadFrequently: true } : undefined) as Ctx2D | null;
  if (!ctx) throw new Error("This browser can't analyse images for retouch.");
  return ctx;
}

function closeMasks(ms?: MpMask[]): void {
  for (const m of ms ?? []) { try { m.close(); } catch { /* déjà fermé */ } }
}

interface SourceInfo {
  probe: VideoProbe;
  still: boolean;
  aw: number;
  ah: number;
}

/** Analyse d'un flux d'images (vidéo décodée, images d'un outil tiers, ou une photo). */
async function runFrames(frames: AsyncIterable<AnalysisFrame>, src: SourceInfo, range: [number, number], opts: AnalyzeOptions, deps: JobDeps, tasks: VisionTasks): Promise<Uint8Array> {
  const t0Wall = (deps.now ?? (() => Date.now()))();
  const { probe, still, aw, ah } = src;
  const level = opts.level, body = level === "body";
  const L = Math.max(probe.w, probe.h);
  const W = V_LONG * probe.w / L, H = V_LONG * probe.h / L;
  const span = Math.max(0, range[1] - range[0]);
  const R = still ? 0 : analysisRate(probe.fps, span);
  const srcFps = Math.max(1, probe.fps || 30);
  const progress = (p: number, stage: AnalysisStage): void => { try { opts.onProgress?.(Math.max(0, Math.min(1, p)), stage); } catch { /* l'interface ne casse pas l'analyse */ } };
  const clock = new MsClock();
  const work = deps.canvas(aw, ah), wctx = ctxOf(work);
  // Vignette sur un canvas accéléré : la réduction se fait sur le GPU, seuls 64×36 pixels reviennent.
  const thumb = deps.canvas(THUMB_W, THUMB_H), tctx = ctxOf(thumb, false);
  // Entrée du segmenteur : le modèle travaille en 256², ses masques sont seulement agrandis à la taille de
  // l'entrée ; une entrée de SEG_INPUT px suffit (la silhouette est ensuite calée sur l'image de 720 px
  // par le filtre guidé couleur) et évite de relire six masques de 720 px (≈ 130 ms sur le CPU).
  const sk = Math.min(1, SEG_INPUT / Math.max(aw, ah));
  const segW = Math.max(2, Math.round(aw * sk)), segH = Math.max(2, Math.round(ah * sk));
  const segCanvas = sk < 1 ? deps.canvas(segW, segH) : null, sctx = segCanvas ? ctxOf(segCanvas, false) : null;
  const lines = body ? new LineCollector(W, H, span) : null;
  const frameTs: number[] = [];
  const samples: RawSampleRec[] = [];
  const hists: (Float32Array | null)[] = [];
  const ts: number[] = [];
  let next = range[0], firstDone = false;
  // Sources à très haute cadence : frameTs décimé pour rester sous le plafond.
  const minFrameGap = srcFps * span > MAX_SIDECAR_FRAMES * 0.95 ? span / (MAX_SIDECAR_FRAMES * 0.9) : 0;
  progress(0.06, "analyze");
  // Durées cumulées par étape (ms), pour le journal du banc.
  const tm = { decode: 0, thumb: 0, face: 0, pose: 0, seg: 0, shape: 0, lines: 0, smooth: 0, encode: 0 };
  let tMark = perfNow();
  const lap = (key: keyof typeof tm): void => { const t = perfNow(); tm[key] += t - tMark; tMark = t; };

  for await (const fr of frames) {
    lap("decode");
    if (opts.signal?.aborted) throw abortError();
    await deps.between?.();
    tMark = perfNow();
    if (opts.signal?.aborted) throw abortError();
    const t = fr.timestamp;
    if (!Number.isFinite(t)) continue;
    const tf = Math.fround(t);
    if (!frameTs.length || tf >= frameTs[frameTs.length - 1] + minFrameGap) frameTs.push(tf);
    if (!still && t < next - 0.5 / srcFps) continue;
    if (!still) next = Math.max(next + 1 / R, t + 1 / R - 0.5 / srcFps);
    // Horodatages d'échantillons strictement croissants (en f32 comme dans le fichier).
    if (ts.length && !(tf > ts[ts.length - 1])) continue;
    if (ts.length >= MAX_SIDECAR_SAMPLES) throw new FxFatalError(TOO_LONG_MESSAGE, "too-long");
    // Image d'analyse : les images du décodeur sont déjà à la bonne taille ; sinon on la ramène.
    let img = fr.image as unknown as CanvasImageSource;
    const fw = (img as { width?: number }).width, fh = (img as { height?: number }).height;
    if (fw !== aw || fh !== ah) { wctx.drawImage(img, 0, 0, aw, ah); img = work as unknown as CanvasImageSource; }
    const tex = img as unknown as TexImageSource;
    const ms = still ? 0 : clock.next(t);
    // Vignette : histogramme pour les coupes.
    tctx.drawImage(img, 0, 0, THUMB_W, THUMB_H);
    const hist = lumaHist(tctx.getImageData(0, 0, THUMB_W, THUMB_H).data);
    lap("thumb");
    const k = ts.length;
    const cutCandidate = k > 0 && hists[k - 1] ? chiSquare(hists[k - 1]!, hist) > 0.35 : false;
    // Visage (les deux niveaux).
    const fres = still ? tasks.face.detect(tex) : tasks.face.detectForVideo(tex, ms);
    const face = measureFace(fres.faceLandmarks?.[0] as NormLm[] | undefined, fres.facialTransformationMatrixes?.[0]?.data, W, H);
    lap("face");
    const rec: RawSampleRec = { t: tf, face, kin: null, shape: null, shapeTried: false };
    if (body && tasks.pose) {
      const shapeNow = still || k % SHAPE_EVERY === 0 || cutCandidate;
      // Pose en mode IMAGE si le banc l'a choisi (retard du suivi VIDEO > 1 image) : détection à chaque image.
      const pres = still || tasks.runningMode === "IMAGE" ? tasks.pose.detect(tex) : tasks.pose.detectForVideo(tex, ms);
      let poseMask: ShapeInput["poseMask"] = null;
      const lm = pres.landmarks?.[0] as NormLm[] | undefined;
      try {
        if (shapeNow && lm && pres.segmentationMasks?.[0]) {
          const m = pres.segmentationMasks[0];
          poseMask = { w: m.width, h: m.height, data: new Float32Array(m.getAsFloat32Array()) };
        }
      } finally {
        if (pres.close) { try { pres.close(); } catch { /* déjà fermé */ } } else closeMasks(pres.segmentationMasks);
      }
      lap("pose");
      if (lm) {
        rec.kin = measureKinematics(lm, W, H);
        if (shapeNow) {
          rec.shapeTried = true;
          if (rec.kin.valid && tasks.seg) {
            let segIn = tex;
            if (segCanvas && sctx) { sctx.drawImage(img, 0, 0, segW, segH); segIn = segCanvas as unknown as TexImageSource; }
            const sres = still ? tasks.seg.segment(segIn) : tasks.seg.segmentForVideo(segIn, ms);
            let seg: SegMasks | null = null;
            try {
              const cm = sres.confidenceMasks;
              if (cm && cm.length >= 2) {
                const bg = cm[0].getAsFloat32Array(), person = new Float32Array(bg.length);
                for (let i = 0; i < bg.length; i++) person[i] = 1 - bg[i];
                seg = { w: cm[0].width, h: cm[0].height, person, hair: cm.length > 1 ? new Float32Array(cm[1].getAsFloat32Array()) : null };
              }
            } finally {
              if (sres.close) { try { sres.close(); } catch { /* déjà fermé */ } } else closeMasks(sres.confidenceMasks);
            }
            lap("seg");
            if (img !== (work as unknown as CanvasImageSource)) wctx.drawImage(img, 0, 0, aw, ah);
            const pixels = wctx.getImageData(0, 0, aw, ah).data;
            const res = measureShape({ lm, kin: rec.kin, W, H, pixels, aw, ah, seg, poseMask });
            lap("shape");
            if (res) {
              rec.shape = res.shape;
              const g = toLineGrid(pixels, res.M, res.hair, aw, ah);
              lines!.add({ k, t: tf, ...g, S: rec.kin.S, Hc: rec.kin.Hc, T: rec.kin.T, sw: rec.kin.sw });
              lap("lines");
            }
          }
        }
      } else if (shapeNow) rec.shapeTried = true;
    }
    ts.push(tf);
    hists.push(hist);
    samples.push(rec);
    if (!firstDone) { firstDone = true; try { deps.onFirstFrame?.(); } catch { /* sans effet */ } }
    if (!still) progress(0.06 + 0.84 * (span > 0 ? (t - range[0]) / span : 1), "analyze");
    tMark = perfNow();
  }
  if (!samples.length) throw new Error("This video couldn't be read for retouch.");
  if (opts.signal?.aborted) throw abortError();

  // Plans.
  progress(0.92, "smooth");
  const n = samples.length;
  const tsArr = Float64Array.from(ts);
  const cuts = still ? [0] : detectCuts({
    n, hist: hists,
    center: (k) => {
      if (body) { const kn = samples[k].kin; return kn?.valid ? { x: (kn.S[0] + kn.Hc[0]) / 2, y: (kn.S[1] + kn.Hc[1]) / 2, s: kn.T } : null; }
      const f = samples[k].face;
      return f ? { x: f.cx, y: f.cy, s: f.iod } : null;
    },
    jump: body ? 0.25 : 1,
    ident: body ? 0.3 : 1.5,
  });
  const spans = shotSpans(cuts, n);
  const shotLines = lines ? lines.finish(spans.map((s) => ({ t0: ts[s.k0], t1: ts[s.k1] }))) : spans.map(() => ({ static: true, lines: [] as number[] }));
  tMark = perfNow();
  const temporal = runTemporal({ level, W, H, srcLong: L, ts: tsArr, samples, shots: spans, lines: shotLines.map((s) => s.lines), still });
  lap("smooth");
  if (opts.signal?.aborted) throw abortError();

  // En-tête et encodage.
  progress(0.97, "encode");
  const elapsed = Math.round((deps.now ?? (() => Date.now()))() - t0Wall);
  const header: FxaHeader = {
    v: ANALYSIS_VERSION,
    engine: FX_ENGINE_ID,
    level,
    models: headerModels(level, deps.mediapipe),
    delegate: tasks.delegate,
    runningMode: tasks.runningMode,
    media: { w: probe.w, h: probe.h, dur: probe.dur, fps: probe.fps, hdr: probe.hdr, tsOrigin: probe.tsOrigin, rotation: probe.rotation, ...(probe.colorSpace ? { colorSpace: probe.colorSpace } : {}) },
    space: { L: V_LONG, W, H },
    t0: still ? 0 : range[0],
    t1: still ? 0 : Math.max(range[1], ts[n - 1]),
    rate: R,
    n,
    frames: frameTs.length,
    shots: spans.map((s, i) => ({ k0: s.k0, k1: s.k1, t0: ts[s.k0], t1: ts[s.k1], static: shotLines[i].static, lines: shotLines[i].lines.map((v) => Math.round(v * 100) / 100) })),
    channels: [],
    // Déterministe quand l'horodatage est fourni (mêmes entrées → mêmes octets) : la durée n'est pas inscrite.
    stats: { coverage: round4(temporal.coverage), faceCoverage: round4(temporal.faceCoverage), ms: opts.createdAt ? 0 : elapsed },
    createdAt: opts.createdAt ?? new Date().toISOString(),
  };
  const data: FxAnalysisData = { header, frameTs: Float64Array.from(still ? [0] : frameTs), channels: temporal.channels };
  if (still) data.header.frames = 1;
  const bytes = await encodeSidecar(data);
  lap("encode");
  progress(1, "encode");
  try {
    const r = (x: number): number => Math.round(x * 10) / 10;
    // Carte des échantillons (diagnostic) : F visage seul, K pose valide, S forme mesurée, x forme ratée, . rien.
    const map = deps.log ? samples.map((q) => (q.shapeTried ? (q.shape ? "S" : "x") : q.kin?.valid ? "K" : q.face ? "F" : ".")).join("") : "";
    deps.log?.("fx:analysis", { level, n, frames: frameTs.length, delegate: tasks.delegate, bytes: bytes.byteLength, ms: elapsed, perStage: Object.fromEntries(Object.entries(tm).map(([k, v]) => [k, r(v)])), samples: map });
  } catch { /* journal facultatif */ }
  return bytes;
}

const round4 = (x: number): number => Math.round(x * 1e4) / 1e4;

/** Analyse d'un fichier (vidéo ou photo) ou d'un bitmap (photo). */
export async function analyzeSource(src: Blob | ImageBitmap, opts: AnalyzeOptions, deps: JobDeps): Promise<Uint8Array> {
  const progress = (p: number, stage: AnalysisStage): void => { try { opts.onProgress?.(p, stage); } catch { /* sans effet */ } };
  progress(0, "models");
  const isImage = !(src instanceof Blob) || /^image\//.test(src.type);
  let video: OpenedVideo | null = null;
  if (!isImage) {
    progress(0.01, "decode");
    try {
      video = await openVideo(src as Blob);
    } catch (e) {
      // Type inconnu (Blob sans MIME) : peut-être une photo ; sinon l'erreur de la vidéo fait foi.
      if (/^video\//.test((src as Blob).type)) throw e;
      try { return await analyzeStill(src, opts, deps); } catch { throw e; }
    }
  }
  if (!video) return analyzeStill(src, opts, deps);
  try {
    const range = coverageRange(video.probe.dur, opts.ranges);
    if (range === "too-long") throw new FxFatalError(TOO_LONG_MESSAGE, "too-long");
    const tasks = await deps.tasks(opts.level, false);
    try {
      progress(0.05, "decode");
      return await runFrames(video.frames(range[0], range[1] + 1e-6), { probe: video.probe, still: false, aw: video.aw, ah: video.ah }, range, opts, deps, tasks);
    } finally {
      tasks.close();
    }
  } finally {
    video.dispose();
  }
}

/** Photo : un échantillon à t = 0, tâches IMAGE sur un bitmap de 1280 px. */
export async function analyzeStill(src: Blob | ImageBitmap, opts: AnalyzeOptions, deps: JobDeps): Promise<Uint8Array> {
  const { bmp, w, h, own } = await stillBitmap(src);
  try {
    const tasks = await deps.tasks(opts.level, true);
    try {
      const probe: VideoProbe = { w, h, dur: 0, fps: 0, hdr: false, tsOrigin: 0, rotation: 0 };
      const one = (async function* (): AsyncGenerator<AnalysisFrame> { yield { image: bmp, timestamp: 0 }; })();
      return await runFrames(one, { probe, still: true, aw: bmp.width, ah: bmp.height }, [0, 0], opts, deps, tasks);
    } finally {
      tasks.close();
    }
  } finally {
    if (own) bmp.close();
  }
}

/** Images venues de n'importe quel décodeur (outil tiers), dans l'ordre de présentation. */
export async function analyzeFrameStream(frames: AsyncIterable<AnalysisFrame>, info: AnalysisFrameInfo, opts: AnalyzeOptions, deps: JobDeps): Promise<Uint8Array> {
  opts.onProgress?.(0, "models");
  const probe: VideoProbe = {
    w: info.width, h: info.height, dur: info.duration, fps: info.fps || 30, hdr: !!info.hdr, tsOrigin: info.tsOrigin ?? 0, rotation: info.rotation ?? 0,
  };
  const still = !!info.still;
  const range = still ? ([0, 0] as [number, number]) : coverageRange(info.duration, opts.ranges);
  if (range === "too-long") throw new FxFatalError(TOO_LONG_MESSAGE, "too-long");
  const { aw, ah } = analysisSize(info.width, info.height, still ? 1280 : undefined);
  const tasks = await deps.tasks(opts.level, still);
  try {
    // Seules les images de la plage couverte sont analysées.
    const inRange = (async function* (): AsyncGenerator<AnalysisFrame> {
      for await (const f of frames) {
        if (!still && (f.timestamp < range[0] - 1e-6 || f.timestamp > range[1] + 1e-6)) continue;
        yield f;
        if (still) break;
      }
    })();
    return await runFrames(inRange, { probe, still, aw, ah }, range, opts, deps, tasks);
  } finally {
    tasks.close();
  }
}
