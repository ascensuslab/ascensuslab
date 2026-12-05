// Retouch (fx) — moteur de rendu (cœur) : createFxEngine (spec §2, §10, §16).
//
// Le moteur « cœur » rend, planifie et gère les LUT ; il n'analyse pas (analyzer = masks =
// null) : c'est celui de l'aperçu Claude et de tout outil qui reçoit des analyses toutes
// faites. fx/full.ts y ajoute l'analyseur, les masques vivants et le Worker par défaut.
//
// render(req) est SYNCHRONE et ne lève jamais pour une condition d'exécution : il renvoie
// {ok: false, reason} (neutral, not-ready, context-lost, unsupported, tainted) ; le pont
// (fx-bridge.ts) traduit ces raisons en erreurs d'export. Le canvas rendu ne vaut que
// jusqu'au rendu suivant (render.ts le dessine aussitôt ; une transition appelle deux fois
// de suite). Même requête que la précédente et rien rendu entre-temps : le même canvas est
// rendu sans recalcul (rAF à 60-120 Hz sur une vidéo à 30 i/s) ; jamais pour une <video> en
// cours de seek (elle montre encore l'image d'avant sous le frameTime demandé).
// Contexte perdu PENDANT un rendu (les appels GL deviennent muets) : vérifié après le
// pipeline, « context-lost » plutôt qu'un canvas vide pris pour une image (l'export la refait).
// Géométrie : frameTime recalé sur les images de l'analyse (snapFrame), échantillons k0/k1,
// produits (champ + lignes, gains du plan ou instantanés) calculés ici au besoin, envoyés en
// demi-flottants CPU. Plans : dans le Worker du moteur complet s'il existe, sinon ici par
// tranches (computePlan cède la main tous les 8 échantillons).
// Aucun accès au DOM ni au GPU à l'import.

import {
  FIELD_RES_V, ROW_N, stableStringify,
  type Affine2x3, type AnalysisStage, type AnalyzeOptions, type ClipFx, type FxAnalysis, type FxAnalyzer, type FxCaps, type FxClipPlan,
  type FxEngine, type FxEngineOptions, type FxEngineStatus, type FxLutData, type FxLutHandle, type FxRenderOutcome, type FxRenderRequest,
  type FxWarning, type FxWorkerClient, type LiveMaskProvider, type NRect, type PxRect, type SampleProducts,
} from "./types";
import { readFx } from "./schema/normalize";
import { fxActive, fxNeeds } from "./schema/needs";
import { computePlan, faceMedianV, planKey, stabMatrix } from "./warp";
import { loadAnalysis as loadSidecar } from "./sidecar/track";
import { FxGlContext } from "./gpu/context";
import { TargetPool } from "./gpu/targets";
import { SourceUploader, sourceSize, unsettledVideo } from "./gpu/upload";
import { SampleStore } from "./gpu/samples";
import { createKit, missingPasses, runPipeline, type GpuKit, type PipelineJob } from "./gpu/pipeline";
import { packUniforms } from "./gpu/uniforms";
import { featureGeometry } from "./gpu/features";
import { grainTile } from "./gpu/grain-tile";
import { toHalfArray } from "./gpu/half";
import { decodeFxl, encodeFxl, lutId } from "./gpu/lut";
import { fnv1aBytes, fxTraceEnabled, fxTraceRecord } from "./debug/trace";

const FULL: NRect = { x: 0, y: 0, w: 1, h: 1 };
const IDENT_AFFINE: Affine2x3 = [1, 0, 0, 1, 0, 0];
const ANALYSES_KEPT = 12;
const PLANS_KEPT = 32;

/** Ce que le moteur complet (fx/full.ts) branche sur le cœur. */
export interface EngineExtensions {
  worker?: FxWorkerClient | null;
  analyzer?: FxAnalyzer | null;
  /** Fabrique des masques vivants (reçoit l'indice « lecture en cours » déduit des rendus). */
  masks?: ((hints: { isPlaying: () => boolean }) => LiveMaskProvider | null) | null;
  analyzeMedia?: (engine: FxEngine) => NonNullable<FxEngine["analyzeMedia"]>;
  onDispose?: () => void;
}

const now = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

function abortError(): Error {
  const e = new Error("The operation was aborted.");
  e.name = "AbortError";
  return e;
}

/** Map à éviction de la plus ancienne. */
function lruSet<K, V>(m: Map<K, V>, k: K, v: V, cap: number): void {
  if (m.has(k)) m.delete(k);
  m.set(k, v);
  while (m.size > cap) m.delete(m.keys().next().value as K);
}

