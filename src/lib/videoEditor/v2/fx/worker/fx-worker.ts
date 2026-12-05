// Retouch (fx) — Worker module (spec §6.6). Héberge :
//   - les analyses (job.ts, mediabunny + MediaPipe, délégué choisi par le fil principal) ;
//   - un segmenteur IMAGE pour les masques vivants (délégué choisi par le fil principal),
//     « le plus récent gagne » (la requête remplacée reçoit l'erreur « superseded »), servi
//     ENTRE deux images d'une analyse en cours, ou tout de suite si elle est en pause ;
//   - avant le travail GPU d'une analyse, « gpu-start » : le fil principal pose son marqueur
//     de plantage et acquitte (« gpu-ack ») avant que le GPU soit touché ;
//   - les RPC plan / échantillon (computePlan, buildSample de fx/warp), avec un cache des
//     analyses décodées par id ; un plan rend la main toutes les ~20 ms (son abandon passe).
// Une erreur d'initialisation de MediaPipe est renvoyée avec le code "mp-init" : le client
// relance le même travail sur le fil principal.
// tsconfig n'a pas la lib « webworker » : `self` est converti vers une interface minimale.

import type { FxAnalysis } from "../types";
import { loadAnalysis } from "../sidecar/track";
import { analyzeSource, type JobDeps } from "../analysis/job";
import { createImageSegmenter, createTasks, segmentLive, type MediaPipeConfig, type MpSegTask } from "../ml/mediapipe";
import { buildSample, computePlan } from "../warp";
import type { FromWorker, ToWorker } from "./client";

interface WorkerScope {
  postMessage(msg: unknown, transfer?: Transferable[]): void;
  addEventListener(type: "message", fn: (ev: MessageEvent<ToWorker>) => void): void;
}
const scope = self as unknown as WorkerScope;

const post = (m: FromWorker, transfer: Transferable[] = []): void => { scope.postMessage(m, transfer); };
const fail = (id: number, e: unknown, code?: string): void => {
  const err = e as { message?: string; name?: string; code?: string };
  post({ id, type: "err", message: String(err?.message ?? e ?? "Error"), name: err?.name, code: code ?? err?.code });
};

let cfg: MediaPipeConfig | undefined;
let paused = false;
let resume: (() => void)[] = [];
let jobs = 0;
const aborts = new Map<number, AbortController>();

/* ─────────────── Analyses décodées (LRU) ─────────────── */

const analyses = new Map<string, FxAnalysis>();
async function analysisFor(id: string, bytes: Uint8Array | null): Promise<FxAnalysis | null> {
  let an = analyses.get(id);
  if (!an && bytes) {
    an = await loadAnalysis(bytes);
    if (an.id !== id) analyses.set(an.id, an);
  }
  if (!an) return null;
  analyses.delete(id);
  analyses.set(id, an);
  while (analyses.size > 6) analyses.delete(analyses.keys().next().value as string);
  return an;
}

/* ─────────────── Masques vivants (le plus récent gagne) ─────────────── */

let liveSeg: Promise<MpSegTask | null> | null = null;
let liveSegDelegate: "GPU" | "CPU" = "GPU";
let liveSegLoaded = false;
let segWaiting: { id: number; bitmap: ImageBitmap; delegate: "GPU" | "CPU" } | null = null;
let segBusy = false;

function liveSegmenter(delegate: "GPU" | "CPU"): Promise<MpSegTask | null> {
  // Processeur forcé depuis (plantage du GPU) : un segmenteur CPU neuf. L'ancien n'est pas fermé ici
  // (il peut servir la requête en cours) ; il part avec le Worker, arrêté après 20 s sans travail.
  if (liveSeg && delegate === "CPU" && liveSegDelegate === "GPU") liveSeg = null;
  if (!liveSeg) {
    liveSegLoaded = false;
    liveSegDelegate = delegate;
    const p: Promise<MpSegTask | null> = createImageSegmenter(cfg, delegate).catch(() => null).then((s) => { if (liveSeg === p) liveSegLoaded = true; return s; });
    liveSeg = p;
  }
  return liveSeg;
}

