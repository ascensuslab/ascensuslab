// Tests du pont Retouch (fx-bridge.ts, spec §12.4) avec un moteur, un hôte et un stockage
// factices (le vrai cache des analyses, en mémoire : pas d'IndexedDB dans Node).
//   - « Hold to compare » et un fx neutre rendent null (rendu classique) ;
//   - couverture (média entier, enveloppe ± 3 s, trop long) et choix du niveau ;
//   - file d'analyse et états stables ; échelle adaptative de l'aperçu ;
//   - export : poids de la préparation, préparation, correspondance des raisons
//     (FxRetryableError / FxFatalError, messages à majuscule), abandon après 3 reprises,
//     undefined sans fx actif.
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/*.test.ts
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { type MediaLayer, frameAt, mediaLayersOf } from "../evaluate";
import { type MediaRef, type Project, newProject } from "../model";
import * as ops from "../ops";
import type { LayerFxRequest } from "../render";
import {
  FX_END_TOLERANCE_S, FX_MSG, MASK_WARM_STAGE_MS, __resetFxBridgeForTests, fxPartialBody, analyzerRanges, exportFx, fxCoverage, fxExportOutcome, fxFailureReason, fxMediaStatus,
  fxCancelAnalysis, fxClipTooLong, fxEnsureAnalysis, fxMediaUses, fxRetryAnalysis, fxSessionStatus, fxSetCompare, fxSubscribe, fxSyncProject, fxText,
  fxTooLongMedia, maxLevel,
  previewFx, usedRange, type FxHost,
} from "../fx-bridge";
import {
  FxFatalError, FxRetryableError, type AnalyzeOptions, type ClipFxPatch, type FxAnalysis, type FxClipPlan, type FxEngine, type FxRenderOutcome,
  type FxRenderRequest, type LiveMaskProvider, type SidecarListing,
} from "../fx/types";

/* ─────────────── Doubles ─────────────── */

const CANVAS = { __canvas: true } as unknown as OffscreenCanvas;
const enc = new TextEncoder(), dec = new TextDecoder();

/** « Fichier d'analyse » factice : l'en-tête en JSON. */
function sidecarBytes(level: "face" | "body", t0: number, t1: number, cov = 1, fcov = 1): Uint8Array {
  return enc.encode(JSON.stringify({ level, t0, t1, cov, fcov }));
}
function fakeAnalysis(b: Uint8Array): FxAnalysis {
  const j = JSON.parse(dec.decode(b)) as { level: "face" | "body"; t0: number; t1: number; cov: number; fcov: number };
  const header = {
    v: 1, engine: "ascensus-fx@1", level: j.level, models: { vision: "1.1.0", face: "f" }, delegate: "CPU", runningMode: "VIDEO",
    media: { w: 464, h: 848, dur: j.t1, fps: 30, hdr: false, tsOrigin: 0, rotation: 0 }, space: { L: 1280, W: 700, H: 1280 },
    t0: j.t0, t1: j.t1, rate: 30, n: 1, frames: 1, shots: [], channels: [], stats: { coverage: j.cov, faceCoverage: j.fcov, ms: 0 }, createdAt: "x",
  } as unknown as FxAnalysis["header"];
  return {
    id: `${j.level}:${j.t0}-${j.t1}`, header, level: j.level, n: 1, ts: new Float64Array([0]), frameTs: new Float64Array([0]),
    channel: () => null, snapFrame: (t) => t, sampleAt: () => null, covers: (a, b) => a >= j.t0 && b <= j.t1, body: () => null, face: () => null, faceAt: () => null,
  };
}
const dataUrl = (b: Uint8Array) => `data:application/octet-stream;base64,${Buffer.from(b).toString("base64")}`;

interface Stub {
  failNext: number;
  engine: FxEngine;
  renders: FxRenderRequest[];
  analyses: AnalyzeOptions[];
  outcome: ((req: FxRenderRequest) => FxRenderOutcome) | null;
  readyValue: boolean;
  analyzeDelay: number;
  coverage: number;
  faceCoverage: number;
}

