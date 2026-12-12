// Models run golden (docs/MODELS.md §3 B, 2026-10-06 — any model, for the agent) — offline, free: no provider, no R2,
// no Supabase. The provider's API is a stub (every https://api.atlascloud.ai call is answered here; a call nobody
// stubbed fails the test), the database is an in-memory fake (upscale-golden's), the bucket is a fake (poster-golden's:
// r2Client().send replaced) and a local http server plays "our storage" (CLOUDFLARE_R2_PUBLIC_URL → 127.0.0.1) and
// the provider's output URLs (/__src/…), so ffmpeg measures input clips and makes posters exactly as in prod. The
// catalog's three (getModel / validateInputs / estimateUsd — slice A) are hand-built fakes injected as deps; the key
// store, uploadMedia and postGenerate are the REAL ones (through the stub).
//   T  the transport: getPrediction on /model/result/ and /model/prediction/ — 2 outputs, { url } items, the nsfw
//      flags by index, the { data } wrapper and a flat body, one output = the old shape exactly; postGenerate on
//      generateAudio (exported); predictionDone; the webhook passes every output (the route's source)
//   P  the pure parts: runUploads / withUploadUrls / parseDataUri / inputExt / runLabel / submitWords / runWords /
//      mirrorFileType / isWanRow
//   S  startModelRun: the happy path (a /result video model, two upload fields — one own file, one data: URI): the
//      data: input stored first, THE ROW before any upload, every upload once with our bytes, the POST bytes =
//      { model, …inputs in order, webhook_url }, the stamp with run.sent; an image model (an uploads list, no
//      webhook); an audio model (generateAudio, no files); an input-length price (the clip measured, fetched once);
//      a list of { url, type } items; every refusal writes nothing; the 409 twin (before any put); a stamp that
//      fails → 500 naming the prediction; a refused key / a provider error / a failed upload / no time left → the
//      row failed with words that never name the provider, 502
//   W  RB1 (2026-10-07 — a workflow's raw `model` row read like a bespoke one): the character_id COLUMN (the happy path
//      above too) + params.run.characterName + the label "[kind] name · <character> · …"; params.characterIds (the
//      user's own only, Subject 1 = the character); params.analysisUsd from the input or extraParams (clamped, written
//      only when > 0, a bad one never passed through); a run about nobody writes no character_id key; the guard's
//      rowSpendUsd counts the key's line + the analysis once (failed: the analysis only); jobs.ts isFeedRun on the rows;
//      the FOLDER: a run about a character in characters/{user}/{character}/<videos|images|audio>/{id} (its data: inputs
//      too), about nobody generations/{user}/{id}; the settle mirrors output + still under the row's r2_prefix
//   R  the settle: 2 outputs → output_0.mp4 + output_1.mp4 (+ a still each), image_urls in order, params.run.outputs;
//      an octet-stream png → .png from the path; model/gltf-binary → .glb; nothing said → the kind's default; posters
//      for mp4 only; webhook + reconcile racing (one write); reconcile polling /model/result/ on the key it ran on; a
//      failed mirror keeps the row in flight (past 2 h: failed with words); the 90-min limit (a Wan row still fails
//      at 45); the orphan rule; a provider failure's words; a Wan row with 2 outputs still mirrors only output_0.mp4
//   npx tsx scripts/models-run-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { execFileSync } from "node:child_process";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";
import type { CatalogModel, FieldSpec } from "@/lib/models/types";

// throwaway settings, set before anything reads them (the client is never used for a request: send is replaced)
process.env.R2_ENDPOINT = "https://golden-account.r2.cloudflarestorage.com";
process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "golden-access-key";
process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "golden-secret-key";
process.env.R2_BUCKET = "golden-bucket";
process.env.ATLAS_KEY_SECRET = "models-run-golden-throwaway-secret";
delete process.env.ATLAS_WEBHOOK_BASE_URL;

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const IMMUTABLE = "public, max-age=31536000, immutable";
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";
const KEY_ID = "44444444-4444-4444-8444-444444444444";
const CHAR = "55555555-5555-4555-8555-555555555555";
const API = "https://api.atlascloud.ai/api/v1";
const HOOK = "https://www.realstagram.ai/api/webhooks/atlas";

// ── the fake bucket + the local server ("our storage" and the provider's output URLs) ──
type Stored = { body: Buffer; type?: string; cache?: string };
const bucket = new Map<string, Stored>();
const sources = new Map<string, { body: Buffer; type: string; status?: number }>(); // /__src/<name>
const events: string[] = []; // bucket puts, database writes and provider calls, in order
const gets = new Map<string, number>(); // GETs the local server answered, by path

async function toBuffer(body: unknown): Promise<Buffer> {
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (typeof body === "string") return Buffer.from(body);
  if (body && typeof (body as ReadableStream).getReader === "function") return Buffer.from(await new Response(body as ReadableStream).arrayBuffer());
  if (body && typeof (body as AsyncIterable<Uint8Array>)[Symbol.asyncIterator] === "function") {
    const parts: Buffer[] = [];
    for await (const c of body as AsyncIterable<Uint8Array>) parts.push(Buffer.from(c));
    return Buffer.concat(parts);
  }
  throw new Error(`fake bucket: a body it cannot read (${typeof body})`);
}
const { r2Client, mirrorFileType } = await import("@/lib/r2");
(r2Client() as Any).send = async (command: Any) => {
  const cmd: string = command.constructor.name;
  const input = command.input as Obj;
  const key = typeof input.Key === "string" ? input.Key : "";
  if (cmd === "HeadObjectCommand") {
    const o = bucket.get(key);
    if (!o) throw Object.assign(new Error("NotFound"), { name: "NotFound", $metadata: { httpStatusCode: 404 } });
    return { ContentLength: o.body.length, ContentType: o.type, $metadata: { httpStatusCode: 200 } };
  }
  if (cmd === "PutObjectCommand") {
    bucket.set(key, { body: await toBuffer(input.Body), type: input.ContentType as string, cache: input.CacheControl as string | undefined });
    events.push(`put ${key}`);
    return { ETag: '"golden"', $metadata: { httpStatusCode: 200 } };
  }
  throw new Error(`fake bucket: unexpected ${cmd}`);
};
const server = createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0].slice(1);
  if (req.method === "GET") gets.set(path, (gets.get(path) ?? 0) + 1);
  const src = path.startsWith("__src/") ? sources.get(path.slice("__src/".length)) : undefined;
  if (src?.status) {
    res.writeHead(src.status, { "content-type": "text/plain" });
    res.end("expired");
    return;
  }
  const obj = src ?? bucket.get(path);
  if (!obj) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  const type = obj.type || "application/octet-stream";
  const body = obj.body;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, body.length - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    if (start >= body.length) {
      res.writeHead(416, { "content-range": `bytes */${body.length}` });
      res.end();
      return;
    }
    res.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${body.length}` });
    res.end(req.method === "HEAD" ? undefined : body.subarray(start, end + 1));
    return;
  }
  res.writeHead(200, { "content-type": type, "accept-ranges": "bytes", "content-length": body.length });
  res.end(req.method === "HEAD" ? undefined : body);
});
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const LOCAL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
process.env.CLOUDFLARE_R2_PUBLIC_URL = LOCAL;

// ── the fetch: the provider's API stubbed, our storage + the output URLs real (the local server) ──
type Call = { url: string; method: string; headers: Record<string, string>; body: string | null; file?: { name: string; type: string; bytes: Buffer } };
const calls: Call[] = [];
type ApiStub = (url: string, call: Call) => Response | Promise<Response> | undefined;
const realFetch = globalThis.fetch;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
let upN = 0;
let predN = 0;
const defaultApi: ApiStub = (url, c) => {
  if (url === `${API}/model/uploadMedia`) {
    upN++;
    return json(200, { code: 200, data: { download_url: `https://provider-files.example/${upN}-${c.file?.name}` } });
  }
  if (/\/model\/generate(Video|Image|Audio)$/.test(url)) {
    predN++;
    return json(200, { code: 200, data: { id: `pred-${predN}` } });
  }
  return undefined;
};
let api: ApiStub = defaultApi;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith(API)) {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
    const c: Call = { url, method: init?.method ?? "GET", headers, body: typeof init?.body === "string" ? init.body : null };
    if (init?.body instanceof FormData) {
      const f = init.body.get("file") as File;
      c.file = { name: f.name, type: f.type, bytes: Buffer.from(await f.arrayBuffer()) };
    }
    calls.push(c);
    events.push(`api ${url.slice(API.length)}`);
    const r = await api(url, c);
    if (!r) throw new Error(`unstubbed provider call: ${c.method} ${url}`);
    return r;
  }
  if (url.startsWith(LOCAL + "/")) return realFetch(input, init);
  throw new Error(`unstubbed fetch: ${url}`);
}) as typeof fetch;

const atlas = await import("@/lib/atlas");
const { getPrediction, postGenerate, predictionDone } = atlas;
const run = await import("@/lib/models/run");
const settle = await import("@/lib/wanSettle");
const { isWanRow, runWords, settleWanGeneration, MODEL_RUN_TIMEOUT_MS } = settle;
const { reconcileUserGenerations } = await import("@/lib/generations");
const types = await import("@/lib/models/types");

