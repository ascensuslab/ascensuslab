// Retouch (fx) — masques vivants du segmenteur (peau, personne, cheveux, peau du visage),
// spec §9. LiveMask RGBA8 de 256 px au plus (grand côté), en espace source.
//   - chemin Worker (préféré, tout appareil) : createImageBitmap ≤ 256 px → Worker (segmenteur
//     IMAGE) → retour ; une seule requête en vol ; une requête remplacée par une plus récente
//     (« superseded ») n'est pas un échec du Worker (exact() la redemande) ; une image qui ne donne
//     aucun masque, ou une image que createImageBitmap refuse (un canvas jamais dessiné) non
//     plus : seul un Worker SANS segmenteur (erreur « no-segmenter ») ou parti bascule sur le fil
//     principal. Avant, le préchauffage de chaque export (canvas de 16 px jamais dessiné) faisait
//     échouer createImageBitmap, compté comme une panne du Worker : toute la séance perdait ses
//     masques du Worker (banc : e2eCrm puis skin, masque absent) ;
//   - repli sur le fil principal (segmenteur injecté, celui du Détourage dans le CRM ; le délégué
//     préféré lui est demandé, marqueur de plantage GPU posé jusqu'à son premier masque) :
//     ordinateur ≤ 10 Hz pendant la lecture, dans une tâche setTimeout après le dessin (jamais
//     dans rAF) ; écran tactile : AUCUNE segmentation pendant la lecture (le shader prend le
//     masque de couleur), un masque exact à la pause ;
//   - preview() est synchrone : dernier masque, recalé par le mouvement du sujet jusqu'à
//     l'image affichée ; il lance un calcul quand il est dû (≤ 10 Hz en lecture, une fois par
//     nouvelle image à l'arrêt) ;
//   - exact() (export) : une segmentation attendue par nouvelle image, même EMA ;
//   - modèle introuvable en 60 s : état « error », null partout (repli couleur).
// Aucun accès au DOM à l'import.

import { LIVE_MASK_SIZE, type FxWorkerClient, type LiveMask, type LiveMaskProvider, type MaskMotion, type SegmenterLike } from "../types";
import { MaskEma, warpPlanes } from "./ema";
import { markGpuPending, preferredDelegate, segmentLive } from "../ml/mediapipe";

const PLAY_INTERVAL_MS = 100;
const MODEL_TIMEOUT_MS = 60_000;
/** exact() : nouvelles demandes au Worker quand la sienne a été remplacée par une plus récente. */
const SUPERSEDED_RETRIES = 3;

const superseded = (e: unknown): boolean => (e as { code?: string })?.code === "superseded";

type Status = ReturnType<LiveMaskProvider["status"]>;

/** Taille d'une image quelconque (vidéo, VideoFrame, canvas, bitmap). */
export function sourceSize(img: CanvasImageSource): { w: number; h: number } {
  const x = img as unknown as { videoWidth?: number; videoHeight?: number; displayWidth?: number; displayHeight?: number; naturalWidth?: number; naturalHeight?: number; width?: number | { baseVal?: { value: number } }; height?: number | { baseVal?: { value: number } } };
  if (x.videoWidth) return { w: x.videoWidth, h: x.videoHeight ?? 0 };
  if (x.displayWidth) return { w: x.displayWidth, h: x.displayHeight ?? 0 };
  if (x.naturalWidth) return { w: x.naturalWidth, h: x.naturalHeight ?? 0 };
  const num = (v: unknown): number => (typeof v === "number" ? v : (v as { baseVal?: { value: number } })?.baseVal?.value ?? 0);
  return { w: num(x.width), h: num(x.height) };
}