function stubEngine(): Stub {
  const st: Stub = { failNext: 0, engine: null as unknown as FxEngine, renders: [], analyses: [], outcome: null, readyValue: true, analyzeDelay: 0, coverage: 1, faceCoverage: 1 };
  const plan = { key: "p", analysisId: "a", geoHash: "g", stabHash: "s", gains: {}, stab: null, faceMedianV: 0 } as unknown as FxClipPlan;
  st.engine = {
    status: "ready",
    ready: async () => st.readyValue,
    caps: () => ({ webgl2: true, tier: "16f", offscreen: true, maxTexture: 4096, parallelCompile: true, disabled: [] }),
    subscribe: () => () => undefined,
    loadAnalysis: async (b) => fakeAnalysis(b instanceof Uint8Array ? b : new Uint8Array(b)),
    plans: { peek: () => null, ensure: async () => plan },
    luts: { get: () => null, add: async () => ({ id: "x", size: 2 }), ensure: async () => null },
    prefetch: async () => undefined,
    render: (req) => {
      st.renders.push(req);
      return st.outcome ? st.outcome(req) : { ok: true, canvas: CANVAS, crop: { sx: 0, sy: 0, sw: req.out.w, sh: req.out.h }, warnings: [] };
    },
    renderFrame: () => ({ ok: false, reason: "neutral", warnings: [] }),
    analyzer: {
      analyze: async (_src, o) => {
        st.analyses.push(o);
        if (st.failNext > 0) { st.failNext--; throw new Error("Network down"); }
        o.onProgress?.(0, "models");
        if (st.analyzeDelay) await new Promise((r) => setTimeout(r, st.analyzeDelay));
        o.onProgress?.(0.5, "analyze");
        const r = o.ranges ?? [[0, 0]];
        return sidecarBytes(o.level, Math.min(...r.map((x) => x[0])), Math.max(...r.map((x) => x[1])), st.coverage, st.faceCoverage);
      },
      analyzeFrames: async () => new Uint8Array(),
      pause: () => undefined,
      dispose: () => undefined,
    },
    masks: null,
    trim: () => undefined,
    dispose: () => undefined,
  };
  return st;
}

interface HostStub extends FxHost { redraws: number; playing: boolean; listing: SidecarListing[]; puts: number }
function stubHost(st: Stub, o: Partial<FxHost> = {}): HostStub {
  const h: HostStub = {
    redraws: 0, playing: false, listing: [], puts: 0,
    createEngine: async () => st.engine,
    identity: (m) => (m.source.type === "r2" ? { kind: "r2", key: m.source.key } : null),
    remote: {
      list: async () => h.listing,
      put: async () => { h.puts++; return { status: "created" }; },
    },
    mediaBlob: async () => new Blob([new Uint8Array(4)]),
    fetchLut: async () => null,
    redraw: () => { h.redraws++; },
    isPlaying: () => h.playing,
    touch: false,
    cacheScope: "p1",
    ...o,
  };
  return h;
}

const vid = (id: string, duration: number): MediaRef => ({ id, kind: "video", name: `${id}.mov`, source: { type: "r2", key: `crm/editor/media/p1/${id}.mov` }, duration, width: 464, height: 848 });
const img = (id: string): MediaRef => ({ id, kind: "image", name: `${id}.jpg`, source: { type: "r2", key: `crm/editor/media/p1/${id}.jpg` }, width: 1080, height: 1350 });

function project(fx: ClipFxPatch | null, dur = 7): Project {
  let p = newProject("t@x.com");
  p = ops.addMedia(p, { media: vid("a", dur), id: "A" });
  if (fx) p = ops.setFx(p, { id: "A", fx });
  return p;
}
function layerOf(p: Project, t = 1): MediaLayer {
  return mediaLayersOf(frameAt(p, t))[0];
}
function req(l: MediaLayer, W = 540, H = 960): LayerFxRequest {
  return {
    src: { width: 464, height: 848 } as unknown as CanvasImageSource, crop: { sx: 0, sy: 0, sw: 464, sh: 848 }, srcRect: { x: 0, y: 0, w: 1, h: 1 },
    region: { x: 0, y: 0, w: 1, h: 1 }, srcSize: { w: 464, h: 848 }, outW: W, outH: H, frameW: W, frameH: H, toFrame: [1, 0, 0, 1, 0, 0],
    timelineTime: l.item.start + l.local,
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(cond: () => boolean, ms = 2000): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error("timeout");
    await new Promise((r) => setTimeout(r, 2));
  }
}

beforeEach(() => __resetFxBridgeForTests());
afterEach(() => __resetFxBridgeForTests());

/* ─────────────── Règles pures ─────────────── */