// the files (ffmpeg, as the other goldens make them)
const tmp = mkdtempSync(join(tmpdir(), "models-run-golden-"));
const ff = (args: string[]) => execFileSync(ffmpegPath as unknown as string, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
ff(["-f", "lavfi", "-i", "testsrc=size=320x180:rate=10", "-t", "1", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", join(tmp, "land.mp4")]);
ff(["-f", "lavfi", "-i", "testsrc=size=180x320:rate=10", "-t", "1", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(tmp, "port.mp4")]);
ff(["-f", "lavfi", "-i", "testsrc=size=64x114:rate=10", "-t", "2", "-c:v", "mpeg4", "-pix_fmt", "yuv420p", join(tmp, "clip.mp4")]);
ff(["-f", "lavfi", "-i", "testsrc=size=48x48:rate=1", "-frames:v", "1", join(tmp, "face.jpg")]);
ff(["-f", "lavfi", "-i", "testsrc=size=24x24:rate=1", "-frames:v", "1", join(tmp, "dot.png")]);
const LAND = readFileSync(join(tmp, "land.mp4"));
const PORT = readFileSync(join(tmp, "port.mp4"));
// OP12 D2 (2026-12-08): a stored video's moov is moved first (the provider's bytes otherwise kept) — land.mp4 has its moov
// last, so its mirror = LAND with the moov moved (same length); port.mp4 is already fast start. Repinned by MU1.
const { moveMoovFirst } = await import("@/lib/faststart");
const LAND_STORED = moveMoovFirst(LAND).buffer ?? LAND;
const CLIP = readFileSync(join(tmp, "clip.mp4"));
const FACE = readFileSync(join(tmp, "face.jpg"));
const DOT = readFileSync(join(tmp, "dot.png"));
rmSync(tmp, { recursive: true, force: true });
const GLB = Buffer.concat([Buffer.from("glTF"), Buffer.alloc(60, 7)]);
const MP3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(200, 1)]);
const DOT_URI = `data:image/png;base64,${DOT.toString("base64")}`;
const isJpeg = (b: Buffer | undefined) => !!b && b[0] === 0xff && b[1] === 0xd8;

// our storage: the user's uploads (and one of another user's)
const own = (p: string) => `${LOCAL}/uploads/${UID}/${p}`;
bucket.set(`uploads/${UID}/face.jpg`, { body: FACE, type: "image/jpeg" });
bucket.set(`uploads/${UID}/a.png`, { body: DOT, type: "image/png" });
bucket.set(`uploads/${UID}/clip.mp4`, { body: CLIP, type: "video/mp4" });
bucket.set(`uploads/${UID}/fake.mp4`, { body: Buffer.from("not a video at all ".repeat(20)), type: "video/mp4" });
bucket.set(`uploads/${OTHER}/face.jpg`, { body: FACE, type: "image/jpeg" });
// the provider's outputs
sources.set("out0.mp4", { body: LAND, type: "video/mp4" });
sources.set("out1.mp4", { body: PORT, type: "video/mp4" });
sources.set("still.png", { body: DOT, type: "application/octet-stream" });
sources.set("asset", { body: GLB, type: "model/gltf-binary" });
sources.set("speech", { body: MP3, type: "application/octet-stream" });
sources.set("expired.mp4", { body: Buffer.alloc(0), type: "video/mp4", status: 403 });
const out = (name: string) => `${LOCAL}/__src/${name}`;

// ── T. the transport ─────────────────────────────────────────────────────────
{
  const two = { status: "completed", outputs: ["https://cdn.example/a.mp4", "https://cdn.example/b.mp4"], has_nsfw_contents: [false, true] };
  const cases: { name: string; path?: "prediction" | "result"; res: () => Response; want: Obj; at: string }[] = [
    { name: "/result, { data } wrapper, 2 URL outputs + flags", path: "result", res: () => json(200, { code: 200, data: two }),
      want: { state: "done", url: "https://cdn.example/a.mp4", nsfw: false, urls: two.outputs, nsfwEach: [false, true] }, at: "/model/result/p1" },
    { name: "/result, a FLAT body, { url } items, one flag", path: "result",
      res: () => json(200, { status: "succeeded", outputs: [{ url: "https://cdn.example/x.png" }, { url: "https://cdn.example/y.png" }], has_nsfw_contents: [true] }),
      want: { state: "done", url: "https://cdn.example/x.png", nsfw: true, urls: ["https://cdn.example/x.png", "https://cdn.example/y.png"], nsfwEach: [true, false] }, at: "/model/result/p1" },
    { name: "/prediction (the default), { data }, 2 outputs", res: () => json(200, { data: two }),
      want: { state: "done", url: "https://cdn.example/a.mp4", nsfw: false, urls: two.outputs, nsfwEach: [false, true] }, at: "/model/prediction/p1" },
    { name: "/prediction, a flat body, 2 { url } items", path: "prediction", res: () => json(200, { ...two, outputs: two.outputs.map((url) => ({ url })) }),
      want: { state: "done", url: "https://cdn.example/a.mp4", nsfw: false, urls: two.outputs, nsfwEach: [false, true] }, at: "/model/prediction/p1" },
    { name: "one output → the old shape exactly (no urls / nsfwEach)", path: "result", res: () => json(200, { data: { status: "completed", outputs: ["https://cdn.example/o.mp4"] } }),
      want: { state: "done", url: "https://cdn.example/o.mp4", nsfw: false }, at: "/model/result/p1" },
    { name: "a junk item skipped, each flag stays with ITS output", path: "result",
      res: () => json(200, { data: { status: "completed", outputs: [null, "https://cdn.example/b.png", { url: "https://cdn.example/c.png" }], has_nsfw_contents: [true, false, true] } }),
      want: { state: "done", url: "https://cdn.example/b.png", nsfw: false, urls: ["https://cdn.example/b.png", "https://cdn.example/c.png"], nsfwEach: [false, true] }, at: "/model/result/p1" },
    { name: "completed with no output → failed", path: "result", res: () => json(200, { data: { status: "completed", outputs: [] } }),
      want: { state: "failed", error: "completed with no output" }, at: "/model/result/p1" },
    { name: "/result HTTP 400 + a flat failed task → failed, its words", path: "result", res: () => json(400, { status: "failed", error: "Kling: bad image" }),
      want: { state: "failed", error: "Kling: bad image" }, at: "/model/result/p1" },
    { name: "/result HTTP 404 without a task → error (transient), the path named", path: "result", res: () => json(404, { code: 404, message: "not found" }),
      want: { state: "error", error: "atlas /result 404" }, at: "/model/result/p1" },
    { name: "/result processing → processing", path: "result", res: () => json(200, { data: { status: "processing" } }), want: { state: "processing" }, at: "/model/result/p1" },
  ];
  for (const c of cases) {
    calls.length = 0;
    api = (url) => (url === `${API}${c.at}` ? c.res() : undefined);
    const got = c.path ? await getPrediction("stub-key", "p1", c.path) : await getPrediction("stub-key", "p1");
    check(`T getPrediction ${c.name}`, eq(got, c.want) && calls[0]?.url === `${API}${c.at}` && calls[0]?.headers.authorization === "Bearer stub-key", { got, url: calls[0]?.url });
  }
  check("T predictionDone: nothing → failed", eq(predictionDone(undefined, undefined), { state: "failed", error: "completed with no output" }));
  check("T predictionDone: one string → the old shape", eq(predictionDone(["u"], [true]), { state: "done", url: "u", nsfw: true }));

  calls.length = 0;
  api = (url) => (url === `${API}/model/generateAudio` ? json(200, { code: 200, data: { id: "aud-1" } }) : undefined);
  const wire = JSON.stringify({ model: "minimax/speech-2.6-hd", text: "Hi", voice_id: "Wise_Woman" });
  const a = await postGenerate("stub-key", "generateAudio", wire, 5_000);
  check("T postGenerate (exported) on generateAudio: the body as given, the id back", a.ok && a.id === "aud-1" && calls.length === 1 &&
    calls[0].method === "POST" && calls[0].body === wire && calls[0].headers["content-type"] === "application/json", { a, calls });

  const hook = readFileSync(join(ROOT, "src/app/api/webhooks/atlas/route.ts"), "utf8");
  check("T the webhook passes every output (predictionDone on the event's outputs + flags)",
    /predictionDone\(p\.outputs, p\.has_nsfw_contents\)/.test(hook) && !/p\.outputs\[0\]/.test(hook));
  api = defaultApi;
}

// ── P. the pure parts ────────────────────────────────────────────────────────
const F = (f: Partial<FieldSpec> & Pick<FieldSpec, "name" | "kind">): FieldSpec => ({ label: f.name, description: "", required: false, ...f });
const price = (category: string, usd: number, unit: string) => ({
  category, label: "", lowestText: "", discount: 1,
  rows: [{ label: "Default", unit, usd, officialUsd: usd, discountText: "", estimated: false, quoteDefaults: null }],
});
const modelOf = (o: Partial<CatalogModel> & Pick<CatalogModel, "id" | "name" | "kind" | "task" | "endpoint" | "resultPath" | "fields" | "price">): CatalogModel => ({
  provider: "atlas", profile: "", family: "", vendor: "", tags: [], developer: false, schemaUrl: "", exampleUrl: null, readmeUrl: null, coverUrl: null, exampleInputs: null, ...o,
});
const idField = (id: string) => F({ name: "model", kind: "text", required: true, hidden: true, forced: id });
const VIDEO = modelOf({
  id: "kwaivgi/kling-v3.0-pro/image-to-video", name: "Kling v3.0 Pro Image-to-Video", kind: "video", task: "image-to-video",
  endpoint: "generateVideo", resultPath: "result", price: price("output_duration", 0.095, "/s"), curated: { vertical: ["influencer"] },
  fields: [
    idField("kwaivgi/kling-v3.0-pro/image-to-video"),
    F({ name: "prompt", kind: "textarea", required: true }),
    F({ name: "image", kind: "upload", accept: "image", required: true }),
    F({ name: "end_image", kind: "upload", accept: "image" }),
    F({ name: "duration", kind: "select", options: [{ value: 5, label: "5" }, { value: 10, label: "10" }], default: 5 }),
    F({ name: "enable_sync_mode", kind: "boolean", hidden: true, forced: false }),
  ],
});
const IMAGE = modelOf({
  id: "google/nano-banana-2/edit-developer", name: "Nano Banana 2 Edit Developer", kind: "image", task: "image-to-image",
  endpoint: "generateImage", resultPath: "prediction", price: price("image_count", 0.028, "/pic"),
  fields: [
    idField("google/nano-banana-2/edit-developer"),
    F({ name: "prompt", kind: "textarea", required: true }),
    F({ name: "images", kind: "uploads", accept: "image", required: true, minItems: 1, maxItems: 14 }),
    F({ name: "num_images", kind: "integer", min: 1, max: 4 }),
    F({ name: "enable_base64_output", kind: "boolean", hidden: true, forced: false }),
  ],
});
const AUDIO = modelOf({
  id: "minimax/speech-2.6-hd", name: "MiniMax Speech 2.6 HD", kind: "audio", task: "text-to-speech",
  endpoint: "generateAudio", resultPath: "prediction", price: price("character", 0.1, "/1K chars"),
  fields: [idField("minimax/speech-2.6-hd"), F({ name: "text", kind: "textarea", required: true }), F({ name: "voice_id", kind: "text" })],
});
const CLIPPER = modelOf({
  id: "byteplus/video/upscaler", name: "Video Upscaler", kind: "video", task: "video-to-video",
  endpoint: "generateVideo", resultPath: "prediction", price: price("input_media_duration", 0.003, "/s"),
  fields: [idField("byteplus/video/upscaler"), F({ name: "video", kind: "upload", accept: "video", required: true }), F({ name: "resolution", kind: "text" })],
});
const REFS = modelOf({
  id: "alibaba/wan-3.0-prime/reference-to-video", name: "Wan 3.0 Prime Reference-to-Video", kind: "video", task: "reference-to-video",
  endpoint: "generateVideo", resultPath: "prediction", price: price("output_duration", 0.1, "/s"),
  fields: [
    idField("alibaba/wan-3.0-prime/reference-to-video"),
    F({ name: "prompt", kind: "textarea", required: true }),
    F({ name: "refers", kind: "uploads", accept: "any", itemObject: { urlKey: "url", typeKey: "type" } }),
  ],
});
const LISTED = modelOf({ ...AUDIO, id: "someone/odd-one", name: "Odd One", unsupported: "a result path we cannot read" });
const MODELS = new Map([VIDEO, IMAGE, AUDIO, CLIPPER, REFS, LISTED].map((m) => [m.id, m]));
{
  const body = { model: REFS.id, prompt: "p", refers: [{ url: own("face.jpg"), type: "image" }, { url: own("clip.mp4"), type: "video" }, { url: "", type: "image" }] };
  const ups = run.runUploads(REFS, body);
  check("P runUploads: { url, type } items, the type read, an empty one skipped", eq(ups, [
    { field: "refers", index: 0, urlKey: "url", value: own("face.jpg"), accept: "image" },
    { field: "refers", index: 1, urlKey: "url", value: own("clip.mp4"), accept: "video" },
  ]), ups);
  const re = run.withUploadUrls(body, ups, ["U0", "U1"]);
  check("P withUploadUrls: replaced in place, the rest and the key order kept, the input untouched",
    eq(re, { model: REFS.id, prompt: "p", refers: [{ url: "U0", type: "image" }, { url: "U1", type: "video" }, { url: "", type: "image" }] }) &&
    body.refers[0].url === own("face.jpg"), re);
  const v = run.runUploads(VIDEO, { model: VIDEO.id, prompt: "x", image: own("face.jpg"), end_image: DOT_URI, duration: 5 });
  check("P runUploads: two single-upload fields in field order", eq(v.map((u) => [u.field, u.index, u.urlKey]), [["image", null, null], ["end_image", null, null]]));
  const i = run.runUploads(IMAGE, { images: [own("a.png"), own("face.jpg")] });
  check("P runUploads: a list of strings, indexed", eq(i.map((u) => [u.field, u.index, u.accept]), [["images", 0, "image"], ["images", 1, "image"]]));
  check("P withUploadUrls: a list of strings", eq(run.withUploadUrls({ images: ["a", "b"], n: 1 }, i, ["A", "B"]), { images: ["A", "B"], n: 1 }));
  check("P isRunClip: a video slot; on an \"any\" slot a video URL or a data:video URI; never a picture",
    run.isRunClip({ accept: "video", value: own("x.png") }) && run.isRunClip({ accept: "any", value: own("clip.mp4") }) &&
    run.isRunClip({ accept: "any", value: "data:video/mp4;base64,AAAA" }) && !run.isRunClip({ accept: "any", value: DOT_URI }) &&
    !run.isRunClip({ accept: "image", value: own("clip.mp4") }) && !run.isRunClip({ accept: "any", value: own("a.png") }));

  const d = run.parseDataUri(DOT_URI);
  check("P parseDataUri: base64 png → bytes + type", !!d && d.bytes.equals(DOT) && d.contentType === "image/png");
  check("P parseDataUri: percent-encoded text", eq(run.parseDataUri("data:text/plain,hi%20there")?.bytes.toString(), "hi there"));
  check("P parseDataUri: no comma / empty → null", run.parseDataUri("data:image/png;base64") === null && run.parseDataUri("data:image/png;base64,") === null);
  check("P inputExt: known type, plain subtype, the slot's default, any → bin",
    run.inputExt("image/jpeg", "image") === "jpg" && run.inputExt("image/avif", "image") === "avif" &&
    run.inputExt("application/x-thing+zip", "video") === "mp4" && run.inputExt("", "any") === "bin" && run.inputExt("audio/wav", "audio") === "wav");
  check("P runLabel: [kind] name · the prompt's first 80 chars, whitespace folded",
    run.runLabel(VIDEO, { prompt: `  a  woman\nwalks ${"x".repeat(100)}` }) === `[video] Kling v3.0 Pro Image-to-Video · ${`a woman walks ${"x".repeat(100)}`.slice(0, 80)}`);
  check("P runLabel: the text (TTS), none at all", run.runLabel(AUDIO, { text: "Hello" }) === "[audio] MiniMax Speech 2.6 HD · Hello" &&
    run.runLabel(IMAGE, {}) === "[image] Nano Banana 2 Edit Developer");
  check("P submitWords: a refused key → the Keys page", run.submitWords({ error: "atlas 401: no", httpStatus: 401 }, "Main") ===
    'The key "Main" was refused (HTTP 401) — check it on the Keys page. Nothing was generated.');
  check("P submitWords: an HTTP answer / no answer / no id — never the provider's name",
    run.submitWords({ error: 'atlas 400: {"msg":"prompt too long"}', httpStatus: 400 }, "k") === 'The provider answered HTTP 400: {"msg":"prompt too long"}' &&
    run.submitWords({ error: "atlas submit failed: fetch failed" }, "k") === "The run could not be sent: fetch failed" &&
    run.submitWords({ error: "atlas returned no prediction id: {}" }, "k") === "The provider returned no prediction id: {}");
  check("P runWords: the transport's names rewritten", runWords("canceled at Atlas") === "canceled at the provider" &&
    runWords("could not reach Atlas Cloud") === "could not reach the provider" && runWords("atlas /result 500") === "provider /result 500" &&
    runWords("Atlas took the file") === "the provider took the file");

  const mt = (t: string, u: string, k: "video" | "image" | "audio") => mirrorFileType(t, u, k);
  check("P mirrorFileType: a known type wins", eq(mt("video/mp4", "https://x/y.bin", "video"), { ext: "mp4", contentType: "video/mp4" }) &&
    eq(mt("image/webp; charset=binary", "https://x/y", "image"), { ext: "webp", contentType: "image/webp" }));
  check("P mirrorFileType: octet-stream → the path's known extension (+ its type)", eq(mt("application/octet-stream", "https://x/y.png?sig=1", "image"), { ext: "png", contentType: "image/png" }) &&
    eq(mt("", "https://x/a/b.JPEG", "image"), { ext: "jpg", contentType: "image/jpeg" }));
  check("P mirrorFileType: model/gltf-binary → glb", eq(mt("model/gltf-binary", "https://x/asset", "image"), { ext: "glb", contentType: "model/gltf-binary" }));
  check("P mirrorFileType: nothing known → the kind's default", eq(mt("application/octet-stream", "https://x/y.exe", "video"), { ext: "mp4", contentType: "video/mp4" }) &&
    eq(mt("binary/octet-stream", "https://x/y", "audio"), { ext: "mp3", contentType: "audio/mpeg" }) && eq(mt("", "not a url", "image"), { ext: "png", contentType: "image/png" }));
  check("P mirrorFileType: avif / flac known (EXT_BY_TYPE, 2026-10-07)", eq(mt("image/avif", "https://x/y", "image"), { ext: "avif", contentType: "image/avif" }) &&
    eq(mt("audio/flac", "https://x/y", "audio"), { ext: "flac", contentType: "audio/flac" }) && eq(mt("application/octet-stream", "https://x/y.avif", "image"), { ext: "avif", contentType: "image/avif" }));
  // H1 (2026-10-24, S2): a type storage does not take (SVG, HTML …) is never kept — the extension's media type stands in
  check("P mirrorFileType: an unknown type storage does not take → the key's default AND its type (H1: never image/svg+xml)", eq(mt("image/svg+xml", "https://x/y.svg", "image"), { ext: "png", contentType: "image/png" }));

  const runP = { run: { model: "m", kind: "video", endpoint: "generateVideo", inputs: {}, estimate: { usd: 0.1 } } };
  check("P isWanRow: a run row still uploading (no prediction) — the orphan rule sees it", isWanRow({ provider_job_id: null, params: runP }));
  check("P isWanRow: params.run without an estimate is not one", !isWanRow({ provider_job_id: null, params: { run: { model: "m", kind: "video", endpoint: "generateVideo", inputs: {} } } }));
  check("P MODEL_RUN_TIMEOUT_MS = 90 min", MODEL_RUN_TIMEOUT_MS === 90 * 60_000);
}

// ── the fake database (upscale-golden's builder) ─────────────────────────────
type Row = Obj;
type Write = { table: string; op: string; patch?: Obj; matched: number };
class FakeDb {
  tables: Record<string, Row[]> = { generations: [], provider_keys: [], characters: [] };
  writes: Write[] = [];
  clock = Date.now();
  failUpdate: (patch: Obj) => boolean = () => false;
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private filters: ((r: Row) => boolean)[] = [];
  private payload: Obj = {};
  private want: "many" | "single" | "maybe" = "many";
  private ord: { col: string; asc: boolean } | null = null;
  private lim = Infinity;
  constructor(private db: FakeDb, private table: string) {}
  select() { return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.ord = { col, asc: o?.ascending !== false }; return this; }
  limit(n: number) { this.lim = n; return this; }
  single() { this.want = "single"; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  insert(row: Obj) { this.op = "insert"; this.payload = row; return this; }
  update(patch: Obj) { this.op = "update"; this.payload = patch; return this; }
  delete() { this.op = "delete"; return this; }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return new Promise<{ data: unknown; error: unknown }>((res) => setImmediate(() => res(this.run()))).then(ok, no);
  }
  private run(): { data: unknown; error: unknown } {
    const t = (this.db.tables[this.table] ??= []);
    const clone = (r: Row) => JSON.parse(JSON.stringify(r)) as Row;
    if (this.op === "insert") {
      if (t.some((r) => r.id === this.payload.id)) return { data: null, error: { code: "23505", message: "duplicate key" } };
      this.db.clock += 1;
      const row = { provider_job_id: null, image_urls: null, error: null, completed_at: null, archived_at: null, character_id: null,
        created_at: new Date(this.db.clock).toISOString(), ...this.payload };
      t.push(row);
      this.db.writes.push({ table: this.table, op: "insert", patch: this.payload, matched: 1 });
      events.push(`db insert ${this.table}`);
      return { data: this.want === "many" ? [clone(row)] : clone(row), error: null };
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      if (this.db.failUpdate(this.payload)) return { data: null, error: { message: "stub: the database said no" } };
      for (const r of hit) Object.assign(r, JSON.parse(JSON.stringify(this.payload)));
      this.db.writes.push({ table: this.table, op: "update", patch: this.payload, matched: hit.length });
      events.push(`db update ${String(this.payload.status)} ${hit.length}`);
      return { data: hit.map(clone), error: null };
    }
    if (this.op === "delete") {
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      this.db.writes.push({ table: this.table, op: "delete", matched: hit.length });
      return { data: hit.map(clone), error: null };
    }
    let rows = hit.map(clone);
    if (this.ord) {
      const { col, asc } = this.ord;
      rows.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
    }
    rows = rows.slice(0, this.lim);
    if (this.want === "many") return { data: rows, error: null };
    if (this.want === "single" && rows.length !== 1) return { data: null, error: { message: `${rows.length} rows` } };
    return { data: rows[0] ?? null, error: null };
  }
}
/** a key row as atlasKeyStore stores it (v1:base64(iv|tag|ct), AES-256-GCM on sha256(ATLAS_KEY_SECRET)) */
function keyRow(userId: string, id: string, plain: string, active = true): Row {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.ATLAS_KEY_SECRET!).digest(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return { id, user_id: userId, provider: "atlas", name: "Test key", key_last4: plain.slice(-4), active, created_at: "2026-09-01T00:00:00Z", deleted_at: null,
    key_ciphertext: `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")}` };
}
const asAdmin = (db: FakeDb) => db as unknown as Parameters<typeof settleWanGeneration>[0];
const fresh = (withKey = true) => {
  const db = new FakeDb();
  if (withKey) db.tables.provider_keys.push(keyRow(UID, KEY_ID, "stub-key-run-1234"));
  db.tables.characters.push({ id: CHAR, user_id: UID }, { id: "66666666-6666-4666-8666-666666666666", user_id: OTHER });
  return db;
};

// ── S. startModelRun ─────────────────────────────────────────────────────────
// the catalog's three (slice A's) as fakes: getModel by id, a validator that keeps the contract's shape (forced +
// given values in FieldSpec order, `model` first; unknown / hidden keys and missing required ones refused), a price
const estimateCalls: { model: string; opts: unknown }[] = [];
const deps = {
  getModel: async (id: string) => {
    if (id === "boom/schema") throw new Error("the schema did not come in 10 s (Atlas)");
    return MODELS.get(id) ?? null;
  },
  validateInputs: (model: CatalogModel, inputs: Obj) => {
    const errors: string[] = [];
    const byName = new Map(model.fields.map((f) => [f.name, f]));
    for (const k of Object.keys(inputs)) if (!byName.get(k) || byName.get(k)!.hidden) errors.push(`${k}: not an input of this model`);
    for (const f of model.fields) if (f.required && !f.hidden && inputs[f.name] === undefined) errors.push(`${f.name}: required`);
    if (errors.length) return { ok: false as const, errors };
    const body: Obj = {};
    for (const f of model.fields) {
      if (f.forced !== undefined) body[f.name] = f.forced;
      else if (inputs[f.name] !== undefined) body[f.name] = inputs[f.name];
    }
    return { ok: true as const, body, uploads: [] };
  },
  estimateUsd: (model: CatalogModel, body: Obj, opts?: { inputSeconds?: number }) => {
    estimateCalls.push({ model: model.id, opts });
    const row = model.price.rows[0];
    const units = model.price.category === "input_media_duration" ? (opts?.inputSeconds ?? 0)
      : model.price.category === "output_duration" ? Number(body.duration ?? 5)
        : model.price.category === "image_count" ? Number(body.num_images ?? 1) : 1;
    const usd = Math.round(row.usd * units * 1e6) / 1e6;
    return { usd, row: row.label, unit: row.unit, units, estimated: false, text: `${row.label} · $${row.usd} ${row.unit} × ${units} ≈ $${usd.toFixed(2)}` };
  },
};
const start = (db: FakeDb, input: Obj, extra: Any = {}) =>
  run.startModelRun(asAdmin(db), UID, input as Any, { ...deps, ...extra });
const gens = (db: FakeDb) => db.tables.generations as Any[];
const apiCalls = (part: string) => calls.filter((c) => c.url.includes(part));
const reset = () => {
  calls.length = 0;
  events.length = 0;
  upN = 0;
  predN = 0;
  api = defaultApi;
};

// the happy path — a /result video model, two upload fields (one own file, one data: URI), the webhook on
{
  reset();
  process.env.ATLAS_WEBHOOK_BASE_URL = "https://www.realstagram.ai";
  const db = fresh();
  const CARD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const r = await start(db, {
    model: VIDEO.id, id: CARD.toUpperCase(), note: "  Daniel's first Kling  ", characterId: CHAR,
    inputs: { prompt: "a woman walks into the sea", image: own("face.jpg"), end_image: DOT_URI, duration: 10 },
  }, {});
  delete process.env.ATLAS_WEBHOOK_BASE_URL;
  const g = gens(db)[0];
  // a run about a character lives in the character's folder (RB1 — Fable, 2026-10-07: "exactly as the bar does")
  const prefix = `characters/${UID}/${CHAR}/videos/${CARD}`;
  const stored = `${LOCAL}/${prefix}/input_1.png`;
  check("S ok: the card's id (lower-cased), the prediction, the estimate", r.ok && r.generationId === CARD && r.jobRef === "atlas:pred-1" &&
    r.usd === 0.95 && r.estimate.units === 10 && gens(db).length === 1, r);
  check("S the data: input stored first: input_1.png, its bytes, image/png, immutable",
    bucket.get(`${prefix}/input_1.png`)?.body.equals(DOT) === true && bucket.get(`${prefix}/input_1.png`)?.type === "image/png" &&
    bucket.get(`${prefix}/input_1.png`)?.cache === IMMUTABLE);
  check("S the row as the contract says", g && g.status === "processing" && g.endpoint === "atlas" && g.sampler_backend === "atlas" &&
    g.mode === "model" && g.model === VIDEO.id && g.prompt === "[video] Kling v3.0 Pro Image-to-Video · a woman walks into the sea" &&
    // RB1 (2026-10-07): a run about a character sets the character_id COLUMN (it was params.run.characterId only)
    g.r2_prefix === prefix && g.atlas_key_id === KEY_ID && g.character_id === CHAR && db.writes[0]?.op === "insert" && db.writes[0]?.patch?.character_id === CHAR, g);
  const p = g?.params ?? {};
  check("S params: atlasUsd = the estimate, atlasKey snapshot, creditCost 0", p.atlasUsd === 0.95 && eq(p.atlasKey, { id: KEY_ID, name: "Test key", last4: "1234" }) && p.creditCost === 0, p);
  check("S params.run: the model, its name / kind / task / endpoint / result path, the note trimmed, the character, the vertical",
    p.run?.model === VIDEO.id && p.run.name === VIDEO.name && p.run.kind === "video" && p.run.task === "image-to-video" &&
    p.run.endpoint === "generateVideo" && p.run.resultPath === "result" && p.run.note === "Daniel's first Kling" &&
    p.run.characterId === CHAR && eq(p.run.vertical, ["influencer"]) && eq(p.run.estimate, r.ok ? r.estimate : null), p.run);
  check("S params.run.inputs = OUR URLs, no model / hidden keys", eq(p.run?.inputs, { prompt: "a woman walks into the sea", image: own("face.jpg"), end_image: stored, duration: 10 }), p.run?.inputs);
  check("S readRunParams reads the row back", types.readRunParams(p)?.resultPath === "result" && types.isModelRunRow(g));
  const ups = apiCalls("/model/uploadMedia");
  check("S every file uploaded once, in body order, with OUR bytes", ups.length === 2 && ups[0].file?.bytes.equals(FACE) === true &&
    ups[0].file?.name === "input_0.jpg" && ups[0].file?.type === "image/jpeg" && ups[1].file?.bytes.equals(DOT) === true &&
    ups[1].file?.name === "input_1.png" && ups[1].file?.type === "image/png" && ups.every((c) => c.headers.authorization === "Bearer stub-key-run-1234"),
  ups.map((u) => [u.file?.name, u.file?.type, u.file?.bytes.length]));
  const sent = { model: VIDEO.id, prompt: "a woman walks into the sea", image: "https://provider-files.example/1-input_0.jpg",
    end_image: "https://provider-files.example/2-input_1.png", duration: 10, enable_sync_mode: false };
  const subs = apiCalls("/model/generate");
  check("S ONE POST to the model's endpoint, the body bytes = { model, …inputs in order, the forced keys, webhook_url LAST }",
    subs.length === 1 && subs[0].url === `${API}/model/generateVideo` && subs[0].body === JSON.stringify({ ...sent, webhook_url: HOOK }), subs[0]?.body);
  check("S the stamp: ONE conditional update — atlas:<id>, processing, params.run.sent (no callback), the rest kept",
    db.writes.filter((w) => w.op === "update").length === 1 && g.provider_job_id === "atlas:pred-1" && eq(p.run?.sent, sent) &&
    eq(p.run?.inputs, { prompt: "a woman walks into the sea", image: own("face.jpg"), end_image: stored, duration: 10 }), p.run?.sent);
  const order = [...events];
  const at = (e: string) => order.findIndex((x) => x.startsWith(e));
  check("S the order: the data: put → THE ROW → the uploads → the submit → the stamp",
    at(`put ${prefix}/input_1.png`) < at("db insert") && at("db insert") < at("api /model/uploadMedia") &&
    order.lastIndexOf("api /model/uploadMedia") < at("api /model/generateVideo") && at("api /model/generateVideo") < at("db update processing"), order);
  check("S the measured-clip estimate was not asked for (an output-length price)", eq(estimateCalls.at(-1), { model: VIDEO.id, opts: undefined }));
}
// an image model on /prediction: a list of files, no webhook here (local), `via` from extraParams
{
  reset();
  const db = fresh();
  const r = await run.startModelRun(asAdmin(db), UID, {
    model: IMAGE.id, inputs: { prompt: "her, at the beach", images: [own("a.png"), own("face.jpg")], num_images: 2 },
    extraParams: { via: { token: "agent-1" }, run: "the core's own wins", creditCost: 9 },
  }, deps);
  const g = gens(db)[0];
  const subs = apiCalls("/model/generate");
  check("S image: generateImage, both list items uploaded, NO webhook_url when the deploy has none", r.ok && subs.length === 1 &&
    subs[0].url === `${API}/model/generateImage` && subs[0].body === JSON.stringify({ model: IMAGE.id, prompt: "her, at the beach",
      images: ["https://provider-files.example/1-input_0.png", "https://provider-files.example/2-input_1.jpg"], num_images: 2, enable_base64_output: false }), subs[0]?.body);
  check("S extraParams merged first, the core's own keys win (`via` kept)", eq(g.params.via, { token: "agent-1" }) && typeof g.params.run === "object" &&
    g.params.creditCost === 0 && g.params.atlasUsd === 0.056 && /^[0-9a-f-]{36}$/.test(g.id) && r.ok && r.generationId === g.id && g.r2_prefix === `generations/${UID}/${g.id}`, g.params);
  check("S image: no data: input → nothing put in the bucket for it", ![...bucket.keys()].some((k) => k.startsWith(`generations/${UID}/${g.id}/`)));
  check("W a run about nobody: no character_id key in the insert, no characterName / characterIds / analysisUsd",
    !("character_id" in (db.writes[0]?.patch ?? {})) && g.character_id === null && !("characterName" in g.params.run) &&
    !("characterIds" in g.params) && !("analysisUsd" in g.params) && g.prompt === "[image] Nano Banana 2 Edit Developer · her, at the beach", g);
  check("W a run about nobody keeps generations/{user}/{id}", g.r2_prefix === `generations/${UID}/${g.id}`, g.r2_prefix);
}
// ── W. RB1: the row a workflow's raw `model` step writes (character, people, the LLM step's cost) ──────────────
{
  const { rowSpendUsd } = await import("@/lib/mcp/guard");
  const { isFeedRun } = await import("@/lib/jobs");
  const ARIA = "77777777-7777-4777-8777-777777777777";
  const MIA = "88888888-8888-4888-8888-888888888888";
  const named = () => {
    const db = fresh();
    db.tables.characters.push({ id: ARIA, user_id: UID, name: "  Aria  " }, { id: MIA, user_id: UID, name: "Mia" });
    return db;
  };
  const STAMP = { via: { token: "agent-1", tokenName: "mac", at: "2026-10-07T20:00:00.000Z" }, workflow: { runId: "run-1", stepId: "step-1", key: "video", attempt: 1 } };
  reset();
  let db = named();
  const r = await start(db, {
    model: VIDEO.id, characterId: ARIA.toUpperCase(), characterIds: [ARIA, "66666666-6666-4666-8666-666666666666", MIA, "junk", ARIA],
    analysisUsd: 0.0123, extraParams: { ...STAMP, analysisUsd: 9 },
    inputs: { prompt: "@Video1 the woman becomes @Image1", image: own("face.jpg"), duration: 5 },
  });
  let g = gens(db)[0];
  check("W ok: the row's character_id column = the character (lower-cased), in the insert itself", r.ok && g.character_id === ARIA &&
    db.writes[0]?.op === "insert" && db.writes[0]?.patch?.character_id === ARIA, { r, c: g?.character_id });
  check("W params.run.characterId + characterName (trimmed snapshot)", g.params.run.characterId === ARIA && g.params.run.characterName === "Aria", g.params.run);
  check("W the folder: a video about Aria → characters/{user}/{Aria}/videos/{id} (the bar's Wan folder)", g.r2_prefix === `characters/${UID}/${ARIA}/videos/${g.id}` &&
    run.runPrefix(UID, g.id, "video", ARIA) === g.r2_prefix, g.r2_prefix);
  check("W runPrefix: a picture → images/, a sound → audio/, nobody → generations/", [
    run.runPrefix(UID, "i1", "image", ARIA), run.runPrefix(UID, "a1", "audio", ARIA), run.runPrefix(UID, "n1", "video", null),
  ].join("|") === [`characters/${UID}/${ARIA}/images/i1`, `characters/${UID}/${ARIA}/audio/a1`, `generations/${UID}/n1`].join("|"));
  check("W the label names the character after the model", g.prompt === "[video] Kling v3.0 Pro Image-to-Video · Aria · @Video1 the woman becomes @Image1", g.prompt);
  check("W params.characterIds: the user's own only (another's / junk → null), at most 3, Subject 1 = the character",
    eq(g.params.characterIds, [ARIA, null, MIA]), g.params.characterIds);
  check("W params.analysisUsd = the input's (it wins over extraParams'), the stamp kept, the core's keys win",
    g.params.analysisUsd === 0.0123 && eq(g.params.workflow, STAMP.workflow) && eq(g.params.via, STAMP.via) && g.params.creditCost === 0 && g.params.atlasUsd === 0.475, g.params);
  check("W readRunParams reads characterName back", types.readRunParams(g.params)?.characterName === "Aria");
  // the guard's sum (SPEND_SELECT's shape): the key's line + the analysis, once; a failed run: the analysis only
  const spendRow = (row: Any) => ({ status: row.status, mode: row.mode, atlasUsd: row.params.atlasUsd, analysisUsd: row.params.analysisUsd, token: row.params.via?.token });
  check("W rowSpendUsd: atlasUsd + analysisUsd (counted once)", rowSpendUsd(spendRow(g)) === 0.475 + 0.0123, rowSpendUsd(spendRow(g)));
  check("W rowSpendUsd: a failed run → the analysis only (the key bills no failed run)", rowSpendUsd({ ...spendRow(g), status: "failed" }) === 0.0123);
  const feed = [isFeedRun(g), isFeedRun({ mode: "model", params: g.params }), isFeedRun({ ...g, character_id: null })];
  check("W isFeedRun: a video run (row and card shapes), about a character or nobody", eq(feed, [true, true, true]), feed);
  // 2026-11-29: a Playground run about nobody is a feed run too (before: only a character's, or a Studio / Edit try)
  const studioTry = { ...g, character_id: null, params: { ...(g.params as Record<string, unknown>), note: "Studio · Wan-3.0 Reference-to-video" } };
  const st = [isFeedRun(studioTry), isFeedRun({ ...studioTry, params: { ...studioTry.params, note: "Playground · Wan" } })];
  check("W isFeedRun: a Studio try and a Playground run about nobody are feed runs", eq(st, [true, true]), st);

  // extraParams.analysisUsd alone is read by the same rule; a bad one / 0 / ≥ 5 is never written
  const spentOf = async (extra: Obj, input: Obj = {}) => {
    reset();
    const d = named();
    await start(d, { model: AUDIO.id, inputs: { text: "hi" }, extraParams: extra, ...input });
    const row = gens(d)[0];
    return row ? (("analysisUsd" in row.params) ? row.params.analysisUsd : "none") : "no row";
  };
  const fromExtra = await spentOf({ analysisUsd: 0.02 });
  check("W extraParams.analysisUsd (no input field) → params.analysisUsd", fromExtra === 0.02, fromExtra);
  const bad = [
    await spentOf({ analysisUsd: "abc" }), await spentOf({ analysisUsd: 0 }), await spentOf({ analysisUsd: 5 }), await spentOf({}, { analysisUsd: -1 }),
    await spentOf({ analysisUsd: 0.5 }, { analysisUsd: 0 }),
  ];
  check("W a bad / 0 / ≥ 5 / negative analysisUsd → no key (never passed through; the input's 0 wins over extraParams')",
    eq(bad, ["none", "none", "none", "none", "none"]), bad);

  // a picture about Aria with a data: input: the input stored in her images/ folder, the row's prefix there too
  reset();
  db = named();
  const pic = await start(db, { model: IMAGE.id, characterId: ARIA, inputs: { prompt: "her, at the beach", images: [DOT_URI] } });
  g = gens(db)[0];
  const picPrefix = `characters/${UID}/${ARIA}/images/${g?.id}`;
  check("W an image run about Aria: the row in characters/…/images/{id}, its data: input stored there (before the row)",
    pic.ok && g.r2_prefix === picPrefix && bucket.get(`${picPrefix}/input_0.png`)?.body.equals(DOT) === true &&
    eq(g.params.run.inputs.images, [`${LOCAL}/${picPrefix}/input_0.png`]) &&
    events.findIndex((e) => e === `put ${picPrefix}/input_0.png`) < events.findIndex((e) => e.startsWith("db insert")), { prefix: g?.r2_prefix, events });
  // a sound about Aria: audio/
  reset();
  db = named();
  await start(db, { model: AUDIO.id, characterId: ARIA, inputs: { text: "hi" } });
  check("W an audio run about Aria → characters/…/audio/{id}", gens(db)[0]?.r2_prefix === `characters/${UID}/${ARIA}/audio/${gens(db)[0]?.id}`, gens(db)[0]?.r2_prefix);

  // characterIds without a character: kept as given (own only), the column stays empty (wanStart's rule — no promotion)
  reset();
  db = named();
  await start(db, { model: AUDIO.id, characterIds: [MIA], inputs: { text: "hi" } });
  g = gens(db)[0];
  check("W characterIds without a character: params.characterIds, no column, no name", eq(g.params.characterIds, [MIA]) && g.character_id === null &&
    !("character_id" in (db.writes[0]?.patch ?? {})) && !("characterName" in g.params.run), g);
  check("W an audio run about a character is no feed run (the tiles draw pictures and videos)",
    !isFeedRun({ mode: "model", params: g.params, character_id: ARIA }));
  const mesh = { run: { model: "m", kind: "image", endpoint: "generateImage", inputs: {}, estimate: { usd: 0.2 } } };
  check("W a finished image run whose output 0 is a 3D file is no feed run; a picture or a pending one is",
    !isFeedRun({ mode: "model", character_id: ARIA, params: mesh, image_urls: [`${LOCAL}/x/output_0.glb`] }) &&
    isFeedRun({ mode: "model", character_id: ARIA, params: mesh, image_urls: [`${LOCAL}/x/output_0.png?v=1`] }) &&
    isFeedRun({ mode: "model", character_id: ARIA, params: mesh, image_urls: null }));

  // a character the user does not own is still refused before anything is written (verified as before)
  reset();
  db = named();
  const theirs = await start(db, { model: AUDIO.id, characterId: "66666666-6666-4666-8666-666666666666", characterIds: [ARIA], inputs: { text: "x" } });
  check("W another user's character → 400 before any write (characterIds do not rescue it)", !theirs.ok && theirs.status === 400 && gens(db).length === 0 && db.writes.length === 0, theirs);
}
// an audio model: generateAudio, no files at all
{
  reset();
  const db = fresh();
  const r = await start(db, { model: AUDIO.id, inputs: { text: "Hello there, I'm Aria.", voice_id: "Wise_Woman" } });
  const g = gens(db)[0];
  check("S audio: generateAudio, no upload, the label from `text`", r.ok && apiCalls("/model/uploadMedia").length === 0 &&
    apiCalls("/model/generateAudio")[0]?.body === JSON.stringify({ model: AUDIO.id, text: "Hello there, I'm Aria.", voice_id: "Wise_Woman" }) &&
    g.prompt === "[audio] MiniMax Speech 2.6 HD · Hello there, I'm Aria." && g.params.run.kind === "audio" && eq(g.params.run.sent, { model: AUDIO.id, text: "Hello there, I'm Aria.", voice_id: "Wise_Woman" }), g);
}
// an input-length price: the clip measured by ffmpeg (2 s), fetched from storage ONCE (the upload reads the temp copy)
{
  reset();
  gets.clear();
  const db = fresh();
  const r = await start(db, { model: CLIPPER.id, inputs: { video: own("clip.mp4"), resolution: "1080p" } });
  const ups = apiCalls("/model/uploadMedia");
  check("S input_media_duration: the first clip measured (2 s) → the estimate's units", r.ok && eq(estimateCalls.at(-1), { model: CLIPPER.id, opts: { inputSeconds: 2 } }) &&
    r.estimate.units === 2 && r.usd === 0.006, { r, e: estimateCalls.at(-1) });
  check("S input_media_duration: the clip fetched once, its bytes uploaded", gets.get(`uploads/${UID}/clip.mp4`) === 1 && ups.length === 1 &&
    ups[0].file?.bytes.equals(CLIP) === true && ups[0].file?.name === "input_0.mp4" && ups[0].file?.type === "video/mp4", { gets: gets.get(`uploads/${UID}/clip.mp4`), n: ups.length });
}
// a list of { url, type } items (Wan's refers): each url uploaded and replaced, the type kept
{
  reset();
  const db = fresh();
  const r = await start(db, { model: REFS.id, inputs: { prompt: "swap her in", refers: [{ url: own("face.jpg"), type: "image" }, { url: DOT_URI, type: "image" }] } });
  const g = gens(db)[0];
  check("S refers: both items uploaded, the urls replaced, the types kept; run.inputs = our URLs", r.ok && apiCalls("/model/generateVideo")[0]?.body === JSON.stringify({
    model: REFS.id, prompt: "swap her in", refers: [{ url: "https://provider-files.example/1-input_0.jpg", type: "image" }, { url: "https://provider-files.example/2-input_1.png", type: "image" }],
  }) && eq(g.params.run.inputs.refers, [{ url: own("face.jpg"), type: "image" }, { url: `${LOCAL}/generations/${UID}/${g.id}/input_1.png`, type: "image" }]), g.params.run);
}
// every refusal: nothing written (no row, no bucket put), nothing sent
{
  const refusal = async (name: string, input: Obj, status: number, words: RegExp, db = fresh(), extra: Obj = {}) => {
    reset();
    const puts = bucket.size;
    const r = await start(db, input, extra);
    check(`S refuses ${name} → ${status}`, !r.ok && r.status === status && words.test(r.error) && gens(db).length === 0 && bucket.size === puts &&
      db.writes.length === 0 && calls.length === 0, r);
    return r;
  };
  await refusal("an unknown model", { model: "nobody/nothing", inputs: {} }, 404, /^No model `nobody\/nothing` — list_models/);
  await refusal("no model at all", { inputs: {} }, 404, /^No model ``/);
  await refusal("a schema that cannot be read (words without the provider's name)", { model: "boom/schema", inputs: {} }, 502, /could not be read just now \(the schema did not come in 10 s \(the provider\)\)/);
  await refusal("a listed model it cannot run", { model: LISTED.id, inputs: { text: "x" } }, 400, /Odd One cannot be run here yet/);
  const bad = await refusal("every input error at once", { model: VIDEO.id, inputs: { image: own("face.jpg"), seed: 3, model: "x" } }, 400, /^Not sent — fix these: /);
  check("S the 400 carries every error", !bad.ok && eq(bad.errors, ["seed: not an input of this model", "model: not an input of this model", "prompt: required"]), bad);
  await refusal("13 files", { model: IMAGE.id, inputs: { prompt: "x", images: Array.from({ length: 13 }, () => own("a.png")) } }, 400, /at most 12 files; this one has 13/);
  await refusal("another user's file (checked here too)", { model: VIDEO.id, inputs: { prompt: "x", image: `${LOCAL}/uploads/${OTHER}/face.jpg` } }, 400, /^"image": must be one of your own files on our storage/);
  await refusal("a file on another host", { model: IMAGE.id, inputs: { prompt: "x", images: [own("a.png"), "https://evil.example/a.png"] } }, 400, /^"images" #2: must be one of your own files/);
  // OF1 (2026-11-05): input.ownerIds = the account's owner-id set — handed to the validator AND used by the core's own re-check
  {
    reset();
    const db = fresh();
    const seenOpts: unknown[] = [];
    const spy = { validateInputs: (m: CatalogModel, i: Obj, o: unknown) => (seenOpts.push(o), deps.validateInputs(m, i)) };
    const theirs = `${LOCAL}/uploads/${OTHER}/face.jpg`;
    const r = await start(db, { model: VIDEO.id, inputs: { prompt: "x", image: theirs }, ownerIds: [UID, OTHER] }, spy);
    const g = gens(db)[0];
    check("S OF1 input.ownerIds [me, the former owner]: the validator gets { userId, ownerIds }; the core's re-check takes the former owner's file — sent, the row the account's, run.inputs the URL as given",
      r.ok && eq(seenOpts, [{ userId: UID, ownerIds: [UID, OTHER] }]) && g?.user_id === UID && g.params.run.inputs.image === theirs && apiCalls("/model/uploadMedia").length === 1,
      { r, seenOpts, run: g?.params?.run });
  }
  await refusal("OF1 a set without the file's owner (checked here too)", { model: VIDEO.id, inputs: { prompt: "x", image: `${LOCAL}/uploads/${OTHER}/face.jpg` }, ownerIds: [UID] }, 400, /^"image": must be one of your own files on our storage/);
  await refusal("a data: URI it cannot read", { model: VIDEO.id, inputs: { prompt: "x", image: "data:image/png;base64," } }, 400, /^"image": the data: URI could not be read/);
  await refusal("another user's character", { model: AUDIO.id, characterId: "66666666-6666-4666-8666-666666666666", inputs: { text: "x" } }, 400, /^character not found$/);
  await refusal("a character id that is not one", { model: AUDIO.id, characterId: "abc", inputs: { text: "x" } }, 400, /^character not found$/);
  await refusal("no key", { model: VIDEO.id, inputs: { prompt: "x", image: own("face.jpg"), end_image: DOT_URI } }, 428, /^no_atlas_key$/, fresh(false));
  await refusal("an input clip that is not a video (measured)", { model: CLIPPER.id, inputs: { video: own("fake.mp4") } }, 400, /MP4, MOV or WebM/);
  await refusal("an input clip that is not there", { model: CLIPPER.id, inputs: { video: own("gone.mp4") } }, 400, /could not be fetched \(HTTP 404\)/);
}
// the 409 twin: the same id twice — the first owns the row; with a data: input, refused BEFORE any put
{
  reset();
  const db = fresh();
  const CARD = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const input = { model: VIDEO.id, id: CARD, inputs: { prompt: "x", image: own("face.jpg"), end_image: DOT_URI } };
  const first = await start(db, input);
  const putsBefore = events.filter((e) => e.startsWith("put ")).length;
  const subsBefore = apiCalls("/model/generate").length;
  const again = await start(db, input);
  check("S replayed id with a data: input → 409 before any put, one row, one submit", first.ok && !again.ok && again.status === 409 &&
    again.error === "that run was already sent" && events.filter((e) => e.startsWith("put ")).length === putsBefore &&
    apiCalls("/model/generate").length === subsBefore && gens(db).length === 1, again);
  const audio = { model: AUDIO.id, id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", inputs: { text: "x" } };
  await start(db, audio);
  const n = apiCalls("/model/generate").length;
  const twice = await start(db, audio);
  check("S replayed id, no files → the insert's 23505 → 409, nothing more sent", !twice.ok && twice.status === 409 && apiCalls("/model/generate").length === n &&
    gens(db).filter((g) => g.id === audio.id).length === 1 && gens(db).find((g) => g.id === audio.id).status === "processing", twice);
}
// the submit went through but the stamp cannot be written (twice): the row is left alone, 500 names the prediction
{
  reset();
  const db = fresh();
  db.failUpdate = (p) => "provider_job_id" in p;
  const r = await start(db, { model: AUDIO.id, inputs: { text: "x" } });
  const g = gens(db)[0];
  check("S stamp fails twice → 500 naming the prediction, the row NOT failed (pending, for reconcile)", !r.ok && r.status === 500 &&
    /^The run was submitted \(prediction pred-1\) but could not be recorded/.test(r.error) && r.generationId === g?.id && g.status === "pending" &&
    db.writes.filter((w) => w.op === "update").length === 0 && apiCalls("/model/generate").length === 1, r);
  // the row no longer pending (0 matched): the same answer, never a silent success
  reset();
  const db2 = fresh();
  const orig = db2.from.bind(db2);
  let armed = true;
  db2.from = (t: string) => {
    if (armed && t === "generations" && db2.tables.generations.length) {
      armed = false;
      (db2.tables.generations[0] as Obj).status = "failed"; // something else settled it before the stamp
    }
    return orig(t);
  };
  const r2 = await start(db2, { model: AUDIO.id, inputs: { text: "x" } });
  check("S stamp matching no pending row → 500 naming the prediction", !r2.ok && r2.status === 500 && /prediction pred-1.*no longer pending/.test(r2.error), r2);
}
// failures after the row: the row fails with words that never name the provider, 502 names it
{
  const failing = async (name: string, stub: ApiStub, words: RegExp, input: Obj = { model: VIDEO.id, inputs: { prompt: "x", image: own("face.jpg") } }) => {
    reset();
    api = (url, c) => stub(url, c) ?? defaultApi(url, c);
    const db = fresh();
    const r = await start(db, input);
    const g = gens(db)[0];
    check(`S ${name} → 502, the row failed with words`, !r.ok && r.status === 502 && r.generationId === g?.id && g.status === "failed" &&
      words.test(g.error) && !/atlas/i.test(g.error) && !/atlas/i.test(r.error), { r, e: g?.error });
  };
  await failing("a key the provider refuses at the submit", (u) => (u.endsWith("/generateVideo") ? json(401, { code: 401, message: "invalid api key" }) : undefined),
    /^The key "Test key" was refused \(HTTP 401\) — check it on the Keys page\. Nothing was generated\.$/);
  await failing("a provider error at the submit", (u) => (u.endsWith("/generateVideo") ? json(400, { code: 400, message: "image too small" }) : undefined),
    /^The provider answered HTTP 400: \{"code":400,"message":"image too small"\}$/);
  await failing("an upload the provider refuses", (u) => (u.endsWith("/uploadMedia") ? json(413, { message: "too big" }) : undefined),
    /^Sending the file in "image" failed: provider uploadMedia 413/);
}
{
  // 20 s left when the row is in: the uploads are not started
  reset();
  const db = fresh();
  const r = await run.startModelRun(asAdmin(db), UID, { model: VIDEO.id, inputs: { prompt: "x", image: own("face.jpg") }, deadlineMs: Date.now() + 20_000 }, deps);
  const g = gens(db)[0];
  check("S 20 s left → the row failed \"Ran out of time\", nothing uploaded or sent", !r.ok && r.status === 502 && g?.status === "failed" &&
    /^Ran out of time sending the files/.test(g.error) && apiCalls("/model/").length === 0, { r, e: g?.error });
}

// ── I. the REAL catalog deps (slice A's catalog.ts / validate.ts — no injection: run.ts loads them itself) ─────
// Offline too: the schema fetch meets the stub and getModel falls back to the saved schema (scripts/fixtures/models/).
{
  const KLING = "kwaivgi/kling-v3.0-pro/image-to-video";
  reset();
  const db = fresh();
  const r = await run.startModelRun(asAdmin(db), UID, { model: KLING, inputs: { prompt: "she smiles", image: own("face.jpg"), end_image: DOT_URI, duration: 5 } });
  const g = gens(db)[0];
  const sub = apiCalls("/model/generateVideo")[0];
  const sent = sub?.body ? (JSON.parse(sub.body) as Obj) : {};
  check("I real deps: a Kling run goes through (its saved schema), /result, the estimate from its price tiers", r.ok && g?.status === "processing" &&
    g.params.run.resultPath === "result" && g.params.run.endpoint === "generateVideo" && r.estimate.units === 5 && r.usd > 0 && g.params.atlasUsd === r.usd, { r, g: g?.params?.run });
  check("I real deps: the body as validate.ts built it — `model` first, the files the provider's copies, in FieldSpec order",
    Object.keys(sent)[0] === "model" && sent.model === KLING && sent.prompt === "she smiles" && sent.image === "https://provider-files.example/1-input_0.jpg" &&
    sent.end_image === "https://provider-files.example/2-input_1.png" && Object.keys(sent).indexOf("image") < Object.keys(sent).indexOf("end_image") &&
    apiCalls("/model/uploadMedia").length === 2, sent);
  check("I real deps: run.inputs = our URLs (the data: one stored), no `model`", !("model" in g.params.run.inputs) && g.params.run.inputs.image === own("face.jpg") &&
    g.params.run.inputs.end_image === `${LOCAL}/generations/${UID}/${g.id}/input_1.png`, g.params.run.inputs);

  reset();
  const db2 = fresh();
  const up = await run.startModelRun(asAdmin(db2), UID, { model: "byteplus/video/upscaler", inputs: { video_url: own("clip.mp4") } });
  check("I real deps: an input-length price — the clip measured (2 s) and priced by validate.ts", up.ok && up.estimate.units === 2 && up.usd > 0, up);

  reset();
  const db3 = fresh();
  const miss = await run.startModelRun(asAdmin(db3), UID, { model: KLING, inputs: { prompt: "no picture" } });
  check("I real deps: validate.ts's words, every error, nothing written", !miss.ok && miss.status === 400 && (miss.errors ?? []).includes('"image" is required') &&
    gens(db3).length === 0 && calls.filter((c) => c.url.includes("/model/generate") || c.url.includes("/model/uploadMedia")).length === 0, miss);
  const none = await run.startModelRun(asAdmin(db3), UID, { model: "nobody/at-all", inputs: {} });
  check("I real deps: an id the catalog does not hold → 404", !none.ok && none.status === 404 && /^No model `nobody\/at-all`/.test(none.error), none);

  // a model the catalog holds whose schema cannot be read (no saved copy, the fetch refused) → 502, never "No model"
  const { listCatalog } = await import("@/lib/models/catalog");
  const { existsSync } = await import("node:fs");
  const unsaved = listCatalog({ all: true }).find((e) => !existsSync(join(ROOT, "scripts/fixtures/models/schemas", `${e.id.replaceAll("/", "-")}.json`)));
  if (unsaved) {
    const r502 = await run.startModelRun(asAdmin(db3), UID, { model: unsaved.id, inputs: {} });
    check("I real deps: a known model whose schema cannot be read → 502 \"could not be read just now\", nothing written", !r502.ok && r502.status === 502 &&
      /^The model's inputs could not be read just now/.test(r502.error) && gens(db3).length === 0, { id: unsaved.id, r502 });
  } else console.log("SKIP  I a known model without a saved schema (every snapshot id has one)");
}

// ── R. the settle ────────────────────────────────────────────────────────────
const R = "77777777-7777-4777-8777-777777777777";
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const runParams = (over: Obj = {}) => ({
  via: { token: "agent-1" },
  run: {
    model: VIDEO.id, name: VIDEO.name, kind: "video", task: "image-to-video", endpoint: "generateVideo", resultPath: "result",
    inputs: { prompt: "p", image: own("face.jpg") }, sent: { model: VIDEO.id, prompt: "p", image: "https://provider-files.example/1-input_0.jpg" },
    estimate: { usd: 0.475, row: "Default", unit: "/s", units: 5, estimated: false, text: "x" }, note: null, characterId: null, vertical: [], ...over,
  },
  atlasUsd: 0.475, atlasKey: { id: KEY_ID, name: "Test key", last4: "1234" }, creditCost: 0,
});
const runRow = (over: Obj = {}, runOver: Obj = {}) => ({
  id: R, user_id: UID, provider_job_id: "atlas:pR", status: "processing", r2_prefix: `generations/${UID}/${R}`, created_at: ago(1),
  mode: "model", params: runParams(runOver), ...over,
});
const settleOne = async (row: Obj, pred: Any, db = fresh(), source: "webhook" | "reconcile" = "webhook") => {
  db.tables.generations.push(JSON.parse(JSON.stringify(row)));
  const o = await settleWanGeneration(asAdmin(db), row as Any, pred, { source });
  return { o, g: db.tables.generations[0] as Any, db };
};
const key = (name: string) => `generations/${UID}/${R}/${name}`;
const clearRun = () => {
  for (const k of [...bucket.keys()]) if (k.startsWith(`generations/${UID}/${R}/`)) bucket.delete(k);
};
{
  // 2 outputs (the webhook's done): output_0.mp4 + output_1.mp4, a still each, then ONE flip with every output
  clearRun();
  events.length = 0;
  const pred = predictionDone([out("out0.mp4"), out("out1.mp4")], [false, true]);
  const { o, g } = await settleOne(runRow(), pred);
  check("R 2 outputs → completed, image_urls = both mirrors in the provider's order", o === "completed" && g.status === "completed" &&
    eq(g.image_urls, [`${LOCAL}/${key("output_0.mp4")}`, `${LOCAL}/${key("output_1.mp4")}`]) && g.error === null && !!g.completed_at, g.image_urls);
  check("R the mirrors: byte for byte (OP12 D2: the moov first), video/mp4, immutable", bucket.get(key("output_0.mp4"))?.body.equals(LAND_STORED) === true &&
    bucket.get(key("output_1.mp4"))?.body.equals(PORT) === true && bucket.get(key("output_0.mp4"))?.type === "video/mp4" &&
    bucket.get(key("output_1.mp4"))?.cache === IMMUTABLE);
  check("R a still for EACH mp4, before the flip", isJpeg(bucket.get(key("output_0.mp4.poster.jpg"))?.body) && isJpeg(bucket.get(key("output_1.mp4.poster.jpg"))?.body) &&
    events.indexOf(`put ${key("output_1.mp4.poster.jpg")}`) < events.indexOf("db update completed 1") &&
    events.indexOf(`put ${key("output_0.mp4.poster.jpg")}`) < events.indexOf("db update completed 1"), events);
  check("R params.run.outputs [{ url, contentType, bytes, nsfw }] by index; run's other keys, via, the stamp kept",
    eq(g.params.run.outputs, [
      { url: `${LOCAL}/${key("output_0.mp4")}`, contentType: "video/mp4", bytes: LAND.length, nsfw: false },
      { url: `${LOCAL}/${key("output_1.mp4")}`, contentType: "video/mp4", bytes: PORT.length, nsfw: true },
    ]) && eq(g.params.run.sent, runParams().run.sent) && eq(g.params.via, { token: "agent-1" }) && g.params.settledBy === "webhook" &&
    typeof g.params.settledAt === "string" && g.params.atlasUsd === 0.475, g.params);
  check("R readRunParams reads the outputs back", types.readRunParams(g.params)?.outputs?.length === 2);
}
{
  // RB1: a run about a character settles in ITS folder — the row's r2_prefix (characters/{user}/{character}/videos/{id}):
  // the output and its still there; atlasMirrorKey reads the same prefix
  const prefix = `characters/${UID}/${CHAR}/videos/${R}`;
  clearRun();
  for (const k of [...bucket.keys()]) if (k.startsWith(`${prefix}/`)) bucket.delete(k);
  const row = runRow({ r2_prefix: prefix, character_id: CHAR }, { characterId: CHAR });
  const { o, g } = await settleOne(row, predictionDone([out("out0.mp4")], [false]));
  check("W settle: a run about a character → output_0.mp4 + its still in the character's videos folder, nothing in generations/",
    o === "completed" && eq(g.image_urls, [`${LOCAL}/${prefix}/output_0.mp4`]) && bucket.get(`${prefix}/output_0.mp4`)?.body.equals(LAND_STORED) === true &&
    isJpeg(bucket.get(`${prefix}/output_0.mp4.poster.jpg`)?.body) && ![...bucket.keys()].some((k) => k.startsWith(`generations/${UID}/${R}/`)), g.image_urls);
  check("W atlasMirrorKey follows the row's r2_prefix", settle.atlasMirrorKey(row as Any) === `${prefix}/output_0.mp4`, settle.atlasMirrorKey(row as Any));
}
{
  // an image run: an octet-stream png → .png from the path, stored as image/png, NO still
  clearRun();
  const { o, g } = await settleOne(runRow({}, { kind: "image" }), predictionDone([out("still.png")], [false]));
  check("R octet-stream + a .png path → output_0.png, image/png, no still", o === "completed" && eq(g.image_urls, [`${LOCAL}/${key("output_0.png")}`]) &&
    bucket.get(key("output_0.png"))?.type === "image/png" && bucket.get(key("output_0.png"))?.body.equals(DOT) === true &&
    !bucket.has(key("output_0.png.poster.jpg")) && eq(g.params.run.outputs, [{ url: `${LOCAL}/${key("output_0.png")}`, contentType: "image/png", bytes: DOT.length, nsfw: false }]), g);
  clearRun();
  const glb = await settleOne(runRow({}, { kind: "image" }), predictionDone([out("asset")], []));
  check("R model/gltf-binary → output_0.glb (its type kept), no still", glb.o === "completed" && eq(glb.g.image_urls, [`${LOCAL}/${key("output_0.glb")}`]) &&
    bucket.get(key("output_0.glb"))?.type === "model/gltf-binary" && !bucket.has(key("output_0.glb.poster.jpg")), glb.g.image_urls);
  clearRun();
  const tts = await settleOne(runRow({}, { kind: "audio" }), predictionDone([out("speech")], []));
  check("R nothing said (octet-stream, no extension) on an audio run → output_0.mp3, audio/mpeg", tts.o === "completed" &&
    eq(tts.g.image_urls, [`${LOCAL}/${key("output_0.mp3")}`]) && bucket.get(key("output_0.mp3"))?.type === "audio/mpeg", tts.g.image_urls);
}
{
  // the webhook and reconcile racing on the same finished run: both mirror, ONE write lands, one stamp
  clearRun();
  const db = fresh();
  const row = runRow();
  db.tables.generations.push(JSON.parse(JSON.stringify(row)));
  const pred = predictionDone([out("out0.mp4"), out("out1.mp4")], [false, false]);
  const [a, b] = await Promise.all([
    settleWanGeneration(asAdmin(db), row as Any, pred, { source: "webhook" }),
    settleWanGeneration(asAdmin(db), JSON.parse(JSON.stringify(row)) as Any, pred, { source: "reconcile" }),
  ]);
  const upd = db.writes.filter((w) => w.op === "update");
  const g = db.tables.generations[0] as Any;
  check("R race: both answer completed, exactly one write matched, one stamp, both outputs", a === "completed" && b === "completed" &&
    upd.length === 2 && upd.filter((w) => w.matched === 1).length === 1 && g.status === "completed" && g.image_urls.length === 2 &&
    g.params.settledBy === ((upd.find((w) => w.matched === 1)?.patch?.params ?? {}) as Obj).settledBy, { a, b, m: upd.map((w) => w.matched) });
}
{
  // reconcile: the row has no prediction answer yet — the poll on /model/result/ on the key it ran on, every output
  clearRun();
  reset();
  const db = fresh();
  db.tables.generations.push(JSON.parse(JSON.stringify(runRow())));
  api = (url) => (url === `${API}/model/result/pR` ? json(200, { code: 200, data: { status: "completed", outputs: [out("out0.mp4"), { url: out("out1.mp4") }], has_nsfw_contents: [false, true] } }) : undefined);
  const sweep = await reconcileUserGenerations(asAdmin(db), UID);
  const g = db.tables.generations[0] as Any;
  check("R reconcile: isWanRow takes the run, the poll on /model/result/pR with the key it ran on, both outputs saved", sweep.completed === 1 &&
    calls.length === 1 && calls[0].url === `${API}/model/result/pR` && calls[0].headers.authorization === "Bearer stub-key-run-1234" &&
    g.status === "completed" && g.image_urls.length === 2 && g.params.settledBy === "reconcile" && g.params.run.outputs[1].nsfw === true, { sweep, url: calls[0]?.url });
  api = defaultApi;
}
{
  // a failed mirror (the 2nd output's URL expired): the row stays in flight, nothing written; past 2 h → failed, words
  clearRun();
  const pred = predictionDone([out("out0.mp4"), out("expired.mp4")], []);
  const young = await settleOne(runRow(), pred);
  check("R one output cannot be saved → inflight, nothing written", young.o === "inflight" && young.g.status === "processing" && young.db.writes.length === 0, young.o);
  const old = await settleOne(runRow({ created_at: ago(180) }), pred);
  check("R … 3 h old → failed \"could not be saved\" (no provider name)", old.o === "failed" &&
    /^The run finished but its output could not be saved \(fetch 403\); prediction pR$/.test(old.g.error), old.g.error);
}
{
  // the limit: a run row waits 90 min (a Wan row still fails at 45)
  const processing = { state: "processing" as const };
  const at60 = await settleOne(runRow({ created_at: ago(60) }), processing);
  const wan60 = await settleOne({ ...runRow({ created_at: ago(60) }), mode: "video", params: { wan: true, atlasKey: { id: KEY_ID } } }, processing);
  const at91 = await settleOne(runRow({ created_at: ago(91) }), processing);
  check("R 60 min: a run row still in flight; a Wan row fails at 45 (unchanged)", at60.o === "inflight" && at60.db.writes.length === 0 &&
    wan60.o === "failed" && /Atlas took more than 45 minutes/.test(wan60.g.error), { at60: at60.o, wan: wan60.g.error });
  check("R 91 min → failed \"The model took more than 90 minutes\"", at91.o === "failed" && at91.g.error === "The model took more than 90 minutes; prediction pR", at91.g.error);
}
{
  // the orphan rule: a run row that never got a prediction (the function died while uploading)
  const r5 = await settleOne(runRow({ provider_job_id: null, status: "pending", created_at: ago(5) }), undefined);
  const r20 = await settleOne(runRow({ provider_job_id: null, status: "pending", created_at: ago(20) }), undefined);
  check("R orphan: 5 min → waits; 20 min → failed with the run's words", r5.o === "inflight" && r5.db.writes.length === 0 && r20.o === "failed" &&
    r20.g.error === "The server stopped before the run was sent. Run it again.", { r5: r5.o, e: r20.g.error });
}
{
  // the provider's failure: its words, the transport's names rewritten; a poll the provider cannot answer for 3 h
  const f = await settleOne(runRow(), { state: "failed", error: "canceled at Atlas" });
  check("R failed → the reason, \"at the provider\"", f.o === "failed" && f.g.error === "canceled at the provider", f.g.error);
  reset();
  api = (url) => (url === `${API}/model/result/pR` ? json(500, { code: 500, message: "oops" }) : undefined);
  const e = await settleOne(runRow({ created_at: ago(180) }), undefined);
  check("R the poll failing for 3 h → failed \"The provider could not report\" (no provider name)", e.o === "failed" &&
    e.g.error === "The provider could not report on prediction pR: provider /result 500", e.g.error);
  api = defaultApi;
}
{
  // a Wan row handed 2 outputs: still output_0.mp4 only, no params.run (nothing else changes for the bespoke rows)
  const W = "88888888-8888-4888-8888-888888888888";
  const wanRow = { id: W, user_id: UID, provider_job_id: "atlas:pW", status: "processing", r2_prefix: `generations/${UID}/${W}`, created_at: ago(1), params: { wan: true } };
  const { o, g } = await settleOne(wanRow, predictionDone([out("out0.mp4"), out("out1.mp4")], [false, false]));
  check("R a Wan row: output_0.mp4 only, as before", o === "completed" && eq(g.image_urls, [`${LOCAL}/generations/${UID}/${W}/output_0.mp4`]) &&
    !("run" in g.params) && !bucket.has(`generations/${UID}/${W}/output_1.mp4`), g);
}

// ── the route's shape (POST /api/models/run) ─────────────────────────────────
{
  const src = readFileSync(join(ROOT, "src/app/api/models/run/route.ts"), "utf8");
  // H1 (2026-10-24, S5): the gate is requireActiveUser (401 not signed in · 403 deactivated · 503), its refusal answered as is
  check("route: maxDuration 300, requireActiveUser → its refusal, startModelRun, the core's status + errors + generationId",
    /export const maxDuration = 300;/.test(src) && /requireActiveUser\(\)/.test(src) && /if \(!user\) return refusal;/.test(src) && /startModelRun\(/.test(src) &&
    /status: started\.status/.test(src) && /errors: started\.errors/.test(src) && /generationId: started\.generationId/.test(src));
  const cfg = readFileSync(join(ROOT, "next.config.ts"), "utf8");
  check("route: next.config traces ffmpeg for /api/models/run", /"\/api\/models\/run": \["\.\/node_modules\/ffmpeg-static\/ffmpeg"/.test(cfg));
}

server.close();
console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log("FAILED:\n  " + fails.join("\n  "));
  process.exit(1);
}
process.exit(0);
