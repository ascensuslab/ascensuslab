/**
 * The photo editor's models off the page's own thread (SP1, 2026-12-22 — Bartolic: "try speeding up if u can", "we need
 * this to work fast and in real time"). One place that downloads a model, keeps it, and runs it, in three ways:
 *
 * - on the processor (its small WASM build), one worker per model;
 * - on the graphics chip (onnxruntime-web's WebGPU build), OFF since SF1 (`CHIP_ON`), one worker per model too;
 * - the page itself never loads the runtime any more, so nothing freezes while a model is read or runs.
 *
 * SF1 (2026-12-22, after the try-out page crashed Bartolic's MacBook Air): the first version kept all three models in one
 * graphics-chip worker for as long as the page was open, about 1 GB of its heap and more of the chip's memory, which on a
 * Mac is the same memory, and a picture he had left kept its place in the queue. Now:
 * - a worker is closed as soon as its model is done (`KEEP_MS`): its heap never shrinks, only closing gives it back;
 * - the workers alive together stay under `budgetMb()`: a model that does not fit waits until another one is closed;
 * - a picture that is left (`signal`) stops its models at once, also in the middle of a run;
 * - the chip stays off until this has been measured on a real small Mac.
 *
 * A downloaded model is kept in the browser's Cache Storage (`CACHE`): the files are 12 to 69 MB each, more than the HTTP
 * cache is sure to keep, so without this a new visit could download them again. Where Cache Storage is not allowed (a
 * sandboxed page, a full disk) it is a plain download.
 */