describe("couverture et niveau", () => {
  it("média ≤ 120 s : tout le média (fin tolérante)", () => {
    assert.deepEqual(fxCoverage({ kind: "video", duration: 7 }, [[1, 2]]), { t0: 0, t1: 7 - FX_END_TOLERANCE_S });
    assert.deepEqual(fxCoverage({ kind: "video", duration: 120 }, []), { t0: 0, t1: 120 - FX_END_TOLERANCE_S });
    assert.deepEqual(analyzerRanges({ kind: "video", duration: 7 }, [[1, 2]]), [[0, 7]], "l'analyseur couvre tout le média");
  });

  it("média long : union des plages utilisées ± 3 s, bornée au média", () => {
    assert.deepEqual(fxCoverage({ kind: "video", duration: 300 }, [[10, 20], [50, 60]]), { t0: 7, t1: 63 });
    assert.deepEqual(fxCoverage({ kind: "video", duration: 300 }, [[1, 4]]), { t0: 0, t1: 7 });
    assert.deepEqual(fxCoverage({ kind: "video", duration: 300 }, [[290, 299.9]]), { t0: 287, t1: 300 - FX_END_TOLERANCE_S });
    assert.deepEqual(analyzerRanges({ kind: "video", duration: 300 }, [[10, 20]]), [[10, 20]]);
  });

  it("enveloppe > 180 s : too-long ; photo : [0, 0] ; rien d'utilisé : null", () => {
    assert.equal(fxCoverage({ kind: "video", duration: 600 }, [[10, 20], [200, 210]]), "too-long");
    assert.deepEqual(fxCoverage({ kind: "video", duration: 600 }, [[10, 20], [170, 183]]), { t0: 7, t1: 186 }, "179 s : accepté");
    assert.deepEqual(fxCoverage({ kind: "image" }, []), { t0: 0, t1: 0 });
    assert.equal(fxCoverage({ kind: "video", duration: 600 }, []), null);
  });

  it("plage d'un clip : vitesse, arrêt sur image, poignées de transition", () => {
    assert.deepEqual(usedRange({ inPoint: 2, duration: 3, speed: 2, freeze: false }, { kind: "video" }), [2, 8]);
    assert.deepEqual(usedRange({ inPoint: 2, duration: 3, speed: 1, freeze: true }, { kind: "video" }), [2, 2]);
    assert.deepEqual(usedRange({ inPoint: 2, duration: 3, speed: 1, freeze: false, transition: { kind: "fade", duration: 0.5 } }, { kind: "video" }), [1.5, 5.5]);
    assert.deepEqual(usedRange({ inPoint: 0, duration: 3, speed: 1, freeze: false }, { kind: "image" }), [0, 0]);
  });

  it("niveau par média : le plus exigeant des clips retouchés actifs", () => {
    assert.equal(maxLevel("face", "body"), "body");
    assert.equal(maxLevel(null, "face"), "face");
    let p = newProject("t@x.com");
    p = ops.addMedia(p, { media: vid("a", 10), id: "A", duration: 3 });
    p = ops.addMedia(p, { media: vid("a", 10), id: "B", duration: 3, inPoint: 4 });
    p = ops.addMedia(p, { media: img("i"), id: "C" });
    p = ops.addMedia(p, { media: vid("b", 10), id: "D", duration: 2 });
    p = ops.setFx(p, { id: "A", fx: { skin: { smooth: 30 } } });
    p = ops.setFx(p, { id: "B", fx: { body: { waist: 20 } } });
    p = ops.setFx(p, { id: "C", fx: { grain: { amount: 30 } } });
    p = ops.setFx(p, { id: "D", fx: { body: { waist: 20 }, on: false } });
    const u = fxMediaUses(p);
    assert.equal(u.get("a")!.level, "body");
    assert.deepEqual(u.get("a")!.ranges, [[0, 3], [4, 7]]);
    assert.equal(u.get("i")!.level, null, "grain seul : pas d'analyse");
    assert.equal(u.get("b")!.level, null, "retouche éteinte");
    assert.equal(u.get("b")!.anyRanges.length, 1);
    const hidden = { ...p, tracks: p.tracks.map((t) => ({ ...t, hidden: true })) };
    assert.equal(fxMediaUses(hidden).size, 0, "piste masquée : rien");
  });

  it("trop long avant l'export : par média (même règle que exportFx) et par clip (ses plages comprises)", () => {
    let p = newProject("t@x.com");
    p = ops.addMedia(p, { media: vid("long", 600), id: "A", duration: 10, inPoint: 10 });
    p = ops.addMedia(p, { media: vid("long", 600), id: "B", duration: 10, inPoint: 200 });
    p = ops.addMedia(p, { media: vid("short", 60), id: "C", duration: 10 });
    assert.deepEqual(fxTooLongMedia(p), [], "aucune retouche");
    assert.equal(fxClipTooLong(p, "A"), false, "A seul : 10..20 s");
    assert.equal(fxClipTooLong(p, "C"), false, "média ≤ 120 s");
    p = ops.setFx(p, { id: "A", fx: { body: { waist: 20 } } });
    assert.deepEqual(fxTooLongMedia(p), []);
    assert.equal(fxClipTooLong(p, "A"), false);
    assert.equal(fxClipTooLong(p, "B"), true, "B avec A : 7..213 s > 180 s");
    // Une couleur sur B ne demande pas d'analyse : l'export passe.
    p = ops.setFx(p, { id: "B", fx: { grain: { amount: 30 } } });
    assert.deepEqual(fxTooLongMedia(p), []);
    p = ops.setFx(p, { id: "B", fx: { skin: { smooth: 30 } } });
    assert.deepEqual(fxTooLongMedia(p), ["long"], "la peau demande l'analyse du visage");
    assert.equal(fxClipTooLong(p, "A"), true);
    p = ops.setFx(p, { id: "B", fx: { on: false } });
    assert.deepEqual(fxTooLongMedia(p), [], "retouche éteinte");
    assert.equal(fxClipTooLong(p, "nope"), false, "clip introuvable");
    const hidden = { ...p, tracks: p.tracks.map((t) => ({ ...t, hidden: true })) };
    assert.equal(fxClipTooLong(hidden, "B"), false, "piste masquée : pas exportée");
  });
});

