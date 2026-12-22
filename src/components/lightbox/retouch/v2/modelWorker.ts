/**
 * The photo editor's models off the page's own thread (SP1, 2026-12-22 — Bartolic: "try speeding up if u can", "we need
 * this to work fast and in real time"). One place that downloads a model, keeps it, and runs it, in three ways:
 *
 * - on the graphics chip (onnxruntime-web's WebGPU build) when the browser gives pages one with half precision
 *   (`gpuReady`): her part map and the background fill share ONE worker, one run at a time;
 * - on the processor (its small WASM build) otherwise, one worker per model, as before;
 * - the page itself never loads the runtime any more, so nothing freezes while a model is read or runs.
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

const lanes = new Map<string, Worker>();
/** the lane's jobs still waiting: told when it goes */
const waiting = new Map<string, Set<(why: Error) => void>>();
let nextId = 1;

function laneFor(lane: string): Worker {
  let w = lanes.get(lane);
  if (!w) {
    const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" }));
    w = new Worker(url);
    URL.revokeObjectURL(url);
    lanes.set(lane, w);
  }
  return w;
}

function dropLane(lane: string, why: string): void {
  lanes.get(lane)?.terminate();
  lanes.delete(lane);
  const jobs = [...(waiting.get(lane) ?? [])];
  waiting.delete(lane);
  for (const fail of jobs) fail(new Error(why));
}

export type ModelJob = {
  /** the worker it runs in: jobs of one lane go one after the other. "gpu" = the graphics chip's */
  lane: string;
  url: string;
  /** its exact size in bytes: a cut download is not kept */
  size?: number;
  /** none = only get it ready */
  inputs?: ModelInput[];
  read?: LabelRead;
  onStage?: (s: ModelStage) => void;
  /** give up when one run takes longer than this (ms; the download and the preparation are not counted) */
  limitMs?: number;
};

/** Runs a model (or only gets it ready) in its lane's worker. Rejects when it can't: the caller has a way without it. */
export function runModel(job: ModelJob): Promise<ModelOutput> {
  const w = laneFor(job.lane);
  const id = nextId++;
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const fail = (why: Error) => {
      done();
      reject(why);
    };
    const jobs = waiting.get(job.lane) ?? new Set();
    waiting.set(job.lane, jobs.add(fail));
    const done = () => {
      if (timer) clearTimeout(timer);
      jobs.delete(fail);
      w.removeEventListener("message", onMsg);
      w.removeEventListener("error", onErr);
    };
    const onMsg = (e: MessageEvent<{ id: number; stage?: ModelStage; data?: ModelOutput["data"]; dims?: number[]; error?: string }>) => {
      if (e.data.id !== id) return;
      if (e.data.stage) {
        job.onStage?.(e.data.stage);
        if (e.data.stage.step === "run" && job.limitMs) {
          timer = setTimeout(() => dropLane(job.lane, "the model took too long"), job.limitMs);
        }
        return;
      }
      done();
      if (e.data.data) resolve({ data: e.data.data, dims: e.data.dims ?? [] });
      else reject(new Error(e.data.error ?? "the model failed"));
    };
    // a broken worker is not reused
    const onErr = (e: ErrorEvent) => dropLane(job.lane, e.message || "the model's worker failed");
    w.addEventListener("message", onMsg);
    w.addEventListener("error", onErr);
    const own = job.inputs?.map((t) => t.data.buffer) ?? [];
    w.postMessage({ id, onGpu: job.lane === "gpu", url: job.url, size: job.size, inputs: job.inputs, read: job.read }, own as ArrayBuffer[]);
  });
}

type Gpu = { requestAdapter: (o?: { powerPreference?: string }) => Promise<{ features: { has: (f: string) => boolean }; info?: { isFallbackAdapter?: boolean }; isFallbackAdapter?: boolean } | null> };
let gpuPromise: Promise<boolean> | null = null;
/** A real graphics chip with half precision, usable by this page. Asked once. */
export function gpuReady(): Promise<boolean> {
  if (!gpuPromise) {
    gpuPromise = (async () => {
      const gpu = (navigator as unknown as { gpu?: Gpu }).gpu;
      if (!gpu) return false;
      const a = await gpu.requestAdapter({ powerPreference: "high-performance" });
      return Boolean(a && a.features.has("shader-f16") && !a.isFallbackAdapter && !a.info?.isFallbackAdapter);
    })().catch(() => false);
  }
  return gpuPromise;
}

/** The chip gave a wrong or no answer: the processor from here on (until the page is loaded again). */
export function giveUpGpu(): void {
  gpuPromise = Promise.resolve(false);
  dropLane("gpu", "the graphics chip is not used any more");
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