const ORT_VERSION = "1.31.1";
export const ORT_CDN = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist`;
/** bump the number when a model file changes under the same path: the older caches are dropped */
const CACHE = "ascensus-edit-models-1";

export type ModelInput = { type: "float32" | "uint8"; data: Float32Array | Uint8Array; dims: readonly number[] };
export type ModelStage = { step: "download"; pct: number | null } | { step: "prepare" } | { step: "run" };
/** read the best class per pixel instead of the raw numbers: over `roi` (in the output's own pixels) at outW × outH */
export type LabelRead = { roi: readonly [number, number, number, number]; outW: number; outH: number };
export type ModelOutput = { data: Float32Array | Uint8Array; dims: readonly number[] };

const WORKER_SRC = `
const CDN = ${JSON.stringify(ORT_CDN)}, CACHE = ${JSON.stringify(CACHE)};
let gpu = false, sessions = new Map(), queue = Promise.resolve();
function boot(onGpu) {
  gpu = onGpu;
  importScripts(CDN + (gpu ? "/ort.webgpu.min.js" : "/ort.wasm.min.js"));
  ort.env.wasm.wasmPaths = CDN + "/";
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = "error";
}
async function bytesOf(url, size, say) {
  let store = null;
  try {
    for (const k of await caches.keys()) if (k.startsWith("ascensus-edit-models-") && k !== CACHE) caches.delete(k);
    store = await caches.open(CACHE);
    const hit = await store.match(url);
    if (hit) { const kept = new Uint8Array(await hit.arrayBuffer()); if (!size || kept.length === size) return kept; }
  } catch { store = null; }
  const res = await fetch(url, { mode: "cors", credentials: "omit" });
  if (!res.ok) throw new Error("the model answered HTTP " + res.status);
  const total = Number(res.headers.get("content-length")) || size || 0;
  const reader = res.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    say({ step: "download", pct: total ? Math.min(99, Math.round((got / total) * 100)) : null });
  }
  if (size && got !== size) throw new Error("the model's download was cut short");
  const bytes = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { bytes.set(p, at); at += p.length; }
  if (store) store.put(url, new Response(bytes, { headers: { "content-length": String(got) } })).catch(() => {});
  return bytes;
}
function sessionOf(url, size, say) {
  let s = sessions.get(url);
  if (!s) {
    s = (async () => {
      const bytes = await bytesOf(url, size, say);
      say({ step: "prepare" });
      const make = () => ort.InferenceSession.create(bytes, { executionProviders: [gpu ? "webgpu" : "wasm"], graphOptimizationLevel: "all" });
      // the runtime prepares and runs one thing at a time; the downloads go side by side
      const made = queue.then(make, make);
      queue = made.then(() => {}, () => {});
      return made;
    })();
    sessions.set(url, s);
    s.catch(() => sessions.delete(url));
  }
  return s;
}
function labelsOf(t, read) {
  const C = t.dims[1], LH = t.dims[2], LW = t.dims[3], L = t.data, plane = LH * LW, { roi, outW, outH } = read;
  const labels = new Uint8Array(outW * outH);
  const sx = (roi[2] - roi[0]) / outW, sy = (roi[3] - roi[1]) / outH;
  for (let y = 0; y < outH; y++) {
    const fy = Math.min(LH - 1, Math.max(0, roi[1] + (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(LH - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < outW; x++) {
      const fx = Math.min(LW - 1, Math.max(0, roi[0] + (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx), x1 = Math.min(LW - 1, x0 + 1), wx = fx - x0;
      const a = y0 * LW + x0, b = y0 * LW + x1, c = y1 * LW + x0, d = y1 * LW + x1;
      const wa = (1 - wx) * (1 - wy), wb = wx * (1 - wy), wc = (1 - wx) * wy, wd = wx * wy;
      let best = 0, bv = -Infinity;
      for (let k = 0; k < C; k++) {
        const o = k * plane;
        const v = L[o + a] * wa + L[o + b] * wb + L[o + c] * wc + L[o + d] * wd;
        if (v > bv) { bv = v; best = k; }
      }
      labels[y * outW + x] = best;
    }
  }
  return labels;
}
self.onmessage = async (e) => {
  const { id, onGpu, url, size, inputs, read } = e.data;
  const say = (stage) => self.postMessage({ id, stage });
  try {
    if (!self.ort) boot(onGpu);
    const session = await sessionOf(url, size, say);
    if (!inputs) return self.postMessage({ id, data: new Uint8Array(0), dims: [0] });
    const run = async () => {
      say({ step: "run" });
      const feeds = {};
      session.inputNames.forEach((n, i) => { const t = inputs[i]; if (t) feeds[n] = new ort.Tensor(t.type, t.data, t.dims); });
      const out = await session.run(feeds), t = out[session.outputNames[0]];
      const data = read ? labelsOf(t, read) : t.data.slice(), dims = read ? [read.outH, read.outW] : [...t.dims];
      for (const k in out) out[k].dispose();
      return { data, dims };
    };
    const done = queue.then(run, run);
    queue = done.then(() => {}, () => {});
    const r = await done;
    self.postMessage({ id, data: r.data, dims: r.dims }, [r.data.buffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};
`;

/** The graphics chip for the models: not until it has run on a real 8 GB Mac (SF1). A test build turns it on. */
const CHIP_ON = process.env.NEXT_PUBLIC_EDIT_CHIP === "1";

/** a worker with nothing left to do is closed after this long: the next square of the same picture still finds it */
const KEEP_MS = 1500;

/** What the models may hold together, in MB. A phone or a small computer gets room for one model at a time. */
export function budgetMb(): number {
  return smallDevice() || single ? 500 : 850;
}
let single = false;
/** One model at a time from now on (VB1: a video reads for longer than a picture, beside a playing preview). */
export function oneModelAtATime(): void {
  single = true;
}

/** A phone, or a computer with 4 GB or less. */
export function smallDevice(): boolean {
  const memory = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  if (memory && memory <= 4) return true;
  return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
}

type Lane = { worker: Worker; mb: number; jobs: Set<(why: Error) => void>; closing: ReturnType<typeof setTimeout> | null };
const lanes = new Map<string, Lane>();
/** the models waiting for room, first come first served */
const line: { lane: string; mb: number; go: () => void }[] = [];
let nextId = 1;

/** May a model of `mb` start beside the ones that are open? Alone it always may. */
export function fitsBudget(open: readonly number[], mb: number, budget: number): boolean {
  return open.length === 0 || open.reduce((a, b) => a + b, 0) + mb <= budget;
}

function closeLane(name: string, why?: string): void {
  const l = lanes.get(name);
  if (!l) return;
  if (l.closing) clearTimeout(l.closing);
  l.worker.terminate();
  lanes.delete(name);
  for (const fail of [...l.jobs]) fail(new Error(why ?? "the model was closed"));
  nextInLine();
}

function openLane(name: string, mb: number): Lane {
  const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" }));
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  const l: Lane = { worker, mb, jobs: new Set(), closing: null };
  lanes.set(name, l);
  return l;
}

function nextInLine(): void {
  while (line.length) {
    const { lane, mb, go } = line[0];
    if (!lanes.has(lane)) {
      const room = () => fitsBudget([...lanes.values()].map((l) => l.mb), mb, budgetMb());
      // the ones that only wait for another job make room first
      for (const [name, l] of lanes) {
        if (room()) break;
        if (l.jobs.size) continue;
        if (l.closing) clearTimeout(l.closing);
        l.worker.terminate();
        lanes.delete(name);
      }
      if (!room()) return;
    }
    line.shift();
    go();
  }
}

export type ModelJob = {
  /** the worker it runs in, one per model */
  lane: string;
  /** on the graphics chip instead of the processor */
  onGpu?: boolean;
  /** what its worker holds at most, in MB, measured: its share of the budget */
  mb: number;
  url: string;
  /** its exact size in bytes: a cut download is not kept */
  size?: number;
  /** none = only get it ready */
  inputs?: ModelInput[];
  read?: LabelRead;
  onStage?: (s: ModelStage) => void;
  /** give up when one run takes longer than this (ms; the download and the preparation are not counted) */
  limitMs?: number;
  /** the picture was left: stop, also in the middle of a run */
  signal?: AbortSignal;
  /** how long its worker stays open for another job */
  keepMs?: number;
};

/** Runs a model (or only gets it ready) in its own worker, when there is room for it. Rejects when it can't: the caller
 *  has a way without it. */
export function runModel(job: ModelJob): Promise<ModelOutput> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const left = () => new Error("the picture was left");
    if (job.signal?.aborted) return reject(left());
    const start = () => {
      job.signal?.removeEventListener("abort", unqueue);
      const l = lanes.get(job.lane) ?? openLane(job.lane, job.mb);
      if (l.closing) clearTimeout(l.closing);
      l.closing = null;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const done = () => {
        if (timer) clearTimeout(timer);
        l.jobs.delete(fail);
        l.worker.removeEventListener("message", onMsg);
        l.worker.removeEventListener("error", onErr);
        job.signal?.removeEventListener("abort", stop);
        if (!l.jobs.size && lanes.get(job.lane) === l) {
          l.closing = setTimeout(() => closeLane(job.lane), job.keepMs ?? KEEP_MS);
          nextInLine();
        }
      };
      const fail = (why: Error) => {
        done();
        reject(why);
      };
      const stop = () => {
        // a run can't be interrupted, only its worker closed; another picture's job in it goes on
        if (l.jobs.size > 1) fail(left());
        else closeLane(job.lane, left().message);
      };
      const onMsg = (e: MessageEvent<{ id: number; stage?: ModelStage; data?: ModelOutput["data"]; dims?: number[]; error?: string }>) => {
        if (e.data.id !== id) return;
        if (e.data.stage) {
          job.onStage?.(e.data.stage);
          if (e.data.stage.step === "run" && job.limitMs) {
            timer = setTimeout(() => closeLane(job.lane, "the model took too long"), job.limitMs);
          }
          return;
        }
        done();
        if (e.data.data) resolve({ data: e.data.data, dims: e.data.dims ?? [] });
        else reject(new Error(e.data.error ?? "the model failed"));
      };
      // a broken worker is not reused
      const onErr = (e: ErrorEvent) => closeLane(job.lane, e.message || "the model's worker failed");
      l.jobs.add(fail);
      l.worker.addEventListener("message", onMsg);
      l.worker.addEventListener("error", onErr);
      job.signal?.addEventListener("abort", stop);
      const own = job.inputs?.map((t) => t.data.buffer) ?? [];
      l.worker.postMessage({ id, onGpu: Boolean(job.onGpu), url: job.url, size: job.size, inputs: job.inputs, read: job.read }, own as ArrayBuffer[]);
    };
    const mine = { lane: job.lane, mb: job.mb, go: start };
    const unqueue = () => {
      const at = line.indexOf(mine);
      if (at >= 0) line.splice(at, 1);
      reject(left());
      nextInLine();
    };
    job.signal?.addEventListener("abort", unqueue, { once: true });
    line.push(mine);
    nextInLine();
  });
}

type Gpu = { requestAdapter: (o?: { powerPreference?: string }) => Promise<{ features: { has: (f: string) => boolean }; info?: { isFallbackAdapter?: boolean }; isFallbackAdapter?: boolean } | null> };
let gpuPromise: Promise<boolean> | null = null;
/** May the models run on this computer's graphics chip? Asked once. */
export function gpuReady(): Promise<boolean> {
  if (!gpuPromise) {
    gpuPromise = (async () => {
      const gpu = (navigator as unknown as { gpu?: Gpu }).gpu;
      if (!CHIP_ON || !gpu || smallDevice()) return false;
      const a = await gpu.requestAdapter({ powerPreference: "high-performance" });
      return Boolean(a && a.features.has("shader-f16") && !a.isFallbackAdapter && !a.info?.isFallbackAdapter);
    })().catch(() => false);
  }
  return gpuPromise;
}

/** The chip gave a wrong or no answer: the processor from here on (until the page is loaded again). */
export function giveUpGpu(): void {
  gpuPromise = Promise.resolve(false);
}

/** Every one of these files is already in the browser's own store. */
export async function modelsKept(urls: readonly string[]): Promise<boolean> {
  try {
    const store = await caches.open(CACHE);
    for (const u of urls) if (!(await store.match(u))) return false;
    return true;
  } catch {
    return false;
  }
}
