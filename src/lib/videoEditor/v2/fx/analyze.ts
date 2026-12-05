// Retouch (fx) — point d'entrée de l'analyse (moteur complet seulement) : createAnalyzer.
// Le Worker d'abord ; s'il manque, meurt, ou si MediaPipe n'y démarre pas, le MÊME job.ts
// tourne sur le fil principal, par tranches (il rend la main entre deux images) et en pause
// pendant la lecture sur téléphone. Un Worker mort pendant le travail GPU (le processeur est
// alors forcé) est d'abord relancé une fois sur CPU. Le fil principal ne devient la voie de
// la séance qu'après deux travaux qu'il a réussis là où le Worker avait échoué (un échec des
// deux côtés — réseau, modèles — laisse le Worker en premier choix). analyzeFrames (images d'un outil tiers) tourne toujours
// sur le fil principal. MediaPipe n'est chargé que par URL (ml/mediapipe.ts).

import type { AnalysisFrame, AnalysisFrameInfo, AnalyzeOptions, FxAnalyzer, FxEngineOptions, FxWorkerClient } from "./types";
import { analyzeFrameStream, analyzeSource, type JobDeps } from "./analysis/job";
import { checkGpuCrashMarker, createTasks, markGpuPending, preferredDelegate, type MediaPipeConfig } from "./ml/mediapipe";
import type { FxWorkerClientImpl } from "./worker/client";

type Canvas2D = OffscreenCanvas | HTMLCanvasElement;

function makeCanvas(w: number, h: number): Canvas2D {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = (globalThis as { document?: Document }).document!.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

/** Rend la main au navigateur (fil principal) entre deux images. */
function yieldToMain(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (s?.yield) return s.yield();
  return new Promise((r) => setTimeout(r, 0));
}

const codeOf = (e: unknown): string | undefined => (e as { code?: string })?.code;

/** Erreurs qui envoient le travail sur le fil principal (pas une erreur du média lui-même). */
function shouldFallBack(e: unknown): boolean {
  const code = codeOf(e);
  return code === "mp-init" || code === "worker-crash" || code === "unavailable";
}

/** Travaux réussis sur le fil principal après un échec du Worker, avant de garder le fil principal pour la séance. */
export const WORKER_STRIKES_MAX = 2;

export interface AnalyzerOptions {
  worker: FxWorkerClient | null;
  mediapipe?: FxEngineOptions["mediapipe"];
  /** Journal (FxEngineOptions.log) : durées par étape à la fin d'une analyse sur le fil principal. */
  log?: FxEngineOptions["log"];
}

export function createAnalyzer(o: AnalyzerOptions): FxAnalyzer {
  checkGpuCrashMarker();
  const cfg: MediaPipeConfig | undefined = o.mediapipe;
  (o.worker as FxWorkerClientImpl | null)?.setMediaPipeConfig?.(cfg);
  let paused = false;
  let waiters: (() => void)[] = [];
  let workerStrikes = 0;
  const inline = new Set<AbortController>();

  /** `hold.release` : marqueur GPU posé juste avant le travail GPU, levé à la première image. */
  const deps = (delegate: "GPU" | "CPU", signal: AbortSignal, hold: { release?: () => void }): JobDeps => ({
    tasks: (level, still) => createTasks(level, cfg, { still, delegate, onGpuStart: () => { hold.release ??= markGpuPending(); } }),
    canvas: makeCanvas,
    onFirstFrame: () => { hold.release?.(); },
    between: async () => {
      await yieldToMain();
      while (paused && !signal.aborted) await new Promise<void>((r) => waiters.push(r));
    },
    mediapipe: cfg,
    log: o.log,
  });

  /** Travail sur le fil principal, avec le marqueur GPU et un signal d'abandon propre. */
  const runInline = async <T>(opts: AnalyzeOptions, fn: (d: JobDeps, o: AnalyzeOptions) => Promise<T>): Promise<T> => {
    const ctl = new AbortController();
    const onAbort = (): void => ctl.abort();
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    if (opts.signal?.aborted) ctl.abort();
    inline.add(ctl);
    const delegate = preferredDelegate(opts.delegate ?? cfg?.delegate);
    const hold: { release?: () => void } = {};
    try {
      return await fn(deps(delegate, ctl.signal, hold), { ...opts, signal: ctl.signal });
    } finally {
      hold.release?.();
      inline.delete(ctl);
      opts.signal?.removeEventListener("abort", onAbort);
    }
  };

  return {
    async analyze(src, opts) {
      const w = o.worker;
      if (!(w && workerStrikes < WORKER_STRIKES_MAX && w.available)) return runInline(opts, (d, op) => analyzeSource(src, op, d));
      const explicit = opts.delegate ?? cfg?.delegate;
      const viaWorker = (delegate: "GPU" | "CPU" | undefined): Promise<Uint8Array> =>
        w.analyze(src, { level: opts.level, ranges: opts.ranges, delegate, createdAt: opts.createdAt }, opts.onProgress, opts.signal);
      const firstDelegate = preferredDelegate(explicit);
      try {
        const bytes = await viaWorker(explicit);
        workerStrikes = 0;
        return bytes;
      } catch (e) {
        if (!shouldFallBack(e)) throw e;
        // Mort pendant le travail GPU : le client a forcé le processeur (worker/client.ts) ; un Worker
        // neuf, sur CPU, avant le fil principal.
        if (codeOf(e) === "worker-crash" && firstDelegate === "GPU" && preferredDelegate() === "CPU" && w.available && !opts.signal?.aborted) {
          try {
            const bytes = await viaWorker("CPU");
            workerStrikes = 0;
            return bytes;
          } catch (e2) {
            if (!shouldFallBack(e2)) throw e2;
          }
        }
      }
      // Le même travail sur le fil principal. S'il échoue aussi, le problème n'est pas le Worker (réseau,
      // modèles) : il reste le premier choix. S'il réussit, c'est un échec du Worker de plus.
      const bytes = await runInline(opts, (d, op) => analyzeSource(src, op, d));
      workerStrikes++;
      return bytes;
    },

    analyzeFrames(frames: AsyncIterable<AnalysisFrame>, info: AnalysisFrameInfo, opts: AnalyzeOptions) {
      return runInline(opts, (d, op) => analyzeFrameStream(frames, info, op, d));
    },

    pause(on) {
      paused = on;
      o.worker?.pauseAnalysis(on);
      if (!on) { const w = waiters; waiters = []; for (const fn of w) fn(); }
    },

    dispose() {
      for (const c of inline) c.abort();
      inline.clear();
      const w = waiters; waiters = []; for (const fn of w) fn();
    },
  };
}