describe("textes", () => {
  it("fxText traduit les modèles à nombre", () => {
    const fr: Record<string, string> = { "Analyzing the body… {n}%": "Analyse du corps… {n} %", "Analyzing the face {i}/{n}": "Analyse du visage {i}/{n}", "Optimizing…": "Optimisation…" };
    const tr = (s: string) => fr[s] ?? s;
    assert.equal(fxText("Analyzing the body… 42%", tr), "Analyse du corps… 42 %");
    assert.equal(fxText("Analyzing the face 1/3", tr), "Analyse du visage 1/3");
    assert.equal(fxText("Optimizing…", tr), "Optimisation…");
    assert.equal(fxText(null, tr), "");
  });
  it("fxFailureReason : phrase lisible, jamais de jargon", () => {
    assert.equal(fxFailureReason(new Error("This video couldn't be read for retouch.")), "this video couldn't be read for retouch");
    assert.equal(fxFailureReason(new TypeError("Failed to fetch")), "the network request failed");
    assert.equal(fxFailureReason(new Error("x is undefined")), "the analysis stopped");
    assert.equal(fxFailureReason(null), "the analysis stopped");
  });
});

/* ─────────────── Aperçu ─────────────── */

describe("aperçu (previewFx)", () => {
  it("« Hold to compare » et fx neutre : null (rendu classique)", async () => {
    const st = stubEngine();
    const host = stubHost(st);
    const p = project({ grain: { amount: 30 } });
    const hook = previewFx(host);
    fxSyncProject(p);
    const l = layerOf(p);
    assert.equal(hook(l, req(l), 1, null), null, "moteur pas encore là");
    await until(() => host.redraws > 0);
    const r = hook(l, req(l), 1, null);
    assert.ok(r && r.canvas === CANVAS, "rendu retouché");
    fxSetCompare(true);
    assert.equal(hook(l, req(l), 1, null), null, "comparaison : classique");
    fxSetCompare(false);
    assert.ok(hook(l, req(l), 1, null));
    const neutral = project({ grain: { amount: 0 } });
    const ln = layerOf(neutral);
    assert.equal(hook(ln, req(ln), 1, null), null, "fx neutre");
    const off = project({ grain: { amount: 30 }, on: false });
    const lo = layerOf(off);
    assert.equal(hook(lo, req(lo), 1, null), null, "retouche éteinte");
    assert.equal(st.renders.length, 2);
  });

  it("une analyse manquante est calculée (file), l'état passe par des instantanés stables, puis sert au rendu", async () => {
    const st = stubEngine();
    st.analyzeDelay = 20;
    const host = stubHost(st);
    const p = project({ body: { waist: 30 } });
    let notes = 0;
    const off = fxSubscribe(() => { notes++; });
    const hook = previewFx(host);
    fxSyncProject(p);
    const l = layerOf(p);
    await until(() => host.redraws > 0 || st.analyses.length > 0);
    await until(() => fxMediaStatus("a").state === "analyzing" || fxMediaStatus("a").state === "models");
    const s1 = fxMediaStatus("a");
    assert.equal(s1, fxMediaStatus("a"), "même objet tant que rien ne change");
    assert.equal(s1.level, "body");
    await until(() => fxMediaStatus("a").state === "ready");
    assert.equal(st.analyses.length, 1, "une seule analyse");
    assert.deepEqual(st.analyses[0].ranges, [[0, 7]]);
    assert.equal(st.analyses[0].level, "body");
    assert.equal(host.puts, 1, "publiée une fois");
    assert.ok(notes > 0);
    hook(l, req(l), 1, null);
    const last = st.renders[st.renders.length - 1];
    assert.ok(last.analysis, "l'analyse est passée au moteur");
    assert.equal(last.analysis!.level, "body");
    assert.equal(last.mode, "preview");
    assert.equal(last.key, "A|preview");
    assert.equal(last.frameTime, 1);
    assert.equal(fxSessionStatus(), fxSessionStatus(), "état de session stable");
    off();
  });

  it("une analyse déjà publiée est reprise sans calcul ; personne trouvée ou non", async () => {
    const st = stubEngine();
    const host = stubHost(st);
    host.listing = [{ level: "body", t0: 0, t1: 7.033, size: 10, url: dataUrl(sidecarBytes("body", 0, 7.033, 0, 0)) }];
    previewFx(host);
    fxSyncProject(project({ body: { waist: 30 } }));
    await until(() => fxMediaStatus("a").state !== "queued" && fxMediaStatus("a").state !== "idle");
    assert.equal(fxMediaStatus("a").state, "no-person");
    assert.equal(fxMediaStatus("a").message, FX_MSG.noPerson);
    assert.equal(st.analyses.length, 0, "aucun calcul");
  });

  it("plan anti-plis : un réglage changé abandonne le calcul du précédent (il ne bloque plus le Worker)", async () => {
    const st = stubEngine();
    const asked: { fx: unknown; signal?: AbortSignal }[] = [];
    st.engine.plans.ensure = (_an, fx, signal) => new Promise<FxClipPlan>((_res, rej) => {
      asked.push({ fx, signal });
      signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" })));
    });
    const host = stubHost(st);
    const hook = previewFx(host);
    const p1 = project({ body: { waist: 30 } });
    fxSyncProject(p1);
    const l1 = layerOf(p1);
    hook(l1, req(l1), 1, null);
    await until(() => fxMediaStatus("a").state === "ready");
    hook(l1, req(l1), 1, null);
    await until(() => asked.length === 1);
    assert.ok(asked[0].signal && !asked[0].signal.aborted);
    const p2 = project({ body: { waist: 60 } });
    fxSyncProject(p2);
    const l2 = layerOf(p2);
    hook(l2, req(l2), 1, null);
    assert.equal(asked[0].signal!.aborted, true, "ancien plan abandonné tout de suite");
    await until(() => asked.length === 2);
    assert.equal(asked[1].signal!.aborted, false);
    __resetFxBridgeForTests();
    assert.equal(asked[1].signal!.aborted, true, "séance fermée : plan abandonné");
  });

  it("échelle adaptative : médiane > 22 ms pendant la lecture → × 0,85 ; image à l'arrêt : pleine taille", async () => {
    const st = stubEngine();
    const host = stubHost(st);
    const p = project({ grain: { amount: 30 } });
    const hook = previewFx(host);
    fxSyncProject(p);
    const l = layerOf(p);
    hook(l, req(l), 0, null);
    await until(() => host.redraws > 0);
    const perf = globalThis.performance;
    let clock = 0;
    const fake = { now: () => (clock += 30) } as Performance; // chaque rendu « dure » 30 ms
    Object.defineProperty(globalThis, "performance", { value: fake, configurable: true });
    try {
      host.playing = true;
      for (let i = 0; i < 20; i++) hook(l, req(l), i / 30, null);
      hook(l, req(l), 21 / 30, null);
    } finally {
      Object.defineProperty(globalThis, "performance", { value: perf, configurable: true });
    }
    const r = st.renders[st.renders.length - 1];
    assert.deepEqual(r.out, { w: Math.round(540 * 0.85), h: Math.round(960 * 0.85) });
    assert.ok(Math.abs(r.frame.toFrame[0] - 540 / Math.round(540 * 0.85)) < 1e-9, "toFrame suit la taille réduite");
    host.playing = false;
    hook(l, req(l), 1, null);
    assert.deepEqual(st.renders[st.renders.length - 1].out, { w: 540, h: 960 });
  });

  it("source sans CORS : host.onTainted une fois, état « tainted », puis rétabli", async () => {
    const st = stubEngine();
    let tainted = 0;
    const host = stubHost(st, { onTainted: () => { tainted++; return Promise.resolve(true); } });
    const p = project({ grain: { amount: 30 } });
    const hook = previewFx(host);
    fxSyncProject(p);
    const l = layerOf(p);
    hook(l, req(l), 0, null);
    await until(() => host.redraws > 0);
    st.outcome = () => ({ ok: false, reason: "tainted", warnings: [] });
    assert.equal(hook(l, req(l), 1, null), null);
    assert.equal(hook(l, req(l), 1.1, null), null);
    assert.equal(tainted, 1);
    await tick();
    assert.equal(fxMediaStatus("a").tainted, true);
    assert.equal(fxSessionStatus().pill, FX_MSG.pillTainted);
    st.outcome = null;
    assert.ok(hook(l, req(l), 1.2, null));
    assert.equal(fxMediaStatus("a").tainted, undefined);
  });
});