/** Réveille les analyses en pause (une requête de masque à servir, ou la fin de la pause). */
function wakePaused(): void {
  const r = resume;
  resume = [];
  for (const fn of r) fn();
}

async function drainSegment(): Promise<void> {
  if (segBusy) return;
  segBusy = true;
  try {
    while (segWaiting) {
      const req = segWaiting;
      segWaiting = null;
      try {
        const seg = await liveSegmenter(req.delegate);
        // Sans segmenteur : une erreur (le client passe au fil principal). Un segmenteur qui ne rend
        // aucun masque pour cette image répond null, ce n'est pas un échec du Worker.
        if (!seg) { fail(req.id, new Error("Live segmentation isn't available in the retouch worker."), "no-segmenter"); continue; }
        const r = segmentLive(seg, req.bitmap);
        post({ id: req.id, type: "ok", value: r }, r ? [r.data.buffer] : []);
      } catch (e) {
        fail(req.id, e);
      } finally {
        try { req.bitmap.close(); } catch { /* déjà fermé */ }
      }
    }
  } finally {
    segBusy = false;
  }
}

/* ─────────────── Analyse ─────────────── */

class MpInitError extends Error {
  readonly code = "mp-init";
  constructor(cause: unknown) {
    super(`The retouch models couldn't start here: ${(cause as Error)?.message ?? cause}`);
    this.name = "MpInitError";
  }
}

const acks = new Map<number, () => void>();
const GPU_ACK_TIMEOUT_MS = 2_000;

/** Annonce le travail GPU d'une analyse et attend que le fil principal ait posé son marqueur
 *  (2 s au plus : un fil principal très occupé ne bloque pas l'analyse). */
function gpuStart(id: number): Promise<void> {
  return new Promise<void>((res) => {
    const done = (): void => { clearTimeout(t); acks.delete(id); res(); };
    const t = setTimeout(done, GPU_ACK_TIMEOUT_MS);
    acks.set(id, done);
    post({ id, type: "gpu-start" });
  });
}

async function runAnalyze(msg: Extract<ToWorker, { op: "analyze" }>): Promise<void> {
  const ctl = new AbortController();
  aborts.set(msg.id, ctl);
  jobs++;
  let first = true;
  const deps: JobDeps = {
    tasks: async (level, still) => {
      try { return await createTasks(level, cfg, { still, delegate: msg.opts.delegate, onGpuStart: () => gpuStart(msg.id) }); } catch (e) { throw new MpInitError(e); }
    },
    canvas: (w, h) => new OffscreenCanvas(w, h),
    onFirstFrame: () => { if (first) { first = false; post({ id: msg.id, type: "first-frame" }); } },
    between: async () => {
      // Masques vivants entre deux images (le modèle se charge à côté, sans bloquer l'analyse) ;
      // pause pendant la lecture (iPhone) : une requête arrivée pendant la pause la réveille et
      // est servie aussitôt (l'analyse est arrêtée entre deux images).
      if (segWaiting) { if (liveSegLoaded) await drainSegment(); else void liveSegmenter(segWaiting.delegate); }
      while (paused && !ctl.signal.aborted) {
        await new Promise<void>((r) => resume.push(r));
        if (segWaiting && liveSegLoaded && !ctl.signal.aborted) await drainSegment();
      }
    },
    mediapipe: cfg,
    log: (event, data) => post({ id: msg.id, type: "log", event, data }),
  };
  try {
    const bytes = await analyzeSource(msg.src, {
      level: msg.opts.level, ranges: msg.opts.ranges, createdAt: msg.opts.createdAt, delegate: msg.opts.delegate, signal: ctl.signal,
      onProgress: (p, stage) => post({ id: msg.id, type: "progress", p, stage }),
    }, deps);
    post({ id: msg.id, type: "ok", value: bytes }, [bytes.buffer]);
  } catch (e) {
    fail(msg.id, e);
  } finally {
    aborts.delete(msg.id);
    jobs--;
    if (segWaiting) void drainSegment();
  }
}