/** frameTime recalé sur la dernière image stockée ≤ t + 1e-3 (règle de ForwardReader.prepare). */
export function snapFrameTime(an: FxAnalysis | null, t: number): number {
  if (!an || !Number.isFinite(t)) return t;
  const s = an.snapFrame(t);
  return Number.isFinite(s) && s <= t + 1e-3 && t - s < 0.5 ? s : t;
}

interface LutEntry { data: FxLutData; tex: WebGLTexture | null; epoch: number }
interface TexEntry { tex: WebGLTexture; epoch: number; version?: number; w?: number; h?: number }

class FxEngineImpl implements FxEngine {
  private st: FxEngineStatus = "idle";
  private ctx: FxGlContext;
  private kit: GpuKit | null = null;
  private kitEpoch = -1;
  private uploader: SourceUploader | null = null;
  private samples: SampleStore;
  private subs = new Set<() => void>();
  private analyses = new Map<string, { an: FxAnalysis; bytes: Uint8Array | null }>();
  private planCache = new Map<string, FxClipPlan>();
  /** Plans en cours : abandonnés quand plus personne ne les attend (un appelant sans signal les garde). */
  private planJobs = new Map<string, { p: Promise<FxClipPlan>; ctl: AbortController; users: number; kept: boolean }>();
  private lutStore = new Map<string, LutEntry>();
  private lutJobs = new Map<string, Promise<FxLutHandle | null>>();
  private maskTex = new Map<string, TexEntry>();
  private curveTex = new Map<string, TexEntry>();
  private grainTex: TexEntry | null = null;
  private faceMedian = new Map<string, number>();
  private readyJob: Promise<boolean> | null = null;
  private last: { sig: string; source: unknown; serial: number; outcome: FxRenderOutcome } | null = null;
  private serial = 0;
  private frameNo = 0;
  private lastPreview = { key: "", ft: NaN, at: -1e9 };
  private loggedSpaces = new Set<string>();
  private disposed = false;
  readonly analyzer: FxAnalyzer | null;
  readonly masks: LiveMaskProvider | null;
  analyzeMedia?: FxEngine["analyzeMedia"];

  constructor(private o: FxEngineOptions, private ext: EngineExtensions) {
    this.ctx = new FxGlContext({
      canvas: o.canvas,
      touch: o.touch,
      maxGpuBytes: o.maxGpuBytes,
      log: o.log,
      onLost: () => this.onLost(),
      onRestored: () => this.onRestored(),
      onUnsupported: () => this.setStatus("unsupported"),
    });
    const worker = ext.worker ?? null;
    this.samples = new SampleStore({ worker, bytesOf: (id) => this.analyses.get(id)?.bytes ?? null, budget: this.ctx.budget, log: o.log });
    this.analyzer = ext.analyzer ?? null;
    this.masks = ext.masks ? ext.masks({ isPlaying: () => this.playingHint() }) : null;
    if (ext.analyzeMedia) this.analyzeMedia = ext.analyzeMedia(this);
  }

  get status(): FxEngineStatus {
    return this.st;
  }

  private setStatus(s: FxEngineStatus): void {
    if (this.st === s) return;
    this.st = s;
    this.o.log?.("fx:status", { status: s });
    try { this.o.onStatus?.(s); } catch { /* rappel de l'hôte */ }
    this.emit();
  }