describe("file d'analyse : annuler, réessayer, rejoindre", () => {
  it("Cancel : l'analyse s'arrête et le dessin ne la relance pas ; l'onglet (demande explicite) la relance", async () => {
    const st = stubEngine();
    st.analyzeDelay = 150;
    const host = stubHost(st);
    const p = project({ face: { width: 30 } });
    const hook = previewFx(host);
    fxSyncProject(p);
    await until(() => ["models", "analyzing"].includes(fxMediaStatus("a").state));
    fxCancelAnalysis("a");
    await until(() => fxMediaStatus("a").state === "idle");
    const l = layerOf(p);
    hook(l, req(l), 1, null);
    await new Promise((r) => setTimeout(r, 250));
    assert.equal(fxMediaStatus("a").state, "idle", "pas relancée par l'aperçu");
    fxEnsureAnalysis("a", "face", "high");
    await until(() => fxMediaStatus("a").state === "ready");
    assert.equal(fxMediaStatus("a").level, "face");
  });

  it("échec : message clair, puis Retry", async () => {
    const st = stubEngine();
    st.failNext = 1;
    const host = stubHost(st);
    previewFx(host);
    fxSyncProject(project({ body: { waist: 20 } }));
    await until(() => fxMediaStatus("a").state === "error");
    assert.equal(fxMediaStatus("a").message, FX_MSG.bodyFailed);
    fxRetryAnalysis("a");
    await until(() => fxMediaStatus("a").state === "ready");
    assert.equal(st.analyses.length, 2);
  });

  it("un export lancé pendant l'analyse de l'aperçu la rejoint : un seul calcul", async () => {
    const st = stubEngine();
    st.analyzeDelay = 120;
    const host = stubHost(st);
    const p = project({ body: { waist: 20 } });
    previewFx(host);
    fxSyncProject(p);
    await until(() => st.analyses.length === 1);
    const fx = (await exportFx(stubHost(st), p))!;
    assert.equal(fx.weight, 0.4);
    await fx.prepare(p, async () => new Blob([]), () => undefined);
    assert.equal(st.analyses.length, 1, "même tâche (single-flight)");
    await until(() => fxMediaStatus("a").state === "ready");
  });
});

