// Retouch (fx) — moteur COMPLET : le cœur (engine.ts) + analyse (MediaPipe), masques vivants
// et Worker fx (spec §2, §6.6, §16).
//
// Fabrique de Worker par défaut : new Worker(new URL("./worker/fx-worker.ts", import.meta.url),
// { type: "module" }) — webpack 5 (next dev et next build) le regroupe en un fichier à part
// (vérifié le 26/10/2026 : en production Next en fait un Worker classique, ce qui marche
// partout ; MediaPipe y est chargé par import() natif). Les builds esbuild (démo, banc)
// passent leur propre fabrique ; workerFactory: null = tout sur le fil principal.
// Jamais importé par fx/index.ts (le cœur reste sans MediaPipe, sans Worker, sans mediabunny).

import type { AnalysisStage, AnalyzeOptions, FxAnalysis, FxEngine, FxEngineOptions, FxWorkerClient } from "./types";
import { createFxEngineWith } from "./engine";
import { createAnalyzer } from "./analyze";
import { createLiveMasks } from "./masks/live";
import { createFxWorkerClient } from "./worker/client";

// Le moteur complet expose aussi tout le cœur (un seul import pour un outil tiers).
export * from "./index";

/** Fabrique par défaut du Worker fx (module regroupé par le bundler). */
export function defaultFxWorkerFactory(): Worker {
  return new Worker(new URL("./worker/fx-worker.ts", import.meta.url), { type: "module" });
}

export function createFullFxEngine(o: FxEngineOptions = {}): FxEngine {
  const factory = o.workerFactory === undefined ? (typeof Worker !== "undefined" ? defaultFxWorkerFactory : null) : o.workerFactory;
  let worker: FxWorkerClient;
  try {
    worker = createFxWorkerClient(factory, { log: o.log });
  } catch (e) {
    o.log?.("fx:worker-unavailable", { error: String(e) });
    worker = createFxWorkerClient(null, { log: o.log });
  }
  const analyzer = createAnalyzer({ worker, mediapipe: o.mediapipe, log: o.log });
  return createFxEngineWith(o, {
    worker,
    analyzer,
    masks: ({ isPlaying }) => createLiveMasks({ worker, segmenter: o.segmenter, delegate: o.mediapipe?.delegate, touch: !!o.touch, isPlaying }),
    analyzeMedia: (engine) => async (src: Blob | File | ImageBitmap, onProgress?: (p: number, stage: AnalysisStage) => void, opts?: Partial<AnalyzeOptions>): Promise<FxAnalysis> => {
      const bytes = await analyzer.analyze(src, { ...opts, level: opts?.level ?? "body", onProgress: onProgress ?? opts?.onProgress });
      return engine.loadAnalysis(bytes);
    },
    onDispose: () => {
      try { worker.terminate(); } catch { /* déjà arrêté */ }
    },
  });
}
