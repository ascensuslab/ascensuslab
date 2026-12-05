// Retouch (fx) — exécution autour du Worker, avec stockage, Worker et segmenteurs factices :
//   - marqueurs du délégué GPU (ml/mediapipe.ts) : posés juste avant le travail GPU, une clé par
//     page rafraîchie, levés quand la page part ou passe en arrière-plan ; page vivante d'un autre
//     onglet ignorée, page morte → CPU forcé ; CPU forcé retenté après 30 jours ou un autre
//     navigateur ;
//   - client du Worker (worker/client.ts) : « gpu-start » acquitté après le marqueur, mort avant
//     lui (ouverture de la vidéo) sans CPU forcé ; délégué des masques vivants choisi ici, première
//     segmentation GPU marquée ; requête remplacée = code « superseded » ;
//   - masques vivants (masks/live.ts) : une requête remplacée ne coupe pas le Worker, exact() la
//     redemande ; repli sur le fil principal avec le délégué préféré et le marqueur ;
//   - analyseur (analyze.ts) : un échec des deux côtés laisse le Worker en premier choix ; un
//     Worker mort pendant le travail GPU est relancé une fois sur CPU ;
//   - plans (engine.ts) : abandonnés quand plus personne ne les attend, abandon transmis au Worker.
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/runtime.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

/* ─────────────── Environnement de navigateur factice (avant tout appel) ─────────────── */

class MemStorage {
  private m = new Map<string, string>();
  get length(): number { return this.m.size; }
  key(i: number): string | null { return [...this.m.keys()][i] ?? null; }
  getItem(k: string): string | null { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string): void { this.m.set(k, String(v)); }
  removeItem(k: string): void { this.m.delete(k); }
  clear(): void { this.m.clear(); }
  keys(): string[] { return [...this.m.keys()]; }
}
const local = new MemStorage(), session = new MemStorage();
const handlers = new Map<string, (() => void)[]>();
const on = (t: string, fn: () => void): void => { handlers.set(t, [...(handlers.get(t) ?? []), fn]); };
const fire = (t: string): void => { for (const fn of handlers.get(t) ?? []) fn(); };
const doc = { visibilityState: "visible", addEventListener: on };
class FakeOffscreen {
  constructor(public width: number, public height: number) {}
  getContext(): { drawImage(): void } { return { drawImage() { /* rien */ } }; }
}
Object.assign(globalThis as Record<string, unknown>, {
  localStorage: local, sessionStorage: session, addEventListener: on, document: doc, OffscreenCanvas: FakeOffscreen,
  createImageBitmap: async () => ({ width: 8, height: 8, close() { /* rien */ } }),
});

import {
  CPU_FORCE_KEY, GPU_PENDING_KEY, checkGpuCrashMarker, cpuForced, forceCpu, gpuMarkerIdsForTests, markGpuPending, preferredDelegate,
} from "../ml/mediapipe";
import { FxWorkerError, createFxWorkerClient, type FromWorker, type ToWorker } from "../worker/client";
import { createLiveMasks } from "../masks/live";
import { createAnalyzer } from "../analyze";
import { createFxEngineWith } from "../engine";
import type { ClipFx, FxAnalysis, FxClipPlan, FxWorkerClient, SegmenterLike } from "../types";
import { SYN_W, syntheticAnalysis, syntheticBody } from "./fixtures/synthetic";

const { ownKey, tab } = gpuMarkerIdsForTests();
const ownMarker = (): boolean => local.getItem(ownKey) != null;
const DAY = 24 * 3600 * 1000;
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  local.clear();
  doc.visibilityState = "visible";
});

/* ─────────────── Marqueurs ─────────────── */