/* ─────────────── Export ─────────────── */

describe("export (exportFx)", () => {
  it("undefined sans fx actif", async () => {
    const st = stubEngine();
    assert.equal(await exportFx(stubHost(st), project(null)), undefined);
    assert.equal(await exportFx(stubHost(st), project({ grain: { amount: 0 } })), undefined);
    assert.equal(await exportFx(stubHost(st), project({ body: { waist: 40 }, on: false })), undefined);
  });

  it("poids : 0,4 si une analyse manque, 0,05 sinon", async () => {
    const st = stubEngine();
    const missing = await exportFx(stubHost(st), project({ body: { waist: 30 } }));
    assert.equal(missing!.weight, 0.4);
    __resetFxBridgeForTests();
    const host = stubHost(st);
    host.listing = [{ level: "body", t0: 0, t1: 7, size: 10, url: dataUrl(sidecarBytes("body", 0, 7)) }];
    const present = await exportFx(host, project({ body: { waist: 30 } }));
    assert.equal(present!.weight, 0.05);
    __resetFxBridgeForTests();
    const noAnalysis = await exportFx(stubHost(st), project({ grain: { amount: 20 } }));
    assert.equal(noAnalysis!.weight, 0.05, "grain seul : rien à analyser");
  });

  it("prepare calcule l'analyse manquante, annonce les étapes, puis le rendu passe en mode export", async () => {
    const st = stubEngine();
    const host = stubHost(st);
    const p = project({ body: { waist: 30 } });
    const stages: (string | null)[] = [];
    const fx = (await exportFx(host, p, { onStage: (s) => stages.push(s) }))!;
    const progress: number[] = [];
    await fx.prepare(p, async () => new Blob([]), (q) => progress.push(q));
    assert.equal(st.analyses.length, 1);
    assert.ok(stages.includes(FX_MSG.stageModels));
    assert.ok(stages.includes("Analyzing the body 1/1"));
    assert.ok(stages.includes(FX_MSG.stagePrepare), "plans");
    assert.equal(stages[stages.length - 1], null);
    assert.equal(progress[progress.length - 1], 1);
    const l = layerOf(p);
    await fx.beforeLayer(l, null, 1);
    const out = fx.render(l, req(l, 1080, 1920), 1);
    assert.ok(out && out.canvas === CANVAS);
    const r = st.renders[st.renders.length - 1];
    assert.equal(r.mode, "export");
    assert.equal(r.key, "A|export");
    assert.ok(r.plan, "l'export passe toujours un plan");
    assert.ok(r.analysis);
    assert.deepEqual(r.out, { w: 1080, h: 1920 });
    fx.end();
  });

  it("masques vivants : préchauffés avant la première image même si status() dit « ready » (Worker arrêté après 20 s d'inactivité) ; étape seulement si c'est lent", async () => {
    const g = globalThis as { OffscreenCanvas?: unknown };
    const had = g.OffscreenCanvas;
    g.OffscreenCanvas = class { constructor(public width: number, public height: number) {} getContext() { return { fillRect() {} }; } };
    try {
      const st = stubEngine();
      const warms: string[] = [];
      let delay = 0;
      const masks: LiveMaskProvider = {
        status: () => "ready",
        preview: () => null,
        exact: async (key) => { warms.push(key); if (delay) await new Promise((r) => setTimeout(r, delay)); return null; },
        reset: () => undefined,
        subscribe: () => () => undefined,
      };
      (st.engine as { masks: LiveMaskProvider | null }).masks = masks;
      // Netteté qui protège la peau : masque vivant, aucune analyse (aucune autre étape « modèles »).
      const p = project({ detail: { sharpen: 40 } });
      // Worker vivant : préchauffage immédiat, aucune étape affichée.
      let stages: (string | null)[] = [];
      let fx = (await exportFx(stubHost(st), p, { onStage: (s) => stages.push(s) }))!;
      await fx.prepare(p, async () => new Blob([]), () => undefined);
      assert.deepEqual(warms, ["__warm"], "préchauffé même si status() dit « ready »");
      assert.ok(!stages.includes(FX_MSG.stageModels), "rapide : pas d'étape qui clignote");
      fx.end();
      // Worker arrêté : le segmenteur se recharge, l'étape s'affiche puis s'efface avant les images.
      __resetFxBridgeForTests();
      delay = MASK_WARM_STAGE_MS + 150;
      stages = [];
      fx = (await exportFx(stubHost(st), p, { onStage: (s) => stages.push(s) }))!;
      await fx.prepare(p, async () => new Blob([]), () => undefined);
      assert.equal(warms.length, 2);
      assert.ok(stages.includes(FX_MSG.stageModels), "lent : « Loading retouch models »");
      assert.equal(stages[stages.length - 1], null);
      fx.end();
    } finally {
      g.OffscreenCanvas = had;
    }
  });

  it("prepare : WebGL2 refusé, trop long, analyse impossible → messages clairs", async () => {
    const st = stubEngine();
    st.readyValue = false;
    const p = project({ body: { waist: 30 } });
    const a = (await exportFx(stubHost(st), p))!;
    await assert.rejects(a.prepare(p, async () => new Blob([]), () => undefined), (e: Error) => e instanceof FxFatalError && e.message === FX_MSG.webgl2);
    __resetFxBridgeForTests();
    st.readyValue = true;
    let long = newProject("t@x.com");
    long = ops.addMedia(long, { media: vid("a", 600), id: "A", duration: 10 });
    long = ops.addMedia(long, { media: vid("a", 600), id: "B", duration: 10, inPoint: 400 });
    long = ops.setFx(long, { id: "A", fx: { face: { width: 20 } } });
    long = ops.setFx(long, { id: "B", fx: { face: { width: 20 } } });
    const b = (await exportFx(stubHost(st), long))!;
    await assert.rejects(b.prepare(long, async () => new Blob([]), () => undefined), (e: Error) => e instanceof FxFatalError && e.message === FX_MSG.tooLong);
    __resetFxBridgeForTests();
    const c = (await exportFx(stubHost(st), p))!;
    await assert.rejects(c.prepare(p, async () => { throw new Error("This video couldn't be read for retouch."); }, () => undefined),
      (e: Error) => e instanceof FxFatalError && e.message === "Body, face and skin retouch need a one-time analysis that couldn't run: this video couldn't be read for retouch. Check the connection and try again.");
  });

  it("render : raisons → FxRetryableError / FxFatalError (messages à majuscule)", async () => {
    const ok: FxRenderOutcome = { ok: true, canvas: CANVAS, crop: { sx: 0, sy: 0, sw: 4, sh: 4 }, warnings: ["mask-missing", "pass-disabled"] };
    assert.deepEqual(fxExportOutcome(ok), { canvas: CANVAS, crop: { sx: 0, sy: 0, sw: 4, sh: 4 } });
    assert.equal(fxExportOutcome({ ok: false, reason: "neutral", warnings: [] }), null);
    const cases: [FxRenderOutcome, typeof FxRetryableError | typeof FxFatalError, string][] = [
      [{ ok: false, reason: "not-ready", warnings: [] }, FxRetryableError, FX_MSG.reset],
      [{ ok: false, reason: "context-lost", warnings: [] }, FxRetryableError, FX_MSG.reset],
      [{ ok: false, reason: "unsupported", warnings: [] }, FxFatalError, FX_MSG.webgl2],
      [{ ok: false, reason: "tainted", warnings: [] }, FxFatalError, FX_MSG.tainted],
      [{ ...ok, warnings: ["analysis-missing"] }, FxFatalError, "Body, face and skin retouch need a one-time analysis that couldn't run: the analysis doesn't cover this part of the clip. Check the connection and try again."],
      [{ ...ok, warnings: ["lut-missing"] }, FxFatalError, "The LUT “Kodak 2383” couldn't be loaded."],
    ];
    for (const [r, cls, msg] of cases) {
      assert.throws(() => fxExportOutcome(r, { lutName: "Kodak 2383" }), (e: Error) => {
        assert.ok(e instanceof cls, `${r.ok ? r.warnings[0] : r.reason} → ${cls.name}`);
        assert.equal(e.message, msg);
        assert.match(e.message, /^[A-Z]/, "majuscule");
        assert.ok(e.message.length < 300 && !/null|undefined|token|storage|fetch/i.test(e.message), "explain() du MCP");
        return true;
      });
    }
    // Par les crochets : un contexte perdu demande une nouvelle tentative.
    const st = stubEngine();
    const p = project({ grain: { amount: 30 } });
    const fx = (await exportFx(stubHost(st), p))!;
    await fx.prepare(p, async () => new Blob([]), () => undefined);
    st.outcome = () => ({ ok: false, reason: "context-lost", warnings: [] });
    const l = layerOf(p);
    assert.throws(() => fx.render(l, req(l), 1), FxRetryableError);
    st.outcome = () => ({ ok: false, reason: "neutral", warnings: [] });
    assert.equal(fx.render(l, req(l), 1), null);
  });

  it("recover : vrai pour une erreur à refaire, abandon après 3 reprises", async () => {
    const st = stubEngine();
    const fx = (await exportFx(stubHost(st), project({ grain: { amount: 30 } })))!;
    assert.equal(await fx.recover(new Error("other")), false, "erreur ordinaire : pas de reprise");
    assert.equal(await fx.recover(new FxFatalError("x")), false);
    for (let i = 0; i < 3; i++) assert.equal(await fx.recover(new FxRetryableError(FX_MSG.reset)), true);
    await assert.rejects(fx.recover(new FxRetryableError(FX_MSG.reset)), (e: Error) => e instanceof FxFatalError && e.message === FX_MSG.reset3);
  });
});