  private emit(): void {
    for (const fn of [...this.subs]) { try { fn(); } catch { /* abonné */ } }
  }

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => { this.subs.delete(fn); };
  }

  /** Lecture en cours ? (déduit des rendus d'aperçu : un frameTime qui avance depuis < 250 ms). */
  private playingHint(): boolean {
    return now() - this.lastPreview.at < 250;
  }

  /* ─────────────── Contexte, programmes ─────────────── */

  private ensureKit(): GpuKit | null {
    if (this.disposed) return null;
    const info = this.ctx.get();
    if (!info) {
      if (this.ctx.state === "unsupported") this.setStatus("unsupported");
      return null;
    }
    if (this.kit && this.kitEpoch === info.epoch) return this.kit;
    const pool = new TargetPool(info.gl, this.ctx.budget);
    this.kit = createKit(info.gl, pool, info.parallel);
    this.kitEpoch = info.epoch;
    this.uploader = new SourceUploader(info.gl, this.ctx.budget);
    this.dropGlCaches();
    this.setStatus("compiling");
    return this.kit;
  }

  /** Fin de la compilation : true (prêt), false (unsupported) ou « lost » (contexte perdu
   *  pendant la liaison : rien n'est conclu, on attend son retour). */
  private finishCompile(kit: GpuKit): boolean | "lost" {
    if (kit.progs.done()) return this.st === "ready";
    const res = kit.progs.finish();
    // isLost() d'abord : il annonce la perte tout de suite (statut « lost ») si l'évènement tarde.
    if (this.ctx.isLost() || res.lost) return "lost";
    for (const e of res.errors) this.o.log?.("fx:shader-error", { error: e });
    if (!res.ok) {
      this.setStatus("unsupported");
      return false;
    }
    kit.disabled = new Set(res.disabled);
    this.setStatus("ready");
    return true;
  }

  ready(): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    if (this.st === "ready" && this.kit && this.kitEpoch === this.ctx.info?.epoch) return Promise.resolve(true);
    if (this.readyJob) return this.readyJob;
    const wait = (ms: number): Promise<void> => new Promise<void>((r) => setTimeout(r, ms));
    const job = (async (): Promise<boolean> => {
      for (;;) {
        if (this.disposed) return false;
        // Perte pas encore annoncée par l'évènement : constatée ici, on attend le retour.
        if (this.ctx.isLost()) { await wait(100); continue; }
        const kit = this.ensureKit();
        if (!kit) {
          if (this.ctx.state === "lost") { await wait(100); continue; }
          return false;
        }
        if (kit.progs.done()) return this.st === "ready";
        if (kit.progs.poll()) {
          const done = this.finishCompile(kit);
          if (done === "lost") { await wait(100); continue; }
          return done;
        }
        await wait(16);
      }
    })();
    this.readyJob = job;
    void job.finally(() => { if (this.readyJob === job) this.readyJob = null; });
    return job;
  }

  caps(): FxCaps {
    const info = this.disposed ? null : this.ctx.get();
    return {
      webgl2: !!info,
      tier: info?.colorBufferFloat ? "16f" : "8",
      offscreen: !!info?.offscreen,
      maxTexture: info?.maxTexture ?? 0,
      parallelCompile: !!info?.parallel,
      disabled: this.kit ? [...this.kit.disabled] : [],
    };
  }

  private onLost(): void {
    this.kit = null;
    this.uploader = null;
    this.dropGlCaches();
    this.setStatus("lost");
  }

  private onRestored(): void {
    this.kit = null;
    void this.ready().then((ok) => { if (ok) this.emit(); });
  }

  private dropGlCaches(): void {
    this.samples.forgetGl();
    this.maskTex.clear();
    this.curveTex.clear();
    this.grainTex = null;
    for (const e of this.lutStore.values()) e.tex = null;
    this.last = null;
  }

  /* ─────────────── Analyses et plans ─────────────── */

  async loadAnalysis(bytes: Uint8Array | ArrayBuffer): Promise<FxAnalysis> {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const an = await loadSidecar(b);
    lruSet(this.analyses, an.id, { an, bytes: b }, ANALYSES_KEPT);
    return an;
  }

  /** Une analyse venue d'ailleurs (cache du pont) : la retenir pour le Worker sans ses octets. */
  private remember(an: FxAnalysis): void {
    if (!this.analyses.has(an.id)) lruSet(this.analyses, an.id, { an, bytes: null }, ANALYSES_KEPT);
  }

  readonly plans = {
    peek: (an: FxAnalysis, fx: ClipFx): FxClipPlan | null => {
      const key = planKey(an, readFx({ fx }) ?? {});
      const p = this.planCache.get(key);
      return p ?? null;
    },
    ensure: (an: FxAnalysis, fx: ClipFx, signal?: AbortSignal): Promise<FxClipPlan> => {
      const c = readFx({ fx }) ?? {};
      const key = planKey(an, c);
      const hit = this.planCache.get(key);
      if (hit) return Promise.resolve(hit);
      if (signal?.aborted) return Promise.reject(signal.reason ?? abortError());
      this.remember(an);
      let job = this.planJobs.get(key);
      // Un plan abandonné qui finit de s'arrêter n'est pas rejoint : un neuf est lancé.
      if (job && job.ctl.signal.aborted) job = undefined;
      if (!job) {
        const ctl = new AbortController();
        const p = (async (): Promise<FxClipPlan> => {
          const worker = this.ext.worker && this.ext.worker.available ? this.ext.worker : null;
          const bytes = this.analyses.get(an.id)?.bytes ?? null;
          let plan: FxClipPlan | null = null;
          if (worker && bytes) {
            try { plan = await worker.plan(an.id, bytes, c, ctl.signal); } catch (e) {
              if (ctl.signal.aborted) throw abortError();
              this.o.log?.("fx:plan-worker-failed", { error: String(e) });
            }
          }
          if (!plan) plan = await computePlan(an, c, { yieldEvery: 8, signal: ctl.signal });
          lruSet(this.planCache, key, plan, PLANS_KEPT);
          this.last = null;
          this.emit();
          return plan;
        })();
        const j = { p, ctl, users: 0, kept: false };
        job = j;
        this.planJobs.set(key, j);
        const done = (): void => { if (this.planJobs.get(key) === j) this.planJobs.delete(key); };
        void p.then(done, done);
      }
      const j = job;
      if (!signal) { j.kept = true; return j.p; }
      j.users++;
      return new Promise<FxClipPlan>((res, rej) => {
        let settled = false;
        const onAbort = (): void => {
          if (settled) return;
          settled = true;
          if (--j.users <= 0 && !j.kept) j.ctl.abort();
          rej(signal.reason ?? abortError());
        };
        signal.addEventListener("abort", onAbort, { once: true });
        j.p.then((v) => { if (settled) return; settled = true; signal.removeEventListener("abort", onAbort); res(v); },
          (e) => { if (settled) return; settled = true; signal.removeEventListener("abort", onAbort); rej(e); });
      });
    },
  };

  /* ─────────────── LUT ─────────────── */

  readonly luts = {
    get: (id: string): FxLutHandle | null => {
      const e = this.lutStore.get(id);
      return e ? { id, size: e.data.size } : null;
    },
    add: async (data: FxLutData | Uint8Array): Promise<FxLutHandle> => {
      const d = data instanceof Uint8Array ? decodeFxl(data) : data;
      const bytes = data instanceof Uint8Array ? data : encodeFxl(d);
      const id = await lutId(bytes);
      if (!this.lutStore.has(id)) this.lutStore.set(id, { data: d, tex: null, epoch: -1 });
      this.last = null;
      this.emit();
      return { id, size: d.size };
    },
    ensure: (id: string, fetchBytes: () => Promise<Uint8Array | null>): Promise<FxLutHandle | null> => {
      const have = this.luts.get(id);
      if (have) return Promise.resolve(have);
      let job = this.lutJobs.get(id);
      if (!job) {
        job = (async (): Promise<FxLutHandle | null> => {
          try {
            const bytes = await fetchBytes();
            if (!bytes) return null;
            const d = decodeFxl(bytes);
            const got = await lutId(bytes);
            if (got !== id) { this.o.log?.("fx:lut-id-mismatch", { id, got }); return null; }
            this.lutStore.set(id, { data: d, tex: null, epoch: -1 });
            this.last = null;
            this.emit();
            return { id, size: d.size };
          } catch (e) {
            this.o.log?.("fx:lut-failed", { id, error: String(e) });
            return null;
          }
        })();
        this.lutJobs.set(id, job);
        void job.finally(() => this.lutJobs.delete(id));
      }
      return job;
    },
  };

  /* ─────────────── Préparation (export) ─────────────── */

  async prefetch(an: FxAnalysis, fx: ClipFx, plan: FxClipPlan | null, frameTime: number, ahead = 15): Promise<void> {
    const c = readFx({ fx });
    if (!c || !fxNeeds(c).geometry) return;
    this.remember(an);
    const ref = an.sampleAt(snapFrameTime(an, frameTime));
    if (!ref) return;
    const fps = an.header.media.fps > 0 ? an.header.media.fps : 30;
    const rate = an.header.rate > 0 ? an.header.rate : fps;
    const k1 = ref.k0 + Math.ceil((Math.max(0, ahead) * rate) / fps) + 1;
    await this.samples.prefetch(an, c, plan, ref.k0, k1);
  }

  /* ─────────────── Rendu ─────────────── */

  render(req: FxRenderRequest): FxRenderOutcome {
    const warnings = new Set<FxWarning>();
    try {
      return this.renderInner(req, warnings);
    } catch (e) {
      this.o.log?.("fx:render-error", { error: String(e && (e as Error).stack ? (e as Error).stack : e) });
      this.last = null;
      const lost = this.ctx.isLost();
      return { ok: false, reason: lost ? "context-lost" : "not-ready", warnings: [...warnings] };
    }
  }

  private renderInner(req: FxRenderRequest, warnings: Set<FxWarning>): FxRenderOutcome {
    const fail = (reason: "neutral" | "not-ready" | "context-lost" | "unsupported" | "tainted"): FxRenderOutcome => ({ ok: false, reason, warnings: [...warnings] });
    if (this.disposed) return fail("not-ready");
    const fx = readFx({ fx: req.fx });
    if (!fx || !fxActive(fx)) return fail("neutral");
    if (this.ctx.state === "unsupported" || this.st === "unsupported") return fail("unsupported");
    if (this.ctx.isLost()) return fail("context-lost");
    const kit = this.ensureKit();
    if (!kit) return fail(this.ctx.state === "lost" ? "context-lost" : "unsupported");
    if (!kit.progs.done()) {
      if (req.mode === "export" || kit.progs.poll()) {
        const done = this.finishCompile(kit);
        if (done === "lost") return fail("context-lost");
        if (!done) return fail("unsupported");
      } else {
        void this.ready();
        return fail("not-ready");
      }
    }
    const info = this.ctx.info!;
    const gl = info.gl;

    // Taille de traitement (au plus la taille maximale du canvas, proportions gardées).
    let outW = Math.max(1, Math.round(req.out.w)), outH = Math.max(1, Math.round(req.out.h));
    const cap = info.maxSize / Math.max(outW, outH);
    if (cap < 1) { outW = Math.max(1, Math.floor(outW * cap)); outH = Math.max(1, Math.floor(outH * cap)); }
    const fmt = info.colorBufferFloat && !(this.o.touch && Math.max(outW, outH) > 2048) ? "rgba16f" : "rgba8";

    const an = req.analysis;
    const still = !!req.still;
    const needs = fxNeeds(fx, { still });
    const ft = snapFrameTime(an, req.frameTime);
    const region = req.region && req.region.w > 0 && req.region.h > 0 ? req.region : FULL;
    if (req.mode === "preview") {
      if (req.key !== this.lastPreview.key || ft !== this.lastPreview.ft) {
        if (req.key === this.lastPreview.key && Number.isFinite(this.lastPreview.ft)) this.lastPreview.at = now();
        this.lastPreview.key = req.key;
        this.lastPreview.ft = ft;
      }
    }

    // Plan : seulement s'il correspond à ces réglages et à cette analyse.
    let plan: FxClipPlan | null = req.plan ?? null;
    if (plan && (!an || plan.key !== planKey(an, fx))) plan = null;
    if (an) this.remember(an);

    // Géométrie : échantillons encadrants, produits (gains compris).
    let ref: { k0: number; k1: number; a: number } | null = null;
    let p0: SampleProducts | null = null, p1: SampleProducts | null = null;
    if (needs.level && !an) warnings.add("analysis-missing");
    if (an && needs.level === "body" && an.level !== "body") warnings.add("analysis-missing");
    if (needs.geometry && an) {
      const r = an.sampleAt(ft);
      if (!r) warnings.add("analysis-missing");
      else {
        ref = r;
        if (!plan) warnings.add("plan-pending");
        p0 = this.samples.get(an, r.k0, fx, plan);
        p1 = r.k1 !== r.k0 && r.a > 0 ? this.samples.get(an, r.k1, fx, plan) : p0;
      }
    }
    // Stabilisation : seulement avec le plan (chemin lissé sur tout le média).
    let stab: Float32Array = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    let zoom = 1;
    if (needs.stabilize && an) {
      if (!plan) warnings.add("plan-pending");
      else if (plan.stab) { stab = stabMatrix(plan, an, ft, region); zoom = plan.stab.zoom || 1; }
    }
    // Masque vivant, LUT, traits du visage.
    if (needs.liveMask && !req.mask) warnings.add("mask-missing");
    const lutWant = fx.lut && (fx.lut.intensity ?? 100) > 0 ? fx.lut.id : null;
    const lutEntry = lutWant && req.lut && req.lut.id === lutWant ? this.lutStore.get(lutWant) ?? null : null;
    if (lutWant && !lutEntry) warnings.add("lut-missing");
    let geo: ReturnType<typeof featureGeometry> = null;
    const face = an ? an.faceAt(ft) : null;
    if (needs.features) {
      if (!an) warnings.add("features-missing");
      else if (face && face.gate > 0.05) geo = featureGeometry(face, an.header.space);
    }
    // Hauteur du visage en px de sortie (rayons de la peau) : celle de l'image, sinon la médiane du média.
    let faceHV = 0;
    if (an && needs.features) {
      if (face && face.gate > 0.3 && face.faceH > 0) faceHV = face.faceH;
      else faceHV = this.medianFace(an);
    }
    const Hv = an ? an.header.space.H : 1;
    const faceHOut = faceHV > 0 ? (faceHV / Hv) * (outH / region.h) * zoom : null;
    const U = packUniforms(fx, { out: { w: outW, h: outH }, frame: { w: req.frame.w, h: req.frame.h, toFrame: req.frame.toFrame ?? IDENT_AFFINE }, timelineTime: req.timelineTime, faceHOut });
    if (missingPasses(kit, U).length) warnings.add("pass-disabled");

    // Même sortie que l'appel précédent, rien rendu depuis : même canvas.
    const sig = [
      req.key, req.mode, ft, stableStringify(fx), req.mask ? `${req.mask.version}:${req.mask.t}` : "-", outW, outH, U.fi,
      U.leak.on ? req.timelineTime : "", an?.id ?? "-", plan?.key ?? "-", lutEntry ? lutWant : "-",
      `${region.x},${region.y},${region.w},${region.h}`, `${req.srcRect.x},${req.srcRect.y},${req.srcRect.w},${req.srcRect.h}`,
      `${req.sourceCrop.sx},${req.sourceCrop.sy},${req.sourceCrop.sw},${req.sourceCrop.sh}`,
      `${req.frame.w}x${req.frame.h}:${(req.frame.toFrame ?? IDENT_AFFINE).join(",")}`, still ? 1 : 0, info.epoch, fmt,
    ].join("|");
    const mutableSrc = (typeof HTMLCanvasElement !== "undefined" && req.source instanceof HTMLCanvasElement) || (typeof OffscreenCanvas !== "undefined" && req.source instanceof OffscreenCanvas);
    // <video> en seek : currentTime vaut déjà la cible mais l'élément montre l'image d'avant ;
    // ce rendu-là n'est ni repris ni gardé (« seeked » redemande le même frameTime).
    const unsettled = unsettledVideo(req.source);
    if (!unsettled && this.last && this.last.serial === this.serial && this.last.sig === sig && this.last.source === req.source && !mutableSrc) {
      return this.last.outcome;
    }

    // Export : espace colorimétrique des VideoFrame consigné une fois par calque (documentation HDR, §10.2).
    if (req.mode === "export" && typeof VideoFrame !== "undefined" && req.source instanceof VideoFrame && !this.loggedSpaces.has(req.key)) {
      this.loggedSpaces.add(req.key);
      const cs = req.source.colorSpace;
      this.o.log?.("fx:videoframe-colorspace", { key: req.key, primaries: cs?.primaries ?? null, transfer: cs?.transfer ?? null, matrix: cs?.matrix ?? null, fullRange: cs?.fullRange ?? null });
    }

    // P0 — envoi de la source.
    this.frameNo = this.ctx.budget.tick();
    kit.pool.begin(this.frameNo);
    const up = this.uploader!.upload({
      key: req.key, source: req.source, sourceCrop: req.sourceCrop, srcRect: req.srcRect ?? FULL, region, out: { w: outW, h: outH },
      zoom, frameTime: ft, maxTexture: info.maxTexture, epoch: info.epoch, frame: this.frameNo,
      wantMips: (tw, th, tr) => {
        const foot = Math.max((region.w * tw) / tr.w / outW, (region.h * th) / tr.h / outH) / zoom;
        const ref1080 = Math.max(1, Math.min(tw / tr.w, th / tr.h) / 1080);
        return foot > 1.35 || (U.warp.denoise > 0 && ref1080 > 1);
      },
    });
    if (!up.ok) return fail(up.reason);
    const src = up.src;
    const foot = Math.max((region.w * src.texW) / src.texRect.w / outW, (region.h * src.texH) / src.texRect.h / outH) / zoom;
    const refTexel = Math.max(1, Math.min(src.texW / src.texRect.w, src.texH / src.texRect.h) / 1080);

    // Produits → textures (demi-flottants CPU).
    let field0: WebGLTexture | null = null, field1: WebGLTexture | null = null, row0: WebGLTexture | null = null, row1: WebGLTexture | null = null;
    let fieldT: [number, number, number, number] = [1, 1, 0, 0];
    let h0 = 0, h1 = 0;
    if (p0 && an) {
      const t0 = this.samples.textures(gl, p0, info.epoch);
      const t1 = p1 && p1 !== p0 ? this.samples.textures(gl, p1, info.epoch) : t0;
      field0 = t0.field; row0 = t0.row; h0 = t0.hash;
      field1 = t1.field; row1 = t1.row; h1 = t1.hash;
      const W = an.header.space.W, H = an.header.space.H, cell = Math.max(W, H) / FIELD_RES_V;
      fieldT = [W / cell / p0.gw, H / cell / p0.gh, 0.5 / p0.gw, 0.5 / p0.gh];
    }

    const job: PipelineJob = {
      out: { w: outW, h: outH },
      glH: 0,
      fmt,
      src,
      region,
      stab,
      field0, field1, fieldT,
      row0, row1, rowT: [(ROW_N - 1) / ROW_N, 0.5 / ROW_N],
      mix: ref && ref.k1 !== ref.k0 ? ref.a : 0,
      foot,
      lodRef: Math.log2(refTexel),
      refTexel,
      mask: req.mask && needs.liveMask ? this.maskTexture(gl, req.key, req.mask, info.epoch) : null,
      atlas: geo ? { geo } : null,
      lut: lutEntry ? this.lutTexture(gl, lutWant!, lutEntry, info.epoch) : null,
      curves: U.curves ? this.curvesTexture(gl, fx, U.curves, info.epoch) : null,
      grain: U.grain.on ? this.grainTexture(gl, info.epoch) : null,
      grainRho: grainTile().rho1,
      U,
    };
    const size = this.ctx.ensureSize(outW, outH);
    job.glH = size.h;
    runPipeline(kit, job);
    // Perdu en cours de route : chaque appel GL a été muet et le canvas est vide.
    if (this.ctx.isLost()) { this.last = null; return fail("context-lost"); }
    this.serial++;
    this.ctx.budget.enforce();
    if (this.frameNo % 60 === 0) { kit.pool.sweep(); this.uploader?.sweep(this.frameNo); }

    if (fxTraceEnabled()) {
      let h = fnv1aBytes(new Uint8Array(new Float64Array([h0, h1, ref?.a ?? 0, p0?.gains.composite ?? 1]).buffer));
      h = fnv1aBytes(new TextEncoder().encode(`${p0?.gainsKey ?? ""}|${p1?.gainsKey ?? ""}`), h);
      fxTraceRecord({
        item: req.key, mode: req.mode, frameTime: ft, timelineTime: req.timelineTime,
        k0: ref?.k0 ?? -1, k1: ref?.k1 ?? -1, a: ref?.a ?? 0,
        productsHash: (h >>> 0).toString(16).padStart(8, "0"), planKey: plan?.key ?? null,
        stab: needs.stabilize && plan?.stab ? Array.from(stab, (x) => Math.round(x * 1e6) / 1e6) : null,
      });
    }
    const crop: PxRect = { sx: 0, sy: 0, sw: outW, sh: outH };
    const outcome: FxRenderOutcome = { ok: true, canvas: info.canvas, crop, warnings: [...warnings] };
    this.last = unsettled ? null : { sig, source: req.source, serial: this.serial, outcome };
    return outcome;
  }

  private medianFace(an: FxAnalysis): number {
    let v = this.faceMedian.get(an.id);
    if (v === undefined) {
      v = faceMedianV(an);
      lruSet(this.faceMedian, an.id, v, ANALYSES_KEPT);
    }
    return v;
  }

  /* ─────────────── Textures auxiliaires ─────────────── */

  private maskTexture(gl: WebGL2RenderingContext, key: string, m: { w: number; h: number; data: Uint8Array; version: number }, epoch: number): WebGLTexture | null {
    if (!(m.w > 0 && m.h > 0) || m.data.length < m.w * m.h * 4) return null;
    let e = this.maskTex.get(key);
    if (e && e.epoch === epoch && e.version === m.version && e.w === m.w && e.h === m.h) return e.tex;
    if (!e || e.epoch !== epoch) {
      e = { tex: gl.createTexture()!, epoch, version: -1, w: 0, h: 0 };
      lruSet(this.maskTex, key, e, 16);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, e.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (e.w === m.w && e.h === m.h) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, m.w, m.h, gl.RGBA, gl.UNSIGNED_BYTE, m.data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, m.w, m.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, m.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    e.version = m.version; e.w = m.w; e.h = m.h;
    const tex = e.tex;
    this.ctx.budget.track(`mask:${key}`, m.w * m.h * 4, () => { gl.deleteTexture(tex); if (this.maskTex.get(key)?.tex === tex) this.maskTex.delete(key); });
    return e.tex;
  }

  private lutTexture(gl: WebGL2RenderingContext, id: string, e: LutEntry, epoch: number): { tex: WebGLTexture; size: number; dmin: [number, number, number]; dmax: [number, number, number] } {
    if (!e.tex || e.epoch !== epoch) {
      const n = e.data.size;
      const tex = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_3D, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, n, n, n, 0, gl.RGB, gl.HALF_FLOAT, e.data.data);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      e.tex = tex;
      e.epoch = epoch;
      this.ctx.budget.track(`lut:${id}`, n * n * n * 6, () => { gl.deleteTexture(tex); if (e.tex === tex) e.tex = null; });
    } else this.ctx.budget.touch(`lut:${id}`);
    return { tex: e.tex, size: e.data.size, dmin: e.data.domainMin, dmax: e.data.domainMax };
  }

  private curvesTexture(gl: WebGL2RenderingContext, fx: ClipFx, table: Float32Array, epoch: number): WebGLTexture {
    const key = stableStringify(fx.color?.curves ?? null);
    const hit = this.curveTex.get(key);
    if (hit && hit.epoch === epoch) { this.ctx.budget.touch(`curves:${key}`); return hit.tex; }
    const tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, table.length / 4, 1, 0, gl.RGBA, gl.HALF_FLOAT, toHalfArray(table));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    const e: TexEntry = { tex, epoch };
    lruSet(this.curveTex, key, e, 6);
    this.ctx.budget.track(`curves:${key}`, (table.length / 4) * 8, () => { gl.deleteTexture(tex); if (this.curveTex.get(key)?.tex === tex) this.curveTex.delete(key); });
    return tex;
  }

  private grainTexture(gl: WebGL2RenderingContext, epoch: number): WebGLTexture {
    if (this.grainTex && this.grainTex.epoch === epoch) { this.ctx.budget.touch("grain"); return this.grainTex.tex; }
    const t = grainTile();
    const tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, t.size, t.size, 0, gl.RGBA, gl.HALF_FLOAT, t.half);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    this.grainTex = { tex, epoch };
    this.ctx.budget.track("grain", t.size * t.size * 8, () => { gl.deleteTexture(tex); if (this.grainTex?.tex === tex) this.grainTex = null; });
    return tex;
  }

  /* ─────────────── Raccourci D14 ─────────────── */

  renderFrame(source: CanvasImageSource, params: ClipFx, analysis: FxAnalysis | null, t: number, outW: number, outH: number, opts: Partial<FxRenderRequest> = {}): FxRenderOutcome {
    const sz = sourceSize(source);
    const fx = readFx({ fx: params }) ?? {};
    const lid = fx.lut?.id;
    return this.render({
      key: opts.key ?? "frame",
      mode: opts.mode ?? "preview",
      source,
      sourceCrop: opts.sourceCrop ?? { sx: 0, sy: 0, sw: sz.w, sh: sz.h },
      srcRect: opts.srcRect ?? FULL,
      region: opts.region ?? FULL,
      mediaSize: opts.mediaSize ?? { w: sz.w, h: sz.h },
      out: opts.out ?? { w: outW, h: outH },
      frame: opts.frame ?? { w: outW, h: outH, toFrame: IDENT_AFFINE },
      fx: params,
      analysis,
      plan: opts.plan !== undefined ? opts.plan : analysis ? this.plans.peek(analysis, params) : null,
      frameTime: opts.frameTime ?? t,
      timelineTime: opts.timelineTime ?? t,
      mask: opts.mask ?? null,
      lut: opts.lut !== undefined ? opts.lut : lid ? this.luts.get(lid) : null,
      still: opts.still ?? false,
    });
  }

  /* ─────────────── Mémoire ─────────────── */

  trim(): void {
    this.uploader?.dropWhere(() => true);
    this.kit?.pool.trim();
    for (const k of [...this.maskTex.keys()]) this.ctx.budget.drop(`mask:${k}`);
    this.maskTex.clear();
    this.ctx.shrink();
    this.last = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try { this.ext.onDispose?.(); } catch { /* rien */ }
    try { this.analyzer?.dispose(); } catch { /* rien */ }
    try { this.kit?.progs.dispose(); } catch { /* rien */ }
    this.ctx.dispose();
    this.kit = null;
    this.uploader = null;
    this.samples.clear();
    for (const j of this.planJobs.values()) j.ctl.abort();
    this.planJobs.clear();
    this.planCache.clear();
    this.lutStore.clear();
    this.analyses.clear();
    this.subs.clear();
    this.last = null;
    this.st = "idle";
  }
}

/** Moteur interne avec extensions (fx/full.ts). */
export function createFxEngineWith(o: FxEngineOptions = {}, ext: EngineExtensions = {}): FxEngine {
  return new FxEngineImpl(o, ext);
}

/** Moteur « cœur » : rendu, plans, LUT ; sans analyse (analyzer = masks = null). */
export function createFxEngine(o: FxEngineOptions = {}): FxEngine {
  return new FxEngineImpl({ ...o, workerFactory: null }, {});
}

export type { AnalysisStage, AnalyzeOptions };