describe("marqueurs du délégué GPU", () => {
  it("posé par travail GPU, clé de la page partagée, levé une seule fois par travail", () => {
    const r1 = markGpuPending(), r2 = markGpuPending();
    const v = JSON.parse(local.getItem(ownKey)!) as { tab: string; ts: number };
    assert.equal(v.tab, tab);
    assert.ok(Math.abs(Date.now() - v.ts) < 1000);
    r1(); r1();
    assert.ok(ownMarker(), "un autre travail GPU tient encore le marqueur");
    r2();
    assert.equal(ownMarker(), false);
  });

  it("page qui part ou passe en arrière-plan : levé ; retour au premier plan : reposé", () => {
    const r = markGpuPending();
    fire("pagehide");
    assert.equal(ownMarker(), false, "rechargement, fermeture : pas un plantage");
    fire("pageshow");
    assert.ok(ownMarker());
    doc.visibilityState = "hidden"; fire("visibilitychange");
    assert.equal(ownMarker(), false, "l'iPhone peut libérer l'onglet en arrière-plan");
    doc.visibilityState = "visible"; fire("visibilitychange");
    assert.ok(ownMarker(), "travail GPU toujours en cours");
    r();
    fire("visibilitychange");
    assert.equal(ownMarker(), false, "plus de travail : rien à reposer");
  });

  it("page vivante d'un autre onglet : ignorée ; muette depuis plus de 15 s : CPU forcé", () => {
    const k = `${GPU_PENDING_KEY}:other`;
    local.setItem(k, JSON.stringify({ tab: "T2", ts: Date.now() - 2000 }));
    checkGpuCrashMarker(true);
    assert.equal(cpuForced(), false);
    assert.ok(local.getItem(k), "laissé à son onglet");
    local.setItem(k, JSON.stringify({ tab: "T2", ts: Date.now() - 20_000 }));
    checkGpuCrashMarker(true);
    assert.equal(cpuForced(), true);
    assert.equal(local.getItem(k), null);
  });

  it("page précédente du même onglet (rechargée après un plantage) : morte dès 6 s ; ancien format : mort", () => {
    const k = `${GPU_PENDING_KEY}:previous`;
    local.setItem(k, JSON.stringify({ tab, ts: Date.now() - 1000 }));
    checkGpuCrashMarker(true);
    assert.equal(cpuForced(), false, "onglet dupliqué, vivant");
    local.setItem(k, JSON.stringify({ tab, ts: Date.now() - 7000 }));
    checkGpuCrashMarker(true);
    assert.equal(cpuForced(), true);
    local.clear();
    local.setItem(GPU_PENDING_KEY, String(Date.now()));
    checkGpuCrashMarker(true);
    assert.equal(cpuForced(), true);
    assert.equal(local.getItem(GPU_PENDING_KEY), null);
  });

  it("la clé de la page elle-même n'est jamais prise pour un plantage", () => {
    const r = markGpuPending();
    local.setItem(ownKey, JSON.stringify({ tab, ts: Date.now() - 60_000 }));
    checkGpuCrashMarker(true);
    assert.equal(cpuForced(), false);
    r();
  });

  it("CPU forcé : retenté après 30 jours ou dans un autre navigateur ; l'ancien « 1 » est daté", () => {
    const ua = (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent ?? "";
    local.setItem(CPU_FORCE_KEY, JSON.stringify({ ts: Date.now() - 31 * DAY, ua }));
    assert.equal(cpuForced(), false);
    assert.equal(local.getItem(CPU_FORCE_KEY), null);
    if (ua) {
      local.setItem(CPU_FORCE_KEY, JSON.stringify({ ts: Date.now(), ua: "OtherBrowser/1.0" }));
      assert.equal(cpuForced(), false, "navigateur mis à jour ou changé");
    }
    local.setItem(CPU_FORCE_KEY, JSON.stringify({ ts: Date.now() - 2 * DAY, ua }));
    assert.equal(cpuForced(), true);
    local.setItem(CPU_FORCE_KEY, "1");
    assert.equal(cpuForced(), true);
    assert.equal(typeof (JSON.parse(local.getItem(CPU_FORCE_KEY)!) as { ts: number }).ts, "number");
    assert.equal(preferredDelegate(), "CPU");
    assert.equal(preferredDelegate("GPU"), "GPU", "explicite");
  });
});

/* ─────────────── Client du Worker ─────────────── */

class FakeWorker {
  sent: ToWorker[] = [];
  onmessage: ((ev: { data: FromWorker }) => void) | null = null;
  onerror: ((ev: { message: string; preventDefault(): void }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminated = false;
  postMessage(m: ToWorker): void { this.sent.push(m); }
  terminate(): void { this.terminated = true; }
  emit(m: FromWorker): void { this.onmessage?.({ data: m }); }
  die(): void { this.onerror?.({ message: "boom", preventDefault() { /* rien */ } }); }
  last<T extends ToWorker["op"]>(op: T): Extract<ToWorker, { op: T }> { return [...this.sent].reverse().find((m) => m.op === op) as Extract<ToWorker, { op: T }>; }
}
function client(): { c: ReturnType<typeof createFxWorkerClient>; workers: FakeWorker[] } {
  const workers: FakeWorker[] = [];
  const c = createFxWorkerClient(() => { const w = new FakeWorker(); workers.push(w); return w as unknown as Worker; });
  return { c, workers };
}
const bitmap = (): ImageBitmap => ({ width: 8, height: 8, close() { /* rien */ } }) as unknown as ImageBitmap;
const blob = (): Blob => new Blob([new Uint8Array(4)], { type: "video/mp4" });

describe("client du Worker", () => {
  it("mort en ouvrant la vidéo (avant « gpu-start ») : pas de CPU forcé", async () => {
    const { c, workers } = client();
    const p = c.analyze(blob(), { level: "face" });
    const w = workers[0], id = w.last("analyze").id;
    assert.equal(w.last("analyze").opts.delegate, "GPU");
    w.emit({ id, type: "progress", p: 0, stage: "models" });
    assert.equal(ownMarker(), false, "pas de marqueur avant le travail GPU");
    w.die();
    await assert.rejects(p, (e: unknown) => (e as FxWorkerError).code === "worker-crash");
    assert.equal(cpuForced(), false);
  });

  it("« gpu-start » : marqueur posé puis accusé ; mort avant la première image → CPU forcé, marqueur levé", async () => {
    const { c, workers } = client();
    const p = c.analyze(blob(), { level: "body" });
    const w = workers[0], id = w.last("analyze").id;
    w.emit({ id, type: "gpu-start" });
    assert.ok(ownMarker());
    assert.deepEqual(w.last("gpu-ack"), { op: "gpu-ack", id });
    w.die();
    await assert.rejects(p, (e: unknown) => (e as FxWorkerError).code === "worker-crash");
    assert.equal(cpuForced(), true);
    assert.equal(ownMarker(), false);
  });

  it("première image : marqueur levé ; fin normale", async () => {
    const { c, workers } = client();
    const p = c.analyze(blob(), { level: "face" });
    const w = workers[0], id = w.last("analyze").id;
    w.emit({ id, type: "gpu-start" });
    w.emit({ id, type: "first-frame" });
    assert.equal(ownMarker(), false);
    w.emit({ id, type: "ok", value: new Uint8Array([1]) });
    assert.deepEqual(Array.from(await p), [1]);
    c.terminate();
  });

  it("masques vivants : délégué choisi ici, première segmentation GPU marquée puis plus", async () => {
    const { c, workers } = client();
    const p1 = c.segment(bitmap());
    const w = workers[0];
    const m1 = w.last("segment");
    assert.equal(m1.delegate, "GPU");
    assert.ok(ownMarker(), "création du segmenteur GPU et premier passage");
    w.emit({ id: m1.id, type: "ok", value: { w: 1, h: 1, data: new Uint8Array(4) } });
    assert.ok(await p1);
    assert.equal(ownMarker(), false);
    const p2 = c.segment(bitmap());
    assert.equal(ownMarker(), false, "segmenteur déjà éprouvé");
    w.emit({ id: w.last("segment").id, type: "ok", value: { w: 1, h: 1, data: new Uint8Array(4) } });
    await p2;
    forceCpu();
    const p3 = c.segment(bitmap());
    assert.equal(w.last("segment").delegate, "CPU", "le Worker n'a pas de stockage : le délégué vient d'ici");
    w.emit({ id: w.last("segment").id, type: "ok", value: null });
    assert.equal(await p3, null);
    c.terminate();
  });

  it("mort pendant la première segmentation GPU → CPU forcé ; requête remplacée → « superseded »", async () => {
    const { c, workers } = client();
    const p1 = c.segment(bitmap());
    workers[0].die();
    await assert.rejects(p1, (e: unknown) => (e as FxWorkerError).code === "worker-crash");
    assert.equal(cpuForced(), true);
    assert.equal(ownMarker(), false);
    local.clear();
    const p2 = c.segment(bitmap());
    const w = workers[1];
    w.emit({ id: w.last("segment").id, type: "err", message: "replaced", code: "superseded" });
    await assert.rejects(p2, (e: unknown) => (e as FxWorkerError).code === "superseded");
    c.terminate();
  });
});

/* ─────────────── Masques vivants ─────────────── */

function fakeWorkerClient(o: Partial<FxWorkerClient>): FxWorkerClient {
  return {
    available: true,
    analyze: async () => new Uint8Array(),
    segment: async () => null,
    plan: async () => { throw new Error("no plan"); },
    sample: async () => { throw new Error("no sample"); },
    pauseAnalysis: () => undefined,
    terminate: () => undefined,
    ...o,
  };
}
const MASK = { w: 2, h: 2, data: new Uint8Array(16).fill(200) };
const IMAGE = { width: 64, height: 32 } as unknown as CanvasImageSource;
const superseded = (): Error => Object.assign(new Error("replaced"), { code: "superseded" });

describe("masques vivants", () => {
  it("requête remplacée : le Worker reste la voie ; exact() la redemande", async () => {
    let calls = 0, mainCalls = 0;
    const worker = fakeWorkerClient({ segment: async () => { calls++; if (calls % 2) throw superseded(); return MASK; } });
    const lm = createLiveMasks({ worker, segmenter: async () => { mainCalls++; return null; }, touch: true, isPlaying: () => true });
    const m = await lm.exact("L", 1, IMAGE, null);
    assert.ok(m, "export : masque obtenu au deuxième essai");
    assert.equal(calls, 2);
    assert.equal(lm.preview("L", 2, IMAGE, null)?.t, 1);
    await tick(); await tick();
    assert.equal(calls, 3, "aperçu remplacé : rien cette fois");
    await new Promise((r) => setTimeout(r, 120));
    lm.preview("L", 3, IMAGE, null);
    await tick(); await tick();
    assert.equal(calls, 4, "toujours le Worker (pas de repli sur le fil principal)");
    assert.equal(mainCalls, 0);
    assert.equal(lm.status(), "ready");
  });

  it("repli sur le fil principal : délégué préféré demandé, marqueur GPU jusqu'au premier masque", async () => {
    const seen: (string | undefined)[] = [];
    let markedDuringLoad = false;
    const seg: SegmenterLike = { segment: () => ({ confidenceMasks: [{ width: 1, height: 1, getAsFloat32Array: () => new Float32Array([0.2]), close() { /* rien */ } }] }) } as unknown as SegmenterLike;
    const segmenter = async (o?: { delegate: "GPU" | "CPU" }): Promise<SegmenterLike> => { seen.push(o?.delegate); markedDuringLoad = ownMarker(); return seg; };
    const lm = createLiveMasks({ worker: null, segmenter, touch: false, isPlaying: () => false });
    assert.ok(await lm.exact("L", 1, IMAGE, null));
    assert.deepEqual(seen, ["GPU"]);
    assert.ok(markedDuringLoad);
    assert.equal(ownMarker(), false, "premier masque rendu : levé");
    forceCpu();
    const lm2 = createLiveMasks({ worker: null, segmenter, touch: false, isPlaying: () => false });
    assert.ok(await lm2.exact("L", 1, IMAGE, null));
    assert.deepEqual(seen, ["GPU", "CPU"]);
  });
});

/* ─────────────── Analyseur ─────────────── */

describe("analyseur : Worker ou fil principal", () => {
  it("échec dans le Worker ET sur le fil principal (réseau) : le Worker reste le premier choix", async () => {
    let calls = 0;
    const worker = fakeWorkerClient({ analyze: async () => { calls++; throw new FxWorkerError("The retouch models couldn't start here.", "mp-init"); } });
    const an = createAnalyzer({ worker });
    for (let i = 0; i < 3; i++) await assert.rejects(an.analyze(new Blob([new Uint8Array(8)], { type: "video/mp4" }), { level: "face" }));
    assert.equal(calls, 3);
    an.dispose();
  });

  it("Worker mort pendant le travail GPU : relancé une fois sur CPU, sans passer par le fil principal", async () => {
    const delegates: (string | undefined)[] = [];
    const worker = fakeWorkerClient({
      analyze: async (_src, o) => {
        delegates.push(o.delegate);
        if (delegates.length === 1) { forceCpu(); throw new FxWorkerError("boom", "worker-crash"); }
        return new Uint8Array([7]);
      },
    });
    const an = createAnalyzer({ worker });
    assert.deepEqual(Array.from(await an.analyze(blob(), { level: "body" })), [7]);
    assert.deepEqual(delegates, [undefined, "CPU"]);
    an.dispose();
  });
});

/* ─────────────── Plans ─────────────── */

function analysis(): FxAnalysis {
  return syntheticAnalysis({ n: 12, rate: 30, id: "body:rt", body: (k) => syntheticBody("front", { cx: SYN_W / 2, k, t: k / 30 }) });
}
const FX: ClipFx = { body: { waist: 60 } };

describe("plans : abandon", () => {
  it("abandonné quand plus personne ne l'attend (abandon transmis au Worker) ; un neuf ensuite", async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const resolvers: ((p: FxClipPlan) => void)[] = [];
    const worker = fakeWorkerClient({
      plan: (_id, _b, _fx, signal) => new Promise<FxClipPlan>((res, rej) => {
        signals.push(signal);
        resolvers.push(res);
        signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" })));
      }),
    });
    const engine = createFxEngineWith({}, { worker });
    const an = analysis();
    (engine as unknown as { analyses: Map<string, unknown> }).analyses.set(an.id, { an, bytes: new Uint8Array(4) });
    const a1 = new AbortController(), a2 = new AbortController();
    const p1 = engine.plans.ensure(an, FX, a1.signal), p2 = engine.plans.ensure(an, FX, a2.signal);
    await tick();
    assert.equal(signals.length, 1, "un seul calcul");
    a1.abort();
    await assert.rejects(p1, (e: unknown) => (e as Error).name === "AbortError");
    assert.equal(signals[0]!.aborted, false, "un appelant attend encore");
    a2.abort();
    await assert.rejects(p2, (e: unknown) => (e as Error).name === "AbortError");
    assert.equal(signals[0]!.aborted, true, "plus personne : le Worker est prévenu");
    const a3 = new AbortController();
    const p3 = engine.plans.ensure(an, FX, a3.signal);
    await tick();
    assert.equal(signals.length, 2, "nouveau calcul, pas l'ancien abandonné");
    // Un appelant sans signal garde le calcul jusqu'au bout.
    const kept = engine.plans.ensure(an, FX);
    a3.abort();
    await assert.rejects(p3);
    assert.equal(signals[1]!.aborted, false);
    const plan = { key: "k" } as unknown as FxClipPlan;
    resolvers[1](plan);
    assert.equal(await kept, plan);
    engine.dispose();
  });
});