describe("corps partiel (onglet Body)", () => {
  /** Analyse factice : `gate` par échantillon, `partial` = dimension 3 du canal view (dims-major). */
  const an = (level: "body" | "face", gate: number[], partial: number[]): FxAnalysis => {
    const n = gate.length;
    const view = new Float32Array(7 * n);
    partial.forEach((v, k) => { view[3 * n + k] = v; });
    const ch: Record<string, Float32Array> = { gate: Float32Array.from(gate), view };
    return { n, level, channel: (id: string) => (level === "body" ? ch[id] ?? null : null) } as unknown as FxAnalysis;
  };
  it("plan poitrine : partial > 0,5 sur plus de 70 % des échantillons où le corps est vu", () => {
    assert.equal(fxPartialBody(an("body", [1, 1, 1, 1], [1, 1, 1, 0])), true);
    assert.equal(fxPartialBody(an("body", [1, 1, 1, 1], [1, 1, 0, 0])), false);
    // Les échantillons sans corps (gate ≤ 0,5) ne comptent pas.
    assert.equal(fxPartialBody(an("body", [1, 1, 0, 0], [1, 1, 0, 0])), true);
    assert.equal(fxPartialBody(an("body", [0, 0], [1, 1])), false);
  });
  it("analyse du visage seule : jamais partiel ; le message a son texte", () => {
    assert.equal(fxPartialBody(an("face", [1, 1], [1, 1])), false);
    assert.equal(FX_MSG.partialBody, "Legs and hips aren't in this clip: only the upper body changes.");
  });
});