/* ─────────────── Messages ─────────────── */

scope.addEventListener("message", (ev) => {
  const m = ev.data;
  switch (m.op) {
    case "config":
      cfg = m.cfg;
      break;
    case "analyze":
      void runAnalyze(m);
      break;
    case "segment": {
      // Le plus récent gagne : la requête précédente non servie est « dépassée » (ce n'est pas un
      // segmenteur absent, qui répond null).
      if (segWaiting) {
        fail(segWaiting.id, new Error("A newer live-mask request replaced this one."), "superseded");
        try { segWaiting.bitmap.close(); } catch { /* déjà fermé */ }
      }
      segWaiting = { id: m.id, bitmap: m.bitmap, delegate: m.delegate ?? "GPU" };
      // Hors analyse, servi tout de suite ; pendant une analyse, entre deux images ; analyse en
      // pause : elle est réveillée pour la servir (le modèle, s'il charge encore, la réveille ensuite).
      if (!jobs) void drainSegment();
      else if (paused) {
        if (liveSegLoaded) wakePaused();
        else void liveSegmenter(segWaiting.delegate).then(() => { if (paused) wakePaused(); });
      }
      break;
    }
    case "plan":
      void (async () => {
        const ctl = new AbortController();
        aborts.set(m.id, ctl);
        try {
          const an = await analysisFor(m.analysisId, m.bytes);
          if (!an) { fail(m.id, new Error("The analysis isn't loaded in the worker."), "need-bytes"); return; }
          // Rend la main par une tâche toutes les ~20 ms : l'abandon, les masques et les échantillons passent.
          const plan = await computePlan(an, m.fx, { signal: ctl.signal, yieldMs: 20 });
          const tr: Transferable[] = [plan.gains.body.buffer, plan.gains.rows.buffer, plan.gains.face.buffer, plan.gains.composite.buffer];
          if (plan.stab) tr.push(plan.stab.dx.buffer, plan.stab.dy.buffer, plan.stab.dth.buffer, plan.stab.cx.buffer, plan.stab.cy.buffer);
          post({ id: m.id, type: "ok", value: plan }, uniqueBuffers(tr));
        } catch (e) {
          fail(m.id, e);
        } finally {
          aborts.delete(m.id);
        }
      })();
      break;
    case "sample":
      void (async () => {
        try {
          const an = await analysisFor(m.analysisId, m.bytes);
          if (!an) { fail(m.id, new Error("The analysis isn't loaded in the worker."), "need-bytes"); return; }
          const s = buildSample(an, m.k, m.fx, m.gains);
          const tr: Transferable[] = [];
          if (s.field) tr.push(s.field.buffer);
          if (s.row) tr.push(s.row.buffer);
          post({ id: m.id, type: "ok", value: s }, uniqueBuffers(tr));
        } catch (e) {
          fail(m.id, e);
        }
      })();
      break;
    case "pause":
      paused = m.on;
      if (!paused) wakePaused();
      break;
    case "abort": {
      aborts.get(m.id)?.abort();
      // Un travail en pause doit voir son abandon.
      if (paused) wakePaused();
      break;
    }
    case "gpu-ack":
      acks.get(m.id)?.();
      break;
  }
});

/** Tampons transférables uniques (un même ArrayBuffer ne se transfère qu'une fois). */
function uniqueBuffers(list: Transferable[]): Transferable[] {
  return [...new Set(list)].filter((b) => (b as ArrayBuffer).byteLength !== undefined && (b as ArrayBuffer).byteLength > 0);
}
