// Retouch (fx) — client du Worker fx (spec §6.6), côté fil principal.
//   - une file, des requêtes dédoublonnées par le moteur ; transferts pour les bitmaps et
//     les tampons ;
//   - Worker créé à la demande, arrêté après 20 s sans travail (libère WASM et modèles,
//     ~45 Mo sur iPhone) ;
//   - le marqueur du délégué GPU (localStorage) est posé ICI quand le Worker annonce le travail
//     GPU d'une analyse (« gpu-start », acquitté avant qu'il commence) et effacé à la première
//     image réussie ; de même pour la première segmentation GPU des masques vivants de chaque
//     Worker. Un Worker qui meurt pendant ce travail force le CPU ; le délégué des masques
//     vivants est choisi ici (le Worker n'a pas de stockage) ;
//   - available = false (Worker impossible à créer, ou mort deux fois sans jamais répondre)
//     → tout tourne sur le fil principal (analyze.ts, masks/live.ts, moteur) ;
//   - une erreur d'initialisation de MediaPipe DANS le Worker est signalée (code "mp-init") :
//     l'analyseur relance alors le même job.ts sur le fil principal.
// Aucun accès au DOM ni création de Worker à l'import.

import type { AnalysisStage, AnalyzeOptions, ClipFx, FxClipPlan, FxWorkerClient, SampleGains, SampleProducts } from "../types";
import { forceCpu, markGpuPending, preferredDelegate, type MediaPipeConfig } from "../ml/mediapipe";

export const WORKER_IDLE_MS = 20_000;
const BYTES_LRU = 8;

/** Messages vers le Worker. */
export type ToWorker =
  | { op: "config"; cfg: MediaPipeConfig | undefined }
  | { op: "analyze"; id: number; src: Blob | ImageBitmap; opts: Omit<AnalyzeOptions, "signal" | "onProgress"> & { delegate: "GPU" | "CPU" } }
  | { op: "segment"; id: number; bitmap: ImageBitmap; delegate: "GPU" | "CPU" }
  | { op: "plan"; id: number; analysisId: string; bytes: Uint8Array | null; fx: ClipFx }
  | { op: "sample"; id: number; analysisId: string; bytes: Uint8Array | null; k: number; fx: ClipFx; gains: SampleGains }
  | { op: "pause"; on: boolean }
  | { op: "abort"; id: number }
  /** Marqueur GPU posé : le Worker peut commencer le travail GPU annoncé par « gpu-start ». */
  | { op: "gpu-ack"; id: number };

/** Messages du Worker. */
export type FromWorker =
  | { id: number; type: "progress"; p: number; stage: AnalysisStage }
  | { id: number; type: "first-frame" }
  /** Le travail GPU d'une analyse commence (création des tâches) : le Worker attend « gpu-ack ». */
  | { id: number; type: "gpu-start" }
  | { id: number; type: "log"; event: string; data?: Record<string, unknown> }
  | { id: number; type: "ok"; value: unknown }
  | { id: number; type: "err"; message: string; name?: string; code?: string };

/** Erreur venue du Worker (code "mp-init", "need-bytes", "worker-crash", "superseded"…). */
export class FxWorkerError extends Error {
  readonly code: string;
  constructor(message: string, code = "worker", name?: string) {
    super(message);
    this.name = name === "AbortError" ? "AbortError" : "FxWorkerError";
    this.code = code;
  }
}

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
  onProgress?: (p: number, stage: AnalysisStage) => void;
  gpu?: boolean;
  /** Le travail GPU a commencé (« gpu-start » d'une analyse, envoi d'une segmentation GPU). */
  started?: boolean;
  firstSeen?: boolean;
  /** Lève le marqueur GPU posé pour ce travail. */
  release?: () => void;
}

export interface FxWorkerClientImpl extends FxWorkerClient {
  /** Réglages MediaPipe (CDN, modèles) envoyés au Worker. */
  setMediaPipeConfig(cfg: MediaPipeConfig | undefined): void;
}