/** Taille réduite (grand côté ≤ LIVE_MASK_SIZE). */
export function maskSize(w: number, h: number): { w: number; h: number } {
  const k = Math.min(1, LIVE_MASK_SIZE / Math.max(1, w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

type Canvas2D = OffscreenCanvas | HTMLCanvasElement;
function canvas(w: number, h: number): Canvas2D | null {
  try {
    if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
    const d = (globalThis as { document?: Document }).document;
    if (!d) return null;
    const c = d.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  } catch {
    return null;
  }
}

export interface LiveMasksOptions {
  worker: FxWorkerClient | null;
  /** Segmenteur IMAGE partagé (repli sur le fil principal), chargé avec le délégué demandé. */
  segmenter?: (o?: { delegate: "GPU" | "CPU" }) => Promise<SegmenterLike | null>;
  /** Délégué imposé par l'hôte (FxEngineOptions.mediapipe.delegate). */
  delegate?: "GPU" | "CPU";
  touch: boolean;
  isPlaying: () => boolean;
  /** Horloge (ms) — tests. */
  now?: () => number;
}

export function createLiveMasks(o: LiveMasksOptions): LiveMaskProvider {
  const ema = new MaskEma();
  const listeners = new Set<() => void>();
  const now = o.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  let status: Status = o.worker?.available || o.segmenter ? "idle" : "unavailable";
  let workerOk = !!o.worker?.available;
  let inflight = false;
  let lastReqAt = -Infinity;
  const lastFrame = new Map<string, number>();
  const warped = new Map<string, LiveMask>();
  let seg: Promise<SegmenterLike | null> | null = null;
  /** Marqueur GPU du fil principal : du chargement du segmenteur à son premier masque. */
  let mainGpuRelease: (() => void) | null = null;
  const releaseMainGpu = (): void => { const r = mainGpuRelease; mainGpuRelease = null; r?.(); };

  const notify = (): void => { for (const fn of listeners) { try { fn(); } catch { /* un abonné ne casse pas les autres */ } } };

  /** Segmenteur du fil principal (chargé une fois, 60 s au plus). */
  const mainSeg = (): Promise<SegmenterLike | null> => {
    if (!o.segmenter) return Promise.resolve(null);
    if (!seg) {
      if (status === "idle") status = "loading";
      // Processeur si un plantage du GPU a été constaté ici ; sinon marqueur posé (plantage impossible à rattraper).
      const delegate = preferredDelegate(o.delegate);
      if (delegate === "GPU") mainGpuRelease = markGpuPending();
      seg = new Promise<SegmenterLike | null>((res) => {
        const t = setTimeout(() => { status = "error"; releaseMainGpu(); res(null); }, MODEL_TIMEOUT_MS);
        o.segmenter!({ delegate }).then((s) => { clearTimeout(t); if (!s) { status = "error"; releaseMainGpu(); res(null); return; } if (status !== "error") status = "ready"; res(s); },
          () => { clearTimeout(t); status = "error"; releaseMainGpu(); res(null); });
      });
    }
    return seg;
  };

  /** Copie réduite de l'image, prise TOUT DE SUITE (l'image ne vaut que pendant le dessin) ; un
   *  canvas neuf à chaque fois (≤ 256 px, ≤ 10 par seconde). */
  const capture = (image: CanvasImageSource): Canvas2D | null => {
    const s = sourceSize(image);
    if (!(s.w > 0 && s.h > 0)) return null;
    const m = maskSize(s.w, s.h);
    const c = canvas(m.w, m.h);
    const ctx = c?.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;
    if (!c || !ctx) return null;
    try { ctx.drawImage(image, 0, 0, m.w, m.h); } catch { return null; }
    return c;
  };

  /** Segmentation d'une image (Worker d'abord, sinon fil principal). `persist` (export) : une requête
   *  remplacée par une plus récente est redemandée au lieu de rendre null. */
  const segmentImage = async (image: CanvasImageSource, viaCanvas: Canvas2D | null, persist = false): Promise<{ w: number; h: number; data: Uint8Array } | null> => {
    for (let attempt = 0; workerOk && o.worker; attempt++) {
      const s = sourceSize(viaCanvas ?? image), m = maskSize(s.w, s.h);
      let bmp: ImageBitmap | null = null;
      try {
        bmp = await createImageBitmap((viaCanvas ?? image) as ImageBitmapSource, { resizeWidth: m.w, resizeHeight: m.h, resizeQuality: "medium" });
      } catch {
        // L'image elle-même ne se copie pas (canvas jamais dessiné, vidéo pas prête) : ce n'est pas
        // un échec du Worker, qui reste le chemin des images suivantes.
        return null;
      }
      try {
        const r = await o.worker.segment(bmp);
        bmp = null; // transféré
        if (r) { if (status !== "ready") status = "ready"; return r; }
        // Segmenteur là, mais aucun masque pour CETTE image : le Worker reste le chemin.
        return null;
      } catch (e) {
        // Remplacée par une requête plus récente : le Worker va bien.
        if (superseded(e)) {
          if (persist && attempt < SUPERSEDED_RETRIES) continue;
          return null;
        }
        // Worker sans segmenteur (« no-segmenter » : MediaPipe refusé) ou parti : repli sur le fil principal.
        workerOk = false;
      } finally {
        try { bmp?.close(); } catch { /* déjà fermé */ }
      }
    }
    const s2 = await mainSeg();
    if (!s2) return null;
    const src = viaCanvas ?? capture(image);
    if (!src) return null;
    try {
      const r = segmentLive(s2, src as unknown as TexImageSource);
      if (r) releaseMainGpu();
      return r;
    } catch {
      return null;
    }
  };

  const schedule = (layerKey: string, frameTime: number, image: CanvasImageSource, motion: MaskMotion | null | undefined): void => {
    inflight = true;
    lastReqAt = now();
    lastFrame.set(layerKey, frameTime);
    // Chemin Worker : la copie est faite par createImageBitmap (instantané pris à l'appel).
    // Fil principal : copie réduite tout de suite, segmentation dans une tâche après le dessin.
    const useWorker = workerOk && !!o.worker;
    let shot: Canvas2D | null = null;
    if (!useWorker) {
      shot = capture(image);
      if (!shot) { inflight = false; return; }
    }
    const run = async (): Promise<void> => {
      try {
        const r = await segmentImage(useWorker ? image : (shot as unknown as CanvasImageSource), shot);
        if (r) {
          ema.update(layerKey, frameTime, r, { motion });
          notify();
        }
      } finally {
        inflight = false;
      }
    };
    if (useWorker) void run();
    else setTimeout(() => { void run(); }, 0);
  };

  /** Masque recalé jusqu'à frameTime (cache par version et image). */
  const compensated = (layerKey: string, frameTime: number, motion: MaskMotion | null | undefined): LiveMask | null => {
    const m = ema.get(layerKey);
    if (!m) return null;
    if (m.t === frameTime || !motion) return m;
    const ck = `${layerKey}|${m.version}|${frameTime}`;
    const hit = warped.get(ck);
    if (hit) return hit;
    const aff = motion(m.t, frameTime);
    if (!aff) return m;
    const data = new Uint8Array(m.data.length);
    if (!warpPlanes(m.data, m.w, m.h, aff, data)) return m;
    const out: LiveMask = { w: m.w, h: m.h, data, t: frameTime, version: m.version };
    for (const k of warped.keys()) if (k.startsWith(`${layerKey}|`)) warped.delete(k);
    warped.set(ck, out);
    return out;
  };

  return {
    status: () => status,

    preview(layerKey, frameTime, image, motion) {
      if (status === "error" || status === "unavailable") return null;
      if (image && !inflight) {
        const playing = o.isPlaying();
        const canMain = !(workerOk && o.worker) && !!o.segmenter;
        const allowed = workerOk ? true : canMain && !(o.touch && playing);
        const due = playing ? now() - lastReqAt >= PLAY_INTERVAL_MS : lastFrame.get(layerKey) !== frameTime;
        if (allowed && due) schedule(layerKey, frameTime, image, motion);
      }
      return compensated(layerKey, frameTime, motion);
    },

    async exact(layerKey, frameTime, image, motion) {
      if (status === "error" || status === "unavailable") return null;
      const cur = ema.get(layerKey);
      if (cur && cur.t === frameTime) return cur;
      if (!image) return compensated(layerKey, frameTime, motion);
      // Export : une copie réduite tout de suite (l'image peut être fermée juste après), puis la segmentation attendue.
      const useWorker = workerOk && !!o.worker;
      let src: CanvasImageSource = image, shot: Canvas2D | null = null;
      if (!useWorker) {
        shot = capture(image);
        if (!shot) return null;
        src = shot as unknown as CanvasImageSource;
      }
      const r = await segmentImage(src, shot, true);
      if (!r) return null;
      return ema.update(layerKey, frameTime, r, { motion });
    },

    reset(layerKey) {
      ema.reset(layerKey);
      if (layerKey == null) { lastFrame.clear(); warped.clear(); }
      else { lastFrame.delete(layerKey); for (const k of warped.keys()) if (k.startsWith(`${layerKey}|`)) warped.delete(k); }
    },

    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}