export function createFxWorkerClient(factory: (() => Worker) | null, o: { log?: (event: string, data?: Record<string, unknown>) => void } = {}): FxWorkerClientImpl {
  let worker: Worker | null = null;
  let failed = !factory;
  let crashes = 0, answered = false;
  let nextId = 1;
  const pending = new Map<number, Pending>();
  const bytesById = new Map<string, Uint8Array>();
  const known = new Set<string>();
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let cfg: MediaPipeConfig | undefined;
  let pausedFlag = false;
  /** Le segmenteur GPU des masques vivants de CE Worker a déjà rendu un masque. */
  let segGpuProven = false;

  const rememberBytes = (id: string, b: Uint8Array): void => {
    bytesById.delete(id);
    bytesById.set(id, b);
    while (bytesById.size > BYTES_LRU) bytesById.delete(bytesById.keys().next().value as string);
  };

  const kill = (): void => {
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    if (worker) { try { worker.terminate(); } catch { /* déjà arrêté */ } }
    worker = null;
    known.clear();
    segGpuProven = false;
  };

  const armIdle = (): void => {
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    if (pending.size || !worker) return;
    idleTimer = setTimeout(() => { if (!pending.size) kill(); }, WORKER_IDLE_MS);
    (idleTimer as unknown as { unref?: () => void }).unref?.();
  };

  const crash = (message: string): void => {
    crashes++;
    if (crashes >= 2 && !answered) failed = true;
    for (const [, p] of pending) {
      // Mort pendant un travail GPU commencé, avant sa première image : ce délégué plante ici. (Un
      // Worker mort en ouvrant la vidéo, ou jamais démarré, ne dit rien du GPU.)
      if (p.gpu && p.started && !p.firstSeen) forceCpu();
      p.release?.();
      p.reject(new FxWorkerError(message, "worker-crash"));
    }
    pending.clear();
    kill();
  };

  const ensureWorker = (): Worker | null => {
    if (failed || !factory) return null;
    if (worker) return worker;
    try {
      worker = factory();
    } catch {
      failed = true;
      return null;
    }
    worker.onmessage = (ev: MessageEvent<FromWorker>) => {
      answered = true;
      const m = ev.data;
      if (m.type === "log") { try { o.log?.(m.event, m.data); } catch { /* journal facultatif */ } return; }
      const p = pending.get(m.id);
      if (m.type === "gpu-start") {
        // Marqueur posé AVANT que le Worker commence le travail GPU (il attend cet accusé).
        if (p?.gpu) { p.started = true; p.release ??= markGpuPending(); }
        try { worker?.postMessage({ op: "gpu-ack", id: m.id } satisfies ToWorker); } catch { /* Worker parti */ }
        return;
      }
      if (!p) return;
      if (m.type === "progress") { try { p.onProgress?.(m.p, m.stage); } catch { /* sans effet */ } return; }
      if (m.type === "first-frame") { p.firstSeen = true; p.release?.(); return; }
      pending.delete(m.id);
      p.release?.();
      if (m.type === "ok") p.resolve(m.value);
      else p.reject(new FxWorkerError(m.message, m.code ?? "worker", m.name));
      armIdle();
    };
    worker.onerror = (ev: ErrorEvent) => { try { ev.preventDefault?.(); } catch { /* sans effet */ } crash(ev.message || "The retouch worker stopped."); };
    worker.onmessageerror = () => crash("The retouch worker sent an unreadable message.");
    if (cfg) worker.postMessage({ op: "config", cfg } satisfies ToWorker);
    if (pausedFlag) worker.postMessage({ op: "pause", on: true } satisfies ToWorker);
    return worker;
  };

  const call = <T>(msg: ToWorker & { id: number }, transfer: Transferable[], extra: Partial<Pending> = {}, signal?: AbortSignal): Promise<T> => {
    const w = ensureWorker();
    if (!w) return Promise.reject(new FxWorkerError("The retouch worker isn't available.", "unavailable"));
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    return new Promise<T>((resolve, reject) => {
      if (signal?.aborted) { reject(new FxWorkerError("The operation was aborted.", "abort", "AbortError")); return; }
      pending.set(msg.id, { resolve: resolve as (v: unknown) => void, reject, ...extra });
      if (signal) signal.addEventListener("abort", () => {
        if (!pending.has(msg.id)) return;
        try { w.postMessage({ op: "abort", id: msg.id } satisfies ToWorker); } catch { /* Worker parti */ }
      }, { once: true });
      try {
        w.postMessage(msg, transfer);
      } catch (e) {
        pending.delete(msg.id);
        reject(e);
      }
    });
  };

  /** plan / sample : le Worker garde les analyses décodées ; il redemande les octets s'il les a oubliés. */
  const withBytes = async <T>(analysisId: string, bytes: Uint8Array | null, make: (b: Uint8Array | null) => ToWorker & { id: number }, signal?: AbortSignal): Promise<T> => {
    if (bytes) rememberBytes(analysisId, bytes);
    const b = bytes ?? bytesById.get(analysisId) ?? null;
    const send = known.has(analysisId) ? null : b;
    try {
      const v = await call<T>(make(send ? send.slice() : null), [], {}, signal);
      known.add(analysisId);
      return v;
    } catch (e) {
      if (e instanceof FxWorkerError && e.code === "need-bytes" && b) {
        const v = await call<T>(make(b.slice()), [], {}, signal);
        known.add(analysisId);
        return v;
      }
      throw e;
    }
  };

  return {
    get available() { return !failed && !!factory; },

    analyze(src, opts, onProgress, signal) {
      const delegate = preferredDelegate(opts.delegate);
      const id = nextId++;
      return call<Uint8Array>({ op: "analyze", id, src, opts: { level: opts.level, ranges: opts.ranges, createdAt: opts.createdAt, delegate } }, [], { onProgress, gpu: delegate === "GPU" }, signal);
    },

    segment(image) {
      const id = nextId++;
      const delegate = preferredDelegate(cfg?.delegate);
      // Première segmentation GPU de ce Worker (création du segmenteur, premier passage) : marqueur posé
      // avant l'envoi ; une mort du Worker pendant ce travail force le processeur.
      const gpu = delegate === "GPU" && !segGpuProven;
      const release = gpu ? markGpuPending() : undefined;
      return call<{ w: number; h: number; data: Uint8Array } | null>({ op: "segment", id, bitmap: image, delegate }, [image], { gpu, started: gpu, release }).then(
        (v) => { if (gpu && v) segGpuProven = true; release?.(); return v; },
        (e: unknown) => { release?.(); throw e; },
      );
    },

    plan(analysisId, bytes, fx, signal) {
      return withBytes<FxClipPlan>(analysisId, bytes, (b) => ({ op: "plan", id: nextId++, analysisId, bytes: b, fx }), signal);
    },

    sample(analysisId, bytes, k, fx, gains) {
      return withBytes<SampleProducts>(analysisId, bytes, (b) => ({ op: "sample", id: nextId++, analysisId, bytes: b, k, fx, gains }));
    },

    pauseAnalysis(on) {
      pausedFlag = on;
      if (worker) { try { worker.postMessage({ op: "pause", on } satisfies ToWorker); } catch { /* Worker parti */ } }
    },

    terminate() {
      for (const [, p] of pending) { p.release?.(); p.reject(new FxWorkerError("The retouch worker was stopped.", "terminated")); }
      pending.clear();
      kill();
    },

    setMediaPipeConfig(c) {
      cfg = c;
      if (worker) { try { worker.postMessage({ op: "config", cfg: c } satisfies ToWorker); } catch { /* Worker parti */ } }
    },
  };
}
