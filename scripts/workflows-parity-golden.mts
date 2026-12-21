// Workflows WIRE parity golden (docs/WORKFLOWS_RAW.md, 2026-10-07 — Daniel: "I want raw understanding: this specific
// prompt goes into Gemini with those specific input images/video and we get out a prompt"; "one call is one node"; the
// old bars go only after this gate). Offline, free: no provider, no LLM, no RunPod, no R2, no Supabase.
// The run-golden harness: an in-memory FakeDb (the runner golden's conditional updates + the nodes golden's rows), ONE
// fetch stub that records every request (the provider's uploads and submits, the LLM transport, RunPod's /run, our
// storage, the provider's output files), a fake bucket (r2Client().send replaced) served by a local http server so REAL
// ffmpeg makes the posters, and real ffmpeg on clips made here. Per template, on the SAME inputs, two paths, each on a
// fresh FakeDb with the stub's counters reset:
//   (a) TODAY — the core called exactly as its caller calls it (POST /api/video's body through the route's mapping —
//       the analysis first in the MCP's order when it is on; POST /api/swap; POST /api/upscale; POST /api/carousel),
//       with the MCP's `via` stamp;
//   (b) THE RAW SYSTEM WORKFLOW — src/lib/workflows/builtins.ts' definition (every LLM call ONE `llm` step whose fields
//       are the request; every piece of logic around it a `script` step; measure · character · model · gpu) as the graph
//       runner ran it, step by step from its definition: its record (scripts/fixtures/workflows/parity/
//       graph-runner.json.gz — the database, the wire and the bucket at each point the checks read);
//   (c) THE RECIPE (src/lib/recipes/) through the MCP's run order (presetValuesFor in run mode → estimateRun → createRun
//       with { via }, which stamps the recipe → the REAL recipe runtime), the provider's answers through the REAL settle
//       functions (whose workflow hook settles the step); (c) against (b) and (a): the same wire, the same rows.
// THE WIRE is compared (ids → <idN>, timestamps → <ts>): every LLM request body BYTE FOR BYTE (the "Who is who" and the
// "Body sizes" calls, the prompt writer, the photo reading — today's chatJson / chatText body = the raw llm node's
// chatBody), every upload (order, type, sha256 — and the name where the run core keeps today's), the submit body BYTES
// (Wan: the generateVideo JSON; Qwen: RunPod's /run with the graph; the carousel: each slide's generateImage JSON), the
// provider job stamp. Each llm step's `request` output = the body sent (each file in its place as { type, file, bytes,
// mime, … }) and its `response` = the answer; each script step's outputs are kept. THE ROW is compared on what the
// product reads (RB1's contract): character_id, the prompt that shipped, image_urls after the settle (the mirrored bytes),
// params.atlasUsd / analysisUsd (the row's spend by the guard's rule), params.workflow, the poster; the Image row IS a swap
// row (compared whole). The run: done, its outputs (the Video's analysis = today's runAnalysis() result), cost.paidUsd =
// the rows' spend, the app's LLM spend counted exactly once (on the row: the analysis's / the reading's analysisUsd, the
// writer's promptMeta).
// What the raw workflows do NOT reproduce is PINNED here as it is (never faked — rb2/ and s3/NOTES.md say why):
//   - a refusal in a script step reads "Script: <today's words> (line N)" in the graph runner's record; the words are today's;
//   - V1 (2026-10-14, the one-call Video): the raw Video makes ONE Gemini call (who is who); the body sizes are its
//     INPUTS — given here as the sizes today's "Body sizes" stub answers (every case sizes at most one woman), else
//     "picture only", the standard lines off — so the uploads, the Wan body and the prompt stay today's byte for byte;
//     today's second call has no raw twin, the row's analysisUsd is the one call's, the run's analysis is the merge's
//     { model, usd, analysis, sizes, standardLines, checks } (today's checks without the body-size problems); a failed
//     body call today = "picture only" raw (the same prompt);
//   - a slide the reader gave no pose for: today its row fails with "The reader gave N poses for X"; raw, the plan says
//     those words on the slide and its edit is refused by the run core before any row ("Not sent — fix these: …"), skipped;
//   - the upload NAMES of a model run (input_<k>.<ext>; today Image1-face.png …) — order, type and bytes are today's;
//   - the carousel: each slide's body has today's keys and values but the run core's key ORDER, and each slide uploads
//     its own copies of the photo and the face (so other URLs of the same bytes, other prediction ids); the edits run 4
//     at a time as STEPS;
//   - the upscale: the body's key ORDER, the clip uploaded and its copy sent (today our URL), the catalog's price on the
//     row, a finished video given by its file + its character, a too-long clip refused in the measure step's words.
//   V  Video on wan-golden's 7 cases (characters, pictures, outfits, background, props in the fake database; the LLM stub
//      answers each case's targets / sizes / keep / notes / changes / description) with the analysis ON (the shipped
//      prompt = the golden file, byte for byte) and OFF (2–3 people refused in the same words by both); a hand-edited
//      prompt with two people; a body-size call that fails (case 02)
//   I  Image on swap-golden's a / b (the graph = scripts/fixtures/swap/{a,b}.workflow.json, its picture URLs moved into
//      the user's folders — the llm node reads only the user's own files) and the one-click path (the writer answers the
//      golden run → the prompt = swap-prompt's final_prompt_to_qwen.txt, the graph = a); a character without a body
//      picture refused by both before anything is spent
//   U  Upscale on upscale-golden's F: an uploaded clip at 720p, a finished video at 1080p (raw: its file + its
//      character); a 61 s clip refused by both
//   C  Carousel on carousel-golden's 026-1 reading: 8 slides, the slide prompts, the reading, the 4-wide window, every
//      slide settled, the run's outputs, the reading's cost on slide 1's row; the face hidden (the photo alone); a slide
//      the filter declines is sent again once (today: the same row; raw: the step's second attempt, its own row — slide
//      1's second row without the reading's cost), a slide declined twice leaves the other seven; a reading with one
//      pose too few
//   npm run workflows:parity-golden        exit 0 = all passed; otherwise the failures, exit 1
import { execFileSync } from "node:child_process";
import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";

// throwaway settings, set before anything reads them
process.env.R2_ENDPOINT = "https://golden-account.r2.cloudflarestorage.com";
process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "golden-access-key";
process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "golden-secret-key";
process.env.R2_BUCKET = "golden-bucket";
process.env.ATLAS_KEY_SECRET = "workflows-parity-golden-throwaway-secret";
delete process.env.OPENROUTER_API_KEY; // PK1: the LLM calls run on the account's own OpenRouter key (the store), never the env
/** PK1: the account's own OpenRouter key */
const OR_KEY = "sk-or-golden-parity-5678";
// PK1 D: the swap runs on the account's own RunPod key + its endpoint id (a provider_keys row), never the env
delete process.env.RUNPOD_API_KEY;
delete process.env.RUNPOD_SWAP_ENDPOINT;
process.env.ATLAS_WEBHOOK_BASE_URL = "https://www.realstagram.ai";
process.env.RUNPOD_WEBHOOK_TOKEN = "golden-hook-token";

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type Row = Record<string, Any>;

let pass = 0;
const fails: string[] = [];
let section = "";
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const label = `${section} ${name}`;
  const d = detail === "" ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)?.slice(0, 900)}`;
  if (ok) pass++;
  else fails.push(`${label}${d}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : d}`);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const clone = <T,>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FIX = join(ROOT, "scripts", "fixtures");

// ── ids ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const UID = "11111111-1111-4111-8111-111111111111";
const KEY_ID = "44444444-4444-4444-8444-444444444444";
const VIA = { token: "tok-parity", tokenName: "Parity agent", at: "2026-10-07T00:00:00.000Z" };
const idOf = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PEOPLE = [
  { id: idOf("22222222", 1), name: "Ana" },
  { id: idOf("22222222", 2), name: "Ben" },
  { id: idOf("22222222", 3), name: "Cleo" },
];
const ROLES = ["face", "body", "expressions"] as const;
const assetId = (person: number, role: (typeof ROLES)[number]) => idOf("a1a1a1a1", person * 10 + ROLES.indexOf(role));
const outfitId = (person: number) => idOf("b2b2b2b2", person);
const BACKGROUND = idOf("b2b2b2b2", 90);

// ── the fake bucket + the local server (ffmpeg reads the mirrors by URL for the posters) ──────────────────────────
const bucket = new Map<string, { body: Buffer; type?: string }>();
/** files on our storage, by path (the base changes per section: the local server or storage.realstagram.ai) */
const files = new Map<string, { bytes: Buffer; type: string }>();
/** the provider's output files (https://provider-files.example/out/…) */
const outputs = new Map<string, { bytes: Buffer; type: string }>();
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
const { r2Client } = await import("@/lib/r2");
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
    bucket.set(key, { body: await toBuffer(input.Body), type: input.ContentType as string });
    return { ETag: '"golden"', $metadata: { httpStatusCode: 200 } };
  }
  throw new Error(`fake bucket: unexpected ${cmd}`);
};
const server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "/").split("?")[0].slice(1));
  const o = bucket.get(path) ?? (files.get(path) ? { body: files.get(path)!.bytes, type: files.get(path)!.type } : undefined);
  if (!o) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  const body = o.body;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, body.length - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    res.writeHead(206, { "content-type": o.type || "application/octet-stream", "accept-ranges": "bytes", "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${body.length}` });
    res.end(req.method === "HEAD" ? undefined : body.subarray(start, end + 1));
    return;
  }
  res.writeHead(200, { "content-type": o.type || "application/octet-stream", "accept-ranges": "bytes", "content-length": body.length });
  res.end(req.method === "HEAD" ? undefined : body);
});
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const LOCAL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const S = "https://storage.realstagram.ai";
/** our storage's base for this section: the local server (Video, Upscale, Carousel — the posters need ffmpeg to read
 *  the mirrors) or the real host (Image — swap-golden's pictures live there and its graphs name them) */
let OWN = LOCAL;
const storageAt = (base: string) => {
  OWN = base;
  if (base === S) delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
  else process.env.CLOUDFLARE_R2_PUBLIC_URL = base;
};
storageAt(LOCAL);
const own = (path: string) => `${OWN}/${path}`;

// ── the fetch stub: every request recorded ──────────────────────────────────────────────────────────────────────
const OR_URL = "https://openrouter.ai/api/v1/chat/completions";
const ATLAS = "https://api.atlascloud.ai/api/v1";
const RUNPOD = "https://api.runpod.ai/v2";
const OUT = "https://provider-files.example/out/";
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
type Upload = { name: string; type: string; len: number; sha: string; url: string };
type Log = { llm: Obj[]; uploads: Upload[]; submits: { endpoint: string; body: string }[]; runpod: string[]; unknown: string[] };
let log: Log = { llm: [], uploads: [], submits: [], runpod: [], unknown: [] };
const allUnknown: string[] = [];
let upN = 0;
let rpN = 0;
let imageInFlight = 0;
let imageMaxInFlight = 0;
/** the LLM's answers, per structured-output name (the who's-who, the body sizes, the carousel reading) — or text */
let llmAnswers: { who?: unknown; bodies?: unknown; reading?: unknown; text?: string; bodiesFail?: boolean } = {};
const LLM_USD = { who: 0.0042, bodies: 0.0011, reading: 0.004, text: 0.0031 };
function resetLog(): void {
  log = { llm: [], uploads: [], submits: [], runpod: [], unknown: [] };
  upN = 0;
  rpN = 0;
  imageMaxInFlight = 0;
}
const orAnswer = (content: string, usd: number) =>
  json(200, { model: "google/gemini-3.8-flash", choices: [{ finish_reason: "stop", message: { content } }], usage: { cost: usd, prompt_tokens: 100, completion_tokens: 40 } });
let quoteAsks = 0;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  // QP1 (2026-10-21): the provider's free QUOTE endpoint — no answer here (503), so every figure stays the price list's (the
  // pins below compare those); asked, never billed
  if (url === "https://api.atlascloud.ai/api/v1/model/calculate") {
    quoteAsks++;
    return new Response(JSON.stringify({ code: 503, msg: "golden: no quote" }), { status: 503, headers: { "content-type": "application/json" } });
  }
  if (url === OR_URL) {
    const body = JSON.parse(String(init?.body)) as Any;
    log.llm.push(body);
    const name = body?.response_format?.json_schema?.name;
    if (name === "wan_replace_analysis") return orAnswer(JSON.stringify(llmAnswers.who), LLM_USD.who);
    // a body-size call that fails (a 400 — no retry on either path): today only the size words go, with the reason said
    if (name === "wan_body_sizes" && llmAnswers.bodiesFail) return json(400, { error: { message: "the body picture could not be read", code: 400 } });
    if (name === "wan_body_sizes") return orAnswer(JSON.stringify(llmAnswers.bodies), LLM_USD.bodies);
    if (name === "carousel_reading") return orAnswer(JSON.stringify(llmAnswers.reading), LLM_USD.reading);
    if (typeof llmAnswers.text === "string") return orAnswer(llmAnswers.text, LLM_USD.text);
    return json(500, { error: { message: "no answer set", code: 500 } });
  }
  if (url === `${ATLAS}/model/uploadMedia`) {
    const f = (init?.body as FormData).get("file") as File;
    const bytes = Buffer.from(await f.arrayBuffer());
    const url = `https://provider-files.example/up/${++upN}`;
    log.uploads.push({ name: f.name, type: f.type, len: bytes.length, sha: sha(bytes), url });
    return json(200, { code: 200, data: { download_url: url } });
  }
  const gen = /\/model\/(generateVideo|generateImage|generateAudio)$/.exec(url);
  if (url.startsWith(ATLAS + "/") && gen) {
    const body = String(init?.body);
    log.submits.push({ endpoint: gen[1], body });
    if (gen[1] === "generateImage") {
      imageInFlight++;
      imageMaxInFlight = Math.max(imageMaxInFlight, imageInFlight);
      await new Promise((r) => setTimeout(r, 15));
      imageInFlight--;
    }
    // the prediction's id from what was sent: the same body gets the same id on both paths, whatever the order
    return json(200, { code: 200, data: { id: `pred-${sha(body).slice(0, 12)}` } });
  }
  if (url.startsWith(RUNPOD + "/")) {
    log.runpod.push(String(init?.body));
    return json(200, { id: `job-${++rpN}`, status: "IN_QUEUE" });
  }
  if (url.startsWith("https://static.atlascloud.ai/")) return new Response("offline", { status: 404 }); // the model's saved schema stands in
  if (url.startsWith(OUT)) {
    const o = outputs.get(url);
    if (o) return new Response(new Uint8Array(o.bytes), { status: 200, headers: { "content-type": o.type, "content-length": String(o.bytes.length) } });
    return new Response("expired", { status: 404 });
  }
  if (url.startsWith(OWN + "/")) {
    const path = url.slice(OWN.length + 1);
    const o = files.get(path) ?? (bucket.get(path) ? { bytes: bucket.get(path)!.body, type: bucket.get(path)!.type ?? "application/octet-stream" } : undefined);
    if (o) return new Response(new Uint8Array(o.bytes), { status: 200, headers: { "content-type": o.type, "content-length": String(o.bytes.length) } });
    return new Response("not found", { status: 404 });
  }
  log.unknown.push(url);
  allUnknown.push(url);
  throw new Error(`unstubbed fetch: ${url}`);
}) as typeof fetch;

// ── the fake database: the runner golden's (JSON paths, projections, .or / .contains / upsert) + every write kept ──
function colOf(r: Row, col: string): Any {
  const parts = col.split(/->>?/).map((s) => s.trim());
  let v: Any = r[parts[0]];
  for (const k of parts.slice(1)) {
    if (v === null || v === undefined || typeof v !== "object") return null;
    v = v[k];
  }
  if (v === undefined || v === null) return null;
  return /->>[^>]*$/.test(col) && typeof v !== "string" ? (typeof v === "object" ? JSON.stringify(v) : String(v)) : v;
}
function project(r: Row, cols: string | null): Row {
  if (!cols || cols.trim() === "*") return clone(r);
  const out: Row = {};
  for (const part of cols.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\w+):(.+)$/.exec(part);
    const alias = m ? m[1] : part.split(/->>?/).pop()!.trim();
    out[alias] = clone(colOf(r, m ? m[2] : part));
  }
  return out;
}
function cond(expr: string): (r: Row) => boolean {
  const i = expr.indexOf(".");
  const j = expr.indexOf(".", i + 1);
  const col = expr.slice(0, i);
  const op = expr.slice(i + 1, j);
  const raw = expr.slice(j + 1);
  const val = raw.length > 1 && raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
  switch (op) {
    case "is":
      return (r) => (val === "null" ? colOf(r, col) === null : String(colOf(r, col)) === val);
    case "eq":
      return (r) => String(colOf(r, col)) === val;
    case "lt":
      return (r) => colOf(r, col) !== null && colOf(r, col) < val;
    case "lte":
      return (r) => colOf(r, col) !== null && colOf(r, col) <= val;
    case "gt":
      return (r) => colOf(r, col) !== null && colOf(r, col) > val;
    default:
      throw new Error(`fake db: or() operator ${op}`);
  }
}
const eqv = (x: unknown, v: unknown) => x === v || (typeof v === "string" && x !== null && typeof x !== "object" && String(x) === v);
const DEFAULTS: Record<string, () => Row> = {
  generations: () => ({ provider_job_id: null, image_urls: null, error: null, completed_at: null, archived_at: null, character_id: null, mode: null, r2_prefix: null, created_at: new Date().toISOString() }),
  workflow_steps: () => ({ inputs: null, outputs: null, generation_id: null, generation_ids: null, usd: 0, via_token: null, error: null, claimed_until: null, claimed_by: null, started_at: null, finished_at: null }),
};
type Write = { table: string; op: "insert" | "update"; payload: Any; ids: string[] };
class FakeDb {
  tables: Record<string, Row[]> = { workflow_runs: [], workflow_steps: [], generations: [], provider_keys: [], characters: [], character_assets: [], wardrobe_items: [] };
  writes: Write[] = [];
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
class FakeQuery implements PromiseLike<{ data: Any; error: Any }> {
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private cols: string | null = "*";
  private returning = false;
  private filters: ((r: Row) => boolean)[] = [];
  private payload: Any = null;
  private want: "many" | "single" | "maybe" = "many";
  private ords: { col: string; asc: boolean }[] = [];
  private skip = 0;
  private lim = Infinity;
  constructor(private db: FakeDb, private table: string) {}
  select(cols = "*") {
    if (this.op !== "select") this.returning = true;
    this.cols = cols;
    return this;
  }
  eq(c: string, v: unknown) { this.filters.push((r) => eqv(colOf(r, c), v)); return this; }
  neq(c: string, v: unknown) { this.filters.push((r) => !eqv(colOf(r, c), v)); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.some((v) => eqv(colOf(r, c), v))); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => colOf(r, c) === v); return this; }
  lt(c: string, v: Any) { this.filters.push((r) => colOf(r, c) !== null && colOf(r, c) < v); return this; }
  lte(c: string, v: Any) { this.filters.push((r) => colOf(r, c) !== null && colOf(r, c) <= v); return this; }
  gt(c: string, v: Any) { this.filters.push((r) => colOf(r, c) !== null && colOf(r, c) > v); return this; }
  gte(c: string, v: Any) { this.filters.push((r) => colOf(r, c) !== null && colOf(r, c) >= v); return this; }
  not(c: string, op: string, v: unknown) {
    if (op !== "is" || v !== null) throw new Error("fake db: not() only takes is null");
    this.filters.push((r) => colOf(r, c) !== null);
    return this;
  }
  contains(c: string, vs: unknown[]) {
    this.filters.push((r) => Array.isArray(colOf(r, c)) && vs.every((v) => (colOf(r, c) as unknown[]).includes(v)));
    return this;
  }
  or(expr: string) { const cs = expr.split(",").map(cond); this.filters.push((r) => cs.some((f) => f(r))); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.ords.push({ col, asc: o?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  range(a: number, b: number) { this.skip = a; this.lim = b - a + 1; return this; }
  single() { this.want = "single"; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  insert(rows: Any) { this.op = "insert"; this.payload = rows; return this; }
  upsert(rows: Any, o?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    if (!o?.ignoreDuplicates) throw new Error("fake db: only upsert … ignoreDuplicates");
    this.op = "upsert";
    this.payload = rows;
    return this;
  }
  update(patch: Any) { this.op = "update"; this.payload = patch; return this; }
  delete() { this.op = "delete"; return this; }
  then<A = { data: Any; error: Any }, B = never>(
    ok?: ((v: { data: Any; error: Any }) => A | PromiseLike<A>) | null,
    no?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return new Promise<{ data: Any; error: Any }>((res) => setImmediate(() => res(this.run()))).then(ok, no);
  }
  private shape(rows: Row[]) {
    const out = rows.map((r) => project(r, this.cols));
    if (this.want === "many") return { data: out, error: null };
    if (this.want === "single" && out.length !== 1) return { data: null, error: { message: `${out.length} rows` } };
    return { data: out[0] ?? null, error: null };
  }
  private run(): { data: Any; error: Any } {
    const t = (this.db.tables[this.table] ??= []);
    if (this.op === "insert" || this.op === "upsert") {
      const given: Row[] = Array.isArray(this.payload) ? this.payload : [this.payload];
      const list: Row[] = given.map((r) => ({ id: randomUUID(), ...(DEFAULTS[this.table]?.() ?? {}), ...clone(r) }));
      if (this.op === "insert" && list.some((r) => t.some((x) => x.id === r.id))) {
        return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
      }
      const fresh = list.filter((r) => !t.some((x) => x.id === r.id));
      t.push(...fresh);
      if (this.op === "insert") this.db.writes.push({ table: this.table, op: "insert", payload: clone(this.payload), ids: fresh.map((r) => r.id) });
      return this.returning ? this.shape(fresh) : { data: null, error: null };
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      for (const r of hit) Object.assign(r, clone(this.payload));
      if (hit.length) this.db.writes.push({ table: this.table, op: "update", payload: clone(this.payload), ids: hit.map((r) => r.id) });
      return this.returning ? this.shape(hit) : { data: null, error: null };
    }
    if (this.op === "delete") {
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      return { data: null, error: null };
    }
    let rows = [...hit];
    for (const o of [...this.ords].reverse()) {
      rows.sort((a, b) => {
        const x = colOf(a, o.col) ?? "";
        const y = colOf(b, o.col) ?? "";
        return (x < y ? -1 : x > y ? 1 : 0) * (o.asc ? 1 : -1);
      });
    }
    rows = rows.slice(this.skip, this.skip + this.lim);
    return this.shape(rows);
  }
}
const admin = (db: FakeDb) => db as unknown as Any;
const gens = (db: FakeDb) => db.tables.generations;
const genWrites = (db: FakeDb) => db.writes.filter((w) => w.table === "generations");
function keyRow(plain: string, provider = "atlas", id = KEY_ID, extra: Row = {}): Row {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.ATLAS_KEY_SECRET!).digest(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return { id, user_id: UID, provider, extra, name: "Test key", key_last4: plain.slice(-4), active: true, created_at: "2026-09-01T00:00:00Z", deleted_at: null,
    key_ciphertext: `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")}` };
}
const T0 = "2026-10-01T00:00:00Z";
const characterRow = (id: string, name: string, gender: "woman" | "man", settings: Obj = {}) => ({
  id, user_id: UID, name, gender, template_id: null, notes: "", extra: "", settings, default_outfit_id: null, created_at: T0, updated_at: T0, avatar_url: null,
});
const assetRow = (id: string, cid: string, role: string, url: string) =>
  ({ id, user_id: UID, character_id: cid, role, url, name: null, width: null, height: null, is_default: true, sort: 0, created_at: T0 });
const wardrobeRow = (id: string, kind: string, url: string, name: string | null = null) =>
  ({ id, user_id: UID, kind, folder: "", url, name, width: null, height: null, sort: 0, created_at: T0, labels: {}, tags: [] });
const freshDb = () => {
  const db = new FakeDb();
  db.tables.provider_keys.push(
    keyRow("stub-key-parity-1234"), keyRow(OR_KEY, "openrouter", "45454545-4545-4545-8545-454545454545"),
    keyRow("rpa_GOLDEN_PARITY_9012", "runpod", "46464646-4646-4646-8646-464646464646", { endpoints: { "qwen21-bfs": "goldenendpoint" } }),
  );
  return db;
};

// ── the media (ffmpeg + sharp, made here) ───────────────────────────────────────────────────────────────────────
const sharp = (await import("sharp")).default;
const tmp = mkdtempSync(join(tmpdir(), "workflows-parity-golden-"));
const ff = (args: string[]) => execFileSync(ffmpegPath as unknown as string, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
ff(["-f", "lavfi", "-i", "testsrc=size=64x114:rate=10", "-t", "2", "-c:v", "mpeg4", "-pix_fmt", "yuv420p", join(tmp, "clip.mp4")]);
ff(["-f", "lavfi", "-i", "testsrc2=size=96x170:rate=10", "-t", "2", "-c:v", "mpeg4", "-pix_fmt", "yuv420p", join(tmp, "out.mp4")]);
const CLIP = readFileSync(join(tmp, "clip.mp4"));
const OUT_MP4 = readFileSync(join(tmp, "out.mp4"));
rmSync(tmp, { recursive: true, force: true });
const png = (r: number, g: number, b: number, w = 64, h = 64) => sharp({ create: { width: w, height: h, channels: 3, background: { r, g, b } } }).png().toBuffer();
const jpg = (r: number, g: number, b: number, w = 120, h = 160) => sharp({ create: { width: w, height: h, channels: 3, background: { r, g, b } } }).jpeg().toBuffer();
/** a distinct picture per person and role (so the upload order is checked on the bytes) */
const PICS: Record<string, Buffer> = {};
for (let p = 0; p < 3; p++) {
  for (const [k, role] of [...ROLES, "outfit"].entries()) PICS[`${p}:${role}`] = await png(40 + p * 60, 30 + k * 50, 200 - p * 40, 48 + k * 8, 64 + p * 8);
}
const BG_PIC = await png(20, 140, 220, 96, 64);
const PROP_PICS = [await png(230, 20, 20, 50, 40), await png(10, 10, 10, 40, 50)];
outputs.set(`${OUT}video.mp4`, { bytes: OUT_MP4, type: "video/mp4" });


// ── the modules (after the env and the stubs) ───────────────────────────────────────────────────────────────────
const { BUILTINS } = await import("@/lib/workflows/builtins");
const SEEDANCE = await import("@/lib/workflows/builtins/seedance");
const SDT = await import("@/lib/seedance/texts.generated");
const { registry } = await import("@/lib/workflows/nodes/index");
const { validateDefinition } = await import("@/lib/workflows/validate");
const { estimateRun } = await import("@/lib/workflows/estimate");
const { createRun } = await import("@/lib/workflows/store");
const { runRecipe, runTask } = await import("@/lib/recipes/runtime");
const { RECIPES, recipeForNewRun } = await import("@/lib/recipes");
const { presetValuesFor } = await import("@/lib/workflows/presets");
const { rowSpendUsd, SPEND_SELECT } = await import("@/lib/mcp/guard");
const { buildWanJob } = await import("@/lib/workflows/wanJobBuild");
const { analyzeOwnClip } = await import("./analyze-clip-ref");
const { mergeAnalysis } = await import("@/lib/wan/compose");
const { readWanJob } = await import("@/lib/wan/request");
const { startWanJob } = await import("@/lib/wanStart");
const { startSwapJob } = await import("@/lib/swapStart");
const { readUpscaleBody, startUpscaleJob } = await import("@/lib/upscaleStart");
const { startCarousel } = await import("@/lib/carousel/start");
const { buildSlidePrompt, poseSentence } = await import("@/lib/carousel/prompts");
const { planSlides, CAROUSEL_USD_PER_SLIDE } = await import("@/lib/carousel/types");
const { getActiveAtlasKey } = await import("@/lib/atlasKeyStore");
const { settleWanGeneration } = await import("@/lib/wanSettle");
const { settleSwapGeneration } = await import("@/lib/swapSettle");
const { nanoEditRequestBody, upscaleRequestBody } = await import("@/lib/atlas");
const { estUpscaleUsd } = await import("@/lib/pricing");
type WorkflowDefinition = import("@/lib/workflows/types").WorkflowDefinition;
type WanJob = import("@/lib/wan/types").WanJob;

// ── the two paths' shared machinery ─────────────────────────────────────────────────────────────────────────────
/** one path's record: its database and what the stub saw */
type PathRecord = { db: FakeDb; log: Log; ids: string[] };
/** every row id the path made (in insert order) + the carousel's group id, then any other id given */
function idsOf(db: FakeDb, extra: string[] = []): string[] {
  const out = genWrites(db).filter((w) => w.op === "insert").flatMap((w) => w.ids);
  for (const g of gens(db)) {
    const c = isObj(g.params) && isObj(g.params.carousel) ? (g.params.carousel.id as string) : null;
    if (c && !out.includes(c)) out.push(c);
  }
  return [...out, ...extra.filter((x) => !out.includes(x))];
}
const ISO_RE = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g;
/** a value with the path's ids → <id0>, <id1> … and every timestamp → <ts>; `params.workflow` dropped wherever params is
 *  — and `params.references` (E1, 2026-10-12: a workflow step's row records the character pictures it was sent with; the
 *  bar's row does not — never a request field) */
function norm(v: unknown, ids: string[]): unknown {
  let s = JSON.stringify(v ?? null);
  ids.forEach((id, k) => {
    s = s.split(id).join(`<id${k}>`);
  });
  s = s.replace(ISO_RE, "<ts>");
  const out = JSON.parse(s) as unknown;
  const strip = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(strip);
    if (!isObj(x)) return x;
    const o: Obj = {};
    for (const [k, val] of Object.entries(x)) {
      if (k === "params" && isObj(val)) {
        const { workflow: _w, references: _r, ...rest } = val;
        void _w;
        void _r;
        o[k] = strip(rest);
      } else o[k] = strip(val);
    }
    return o;
  };
  return strip(out);
}
const normText = (t: string, ids: string[]) => {
  let s = t;
  ids.forEach((id, k) => {
    s = s.split(id).join(`<id${k}>`);
  });
  return s;
};
const sortKeys = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sortKeys) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v;
/** deep equality, key order ignored (a ROW is compared on its values; the WIRE is compared on its bytes) */
const deq = (a: unknown, b: unknown) => same(sortKeys(a), sortKeys(b));
/** the run of a workflow path */
const runOf = (db: FakeDb, id: string) => db.tables.workflow_runs.find((r) => r.id === id) as Any;
const stepOf = (db: FakeDb, runId: string, key: string) => db.tables.workflow_steps.find((s) => s.run_id === runId && s.key === key && s.map_index === null) as Any;
/** a map step's children in item order */
const kidsOf = (db: FakeDb, runId: string, key: string) =>
  db.tables.workflow_steps.filter((s) => s.run_id === runId && s.key === key && s.map_index !== null).sort((a, b) => a.map_index - b.map_index) as Any[];
/** the guard's spend of a row, read as the guard reads it (SPEND_SELECT) */
const spendOf = (row: Row) => rowSpendUsd(project(row, SPEND_SELECT) as Any);
/** a mirror on our storage: its bytes' sha256, and whether its still sits beside it */
const keyOf = (url: string) => url.slice(OWN.length + 1);
const mirrorSha = (url: unknown) => (typeof url === "string" && bucket.has(keyOf(url)) ? sha(bucket.get(keyOf(url))!.body) : null);
const hasPoster = (url: unknown) => typeof url === "string" && bucket.has(`${keyOf(url)}.poster.jpg`);

// ── (b) the graph runner's record ───────────────────────────────────────────────────────────────────────────────
// The graph runner is gone; what it did on these same inputs is kept in scripts/fixtures/workflows/parity/
// graph-runner.json.gz: each point of its path the checks read — its database (the runs without their definition
// snapshot, the steps, the generations rows, the generations writes), what the stub saw, what it put in the bucket, and
// its own figures — as it stood. Our storage's local base is "<LOCAL>" there; long strings (data URLs, file bodies,
// script code) are kept once, by hash ("@blob:<hash>").
const GRAPH_RECORD = join(FIX, "workflows", "parity", "graph-runner.json.gz");
type GraphPart = { tables: Record<string, Row[]>; writes: Write[]; log: Log | null; bucket: { key: string; type?: string; body: string }[]; extras: Any };
const BLOB = "@blob:";
const recorded = JSON.parse(gunzipSync(readFileSync(GRAPH_RECORD)).toString("utf8")) as { parts: Record<string, unknown>; blobs: Record<string, string> };
const unpack = <T,>(v: unknown): T => {
  const walk = (x: unknown): unknown => {
    if (typeof x === "string" && x.startsWith(BLOB)) {
      const s = recorded.blobs[x.slice(BLOB.length)];
      if (s === undefined) throw new Error(`the graph runner's record has no blob ${x}`);
      return s;
    }
    if (Array.isArray(x)) return x.map(walk);
    if (isObj(x)) return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y)]));
    return x;
  };
  return JSON.parse(JSON.stringify(walk(v)).split("<LOCAL>").join(LOCAL)) as T;
};
const partsRead = new Set<string>();
/** One point of (b): the database, the log (`log: true`) and the bucket put back as the graph runner left them; its
 *  figures (the run's id, the settle's outcome, the carousel's in-flight counts) answered. */
function graphPart<T>(name: string, db: FakeDb, opts: { log: boolean }): T {
  if (partsRead.has(name)) throw new Error(`graph part ${name} read twice`);
  partsRead.add(name);
  const packed = recorded.parts[name];
  if (!packed) throw new Error(`the graph runner's record has no part "${name}"`);
  const p = unpack<GraphPart>(packed);
  for (const t of ["workflow_runs", "workflow_steps", "generations"]) db.tables[t] = p.tables[t];
  db.writes = [...db.writes.filter((w) => w.table !== "generations"), ...p.writes];
  if (opts.log && p.log) log = p.log;
  for (const b of p.bucket) bucket.set(b.key, { body: Buffer.from(b.body, "base64"), ...(b.type ? { type: b.type } : {}) });
  return p.extras as T;
}

/** the run row the MCP's run order makes (values in run mode, the estimate, createRun with the via stamp) — not advanced */
async function makeBuiltinRun(db: FakeDb, def: WorkflowDefinition, ref: string, values: Obj, id?: string): Promise<Any> {
  const v = validateDefinition(def, registry);
  if (!v.ok) throw new Error(`not valid: ${JSON.stringify(v.errors)}`);
  const pv = presetValuesFor(v.definition, values, { mode: "run" });
  if (!pv.ok) throw new Error(`values: ${JSON.stringify(pv.errors)}`);
  const estimate = estimateRun(v.definition, pv.values, [], registry);
  return createRun(admin(db), {
    ...(id ? { id } : {}),
    userId: UID,
    workflow: { id: null, slug: ref, name: v.definition.name, version: v.definition.version, definition: v.definition },
    inputs: pv.values,
    params: { via: VIA, source: "mcp" },
    estimate,
  });
}
/** (c): the same run row (createRun stamps the recipe that runs it), run by the recipe runtime. The task's waits move a
 *  fake clock (a retry's backoff passes); each time the task polls, every row still
 *  processing gets the provider's answer from `respond` (the REAL settle and its hook) — once per row. */
async function runRecipePath(db: FakeDb, slug: string, def: WorkflowDefinition, values: Obj, id: string, respond: (db: FakeDb, row: Any) => Promise<unknown>, reg?: Any): Promise<{ runId: string; outcome: string; waits: number }> {
  const run = await makeBuiltinRun(db, def, `builtin:${slug}`, values, id);
  if (runOf(db, run.id).params.recipe !== slug) throw new Error(`createRun stamped ${runOf(db, run.id).params.recipe}, not ${slug}`);
  let waits = 0;
  let clock = Date.now();
  const settled = new Set<string>();
  const outcome = await runRecipe(RECIPES[slug], run.id, {
    admin: admin(db),
    taskId: "task-recipe",
    ...(reg ? { runner: { registry: reg } } : {}),
    now: () => clock,
    wait: async (ms) => {
      waits++;
      clock += ms;
      if (waits > 80) throw new Error("the recipe waited 80 times");
    },
    poll: async () => {
      for (const g of gens(db).filter((x) => x.status === "processing" && !settled.has(x.id))) {
        settled.add(g.id);
        await respond(db, g);
      }
    },
  });
  return { runId: run.id, outcome, waits };
}
/** (c) against (b) at the end of both: the wire (every upload, LLM request, submit and RunPod body — as sets: the graph
 *  starts side by side what the recipe starts in order), every step row (map items too: status, attempt, what went in,
 *  what came out, the words, the spend, the linked rows), every generations row, and the run */
function recipeVsGraph(tag: string, dbB: FakeDb, logB: Log, dbC: FakeDb, logC: Log, runId: string, cRun: { outcome: string }, slug: string): void {
  const t = `${tag} · RECIPE`;
  const ids = idsOf(dbB);
  const bag = (l: Log) => ["uploads", "llm", "submits", "runpod", "unknown"].map((k) => (l[k as keyof Log] as unknown[]).map((x) => JSON.stringify(norm(x, ids))).sort());
  check(`${t}: WIRE every upload, LLM request, submit and RunPod body = the graph runner's, byte for byte`, same(bag(logB), bag(logC)),
    bag(logB).map((x, i) => [x.length, bag(logC)[i].length]));
  // CB4 (2026-12-02): the graph runner's record is the Carousel's version 3; version 4 adds the grid's branch, which a run
  // without a grid skips — its six rows (all skipped, nothing sent) are checked here and left out of the comparison
  const added = slug === "carousel" ? CAROUSEL_GRID_STEPS : [];
  if (added.length) {
    const rowsAdded = dbC.tables.workflow_steps.filter((x) => x.run_id === runId && added.includes(x.key)) as Any[];
    check(`${t}: CB4 the grid's six steps (no grid in this run) — each skipped, nothing sent, no row`,
      rowsAdded.length === added.length && rowsAdded.every((x) => x.status === "skipped" && !x.generation_id && !x.generation_ids && x.attempt === 0),
      rowsAdded.map((x) => [x.key, x.status, x.attempt]));
  }
  const steps = (db: FakeDb) => db.tables.workflow_steps.filter((x) => x.run_id === runId && !(db === dbC && added.includes(x.key))).sort((x, y) => (x.id < y.id ? -1 : 1)) as Any[];
  const declared = (row: Any, side: "inputs" | "outputs") => (row.kind === "script" ? (specOfDef(slug, row.key)?.with?.ports?.[side] ?? null)?.map((p: Any) => p.key) ?? null : null);
  const pick = (v: Any, keys: string[] | null) => (keys && isObj(v) ? Object.fromEntries(keys.map((k) => [k, v[k] ?? null])) : (v ?? null));
  const view = (row: Any) => ({
    key: row.key, i: row.map_index, kind: row.kind, status: row.status, attempt: row.attempt, usd: r6(row.usd),
    inputs: pick(row.inputs, declared(row, "inputs")), outputs: pick(row.outputs, declared(row, "outputs")),
    error: row.kind === "script" ? scriptWords(row.error) || null : (row.error ?? null), gen: row.generation_id ?? null, gens: row.generation_ids ?? null,
  });
  const sb = steps(dbB).map(view);
  const sc = steps(dbC).map(view);
  const diffs = sb.map((x, i) => (deq(norm(x, ids), norm(sc[i], ids)) ? null : { b: x, c: sc[i] })).filter(Boolean);
  check(`${t}: every step row (map items too) — status, attempt, what went in, what came out, the words, the spend, the rows = the graph runner's`, sb.length === sc.length && !diffs.length,
    { n: [sb.length, sc.length], diffs: diffs.slice(0, 2) });
  const rows = (db: FakeDb) => gens(db).map((g) => norm(g, ids)).sort((x, y) => (JSON.stringify(x) < JSON.stringify(y) ? -1 : 1));
  check(`${t}: every generations row = the graph runner's (ids and times aside)`, deq(rows(dbB), rows(dbC)), { b: gens(dbB).length, c: gens(dbC).length });
  const rb = runOf(dbB, runId);
  const rc0 = runOf(dbC, runId);
  // CB4: version 4's run — minus the grid's six skipped steps in its counts, and its grid outputs (null without a grid)
  const rc = added.length
    ? {
      ...rc0,
      counts: rc0.counts ? { ...rc0.counts, steps: rc0.counts.steps - added.length, skipped: rc0.counts.skipped - added.length } : rc0.counts,
      outputs: rc0.outputs && rc0.outputs.grids === null && rc0.outputs.gridSlides === null ? Object.fromEntries(Object.entries(rc0.outputs).filter(([k]) => k !== "grids" && k !== "gridSlides")) : rc0.outputs,
    }
    : rc0;
  check(`${t}: the run — ${rb.status}, the same error, outputs, step counts and cost; stamped`,
    cRun.outcome === rb.status && rc.status === rb.status && rc.error === (rb.error ? String(rb.error).replace(/^(Step "[^"]+": )Script: ([\s\S]*) \(line \d+\)$/, "$1$2") : rb.error) && deq(norm(rc.outputs, ids), norm(rb.outputs, ids)) && deq(rc.counts, rb.counts) &&
    r6(rc.cost.paidUsd) === r6(rb.cost.paidUsd) && r6(rc.cost.llmUsd) === r6(rb.cost.llmUsd) && rc.params.recipe === slug,
    { outcome: cRun.outcome, b: [rb.status, rb.error, rb.counts, rb.cost], c: [rc.status, rc.error, rc.counts, rc.cost] });
}
/** CB4: the Carousel's version-4 grid branch (src/lib/workflows/builtins/carousel.ts) */
const CAROUSEL_GRID_STEPS = ["gridRefs", "gridReading", "gridRead", "gridPlan", "grid", "split"];
const specOfDef = (slug: string, key: string) => Object.values(BUILTINS).find((d) => d.slug === slug)?.steps.find((s) => s.key === key) as Any;
/** the provider says the row's prediction is done / failed (the Atlas webhook) — the REAL settle (and, for a stamped
 *  row, the hook) */
async function settleDone(db: FakeDb, id: string, url: string): Promise<string> {
  const row = gens(db).find((g) => g.id === id);
  if (!row) throw new Error(`no row ${id}`);
  return settleWanGeneration(admin(db), clone(row) as Any, { state: "done", url, nsfw: false }, { source: "webhook" });
}
async function settleFailed(db: FakeDb, id: string, error: string): Promise<string> {
  const row = gens(db).find((g) => g.id === id);
  if (!row) throw new Error(`no row ${id}`);
  return settleWanGeneration(admin(db), clone(row) as Any, { state: "failed", error }, { source: "webhook" });
}

/** a script step's refusal → its words: the graph runner's record says "Script: <words> (line N)"; today's core says the words (PINNED) */
const scriptWords = (e: unknown) => String(e ?? "").replace(/^Script: /, "").replace(/ \(line \d+\)$/, "");
const mimeOf = (dataUrl: string) => /^data:([^;,]+);base64,/.exec(dataUrl)?.[1] ?? null;
const bytesOf64 = (dataUrl: string) => Buffer.from(dataUrl.replace(/^data:[^;,]+;base64,/, ""), "base64").length;
/** an llm step's `request` output against the body the stub recorded: the same body, each media part in its place as
 *  { type, file (the step's own file, in the order of its parts), bytes (the data URL's), mime, … } */
function requestMatches(stepRow: Any, recorded: Any): { ok: boolean; why: string } {
  const req = stepRow?.outputs?.request;
  if (!isObj(req) || !isObj(recorded)) return { ok: false, why: "no request / no recorded body" };
  const files = (Array.isArray(stepRow.inputs?.parts) ? stepRow.inputs.parts : []).filter((p: Any) => isObj(p) && typeof p.file === "string").map((p: Any) => p.file);
  const strip = (body: Any) => ({
    ...body,
    messages: (body.messages as Any[]).map((m) => (Array.isArray(m.content) ? { ...m, content: m.content.map((c: Any) => (c.type === "text" ? c : { type: c.type })) } : m)),
  });
  if (!same(strip(req), strip(recorded))) return { ok: false, why: "the body differs beside the media" };
  const sentMedia = (recorded.messages as Any[]).flatMap((m) => (Array.isArray(m.content) ? m.content.filter((c: Any) => c.type !== "text") : []));
  const shownMedia = (req.messages as Any[]).flatMap((m: Any) => (Array.isArray(m.content) ? m.content.filter((c: Any) => c.type !== "text") : []));
  if (sentMedia.length !== shownMedia.length || sentMedia.length !== files.length) return { ok: false, why: `${sentMedia.length} sent, ${shownMedia.length} shown, ${files.length} files` };
  for (const [i, sent] of sentMedia.entries()) {
    const url = sent.image_url?.url ?? sent.video_url?.url ?? "";
    const v = shownMedia[i];
    if (v.type !== sent.type || v.file !== files[i] || v.bytes !== bytesOf64(url) || v.mime !== mimeOf(url)) return { ok: false, why: `media ${i}: ${JSON.stringify(v)}` };
  }
  return { ok: true, why: "" };
}
/** an llm step's `response` output = the stub's answer (the text as the transport trimmed it, the usage) */
const responseIs = (stepRow: Any, content: string, usd: number) =>
  same(stepRow?.outputs?.response, { content, finish_reason: "stop", model: "google/gemini-3.8-flash", usage: { prompt_tokens: 100, completion_tokens: 40, cost: usd } });

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// V. Video — wan-golden's cases, the analysis on and off, a hand edit, a failed body-size call: model{alibaba/wan-3.0-prime/reference-to-video}
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section = "V";
type GoldenChar = { gender: "woman" | "man"; face: boolean; body?: boolean; expressions?: boolean; outfit?: boolean; target?: string; figure?: Record<string, string> };
type GoldenCase = { name: string; job: { characters: GoldenChar[]; background?: boolean; user?: string; keep?: string[]; notes?: string[]; changes?: string[]; description?: string; describe?: boolean; props?: { url: string; label: string }[] } };
const GOLDEN_DIR = join(ROOT, "src", "lib", "wan", "golden");
const CASES = JSON.parse(readFileSync(join(GOLDEN_DIR, "cases.json"), "utf8")) as GoldenCase[];
const NOTES = "she keeps the same moves; keep the room as it is";

/** a case's characters, pictures, outfits, background and props in a fresh database (+ the files on our storage) */
function seedVideo(c: GoldenCase): { db: FakeDb; values: Obj; props: { url: string; label: string }[] } {
  const db = freshDb();
  files.set(`uploads/${UID}/clip.mp4`, { bytes: CLIP, type: "video/mp4" });
  const entries: Obj[] = [];
  c.job.characters.forEach((g, p) => {
    const person = PEOPLE[p];
    db.tables.characters.push(characterRow(person.id, person.name, g.gender, { describe: c.job.describe === true }));
    for (const role of ROLES) {
      if (role !== "face" && !g[role]) continue;
      const path = `characters/${UID}/${person.id}/refs/${role}.png`;
      files.set(path, { bytes: PICS[`${p}:${role}`], type: "image/png" });
      db.tables.character_assets.push(assetRow(assetId(p, role), person.id, role, own(path)));
    }
    if (g.outfit) {
      const path = `wardrobe/${UID}/outfits/outfit-${p}.png`;
      files.set(path, { bytes: PICS[`${p}:outfit`], type: "image/png" });
      db.tables.wardrobe_items.push(wardrobeRow(outfitId(p), "outfit", own(path), `outfit ${p}`));
    }
    entries.push({ characterId: person.id, outfitId: g.outfit ? outfitId(p) : null });
  });
  if (c.job.background) {
    const path = `wardrobe/${UID}/backgrounds/beach.png`;
    files.set(path, { bytes: BG_PIC, type: "image/png" });
    db.tables.wardrobe_items.push(wardrobeRow(BACKGROUND, "background", own(path), "beach"));
  }
  const props = (c.job.props ?? []).map((x, i) => {
    const path = `wardrobe/${UID}/misc/${x.url}`;
    files.set(path, { bytes: PROP_PICS[i % PROP_PICS.length], type: "image/jpeg" });
    return { url: own(path), label: x.label };
  });
  const values: Obj = {
    clip: own(`uploads/${UID}/clip.mp4`),
    characters: entries,
    ...(c.job.background ? { backgroundId: BACKGROUND } : {}),
    ...(props.length ? { props } : {}),
    notes: NOTES,
    extra: c.job.user ?? "",
    describe: c.job.describe === true,
    resolution: "480p",
    duration: "auto",
    ratio: "adaptive",
    audio: true,
  };
  return { db, values, props };
}
/** the analysis stub's answers for a case: the who's-who gives its targets / keep / notes / changes / description, the
 *  body call its sizes — so mergeAnalysis rebuilds the case's job */
function analysisAnswers(c: GoldenCase): { who: Obj; bodies: Obj } {
  const chars = c.job.characters;
  return {
    who: {
      people: chars.map((_, i) => ({ id: `p${i + 1}`, description: `the person ${i + 1}`, on_screen: "0–2 s" })),
      assignments: chars.flatMap((g, i) => (g.target ? [{ label: `Subject ${i + 1}`, person: `p${i + 1}`, target: g.target }] : [])),
      keep: c.job.keep ?? [],
      notes: c.job.notes ?? [],
      changes: c.job.changes ?? [],
      description: c.job.description ?? "",
      problems: [],
    },
    bodies: { bodies: chars.flatMap((g, i) => (g.figure ? [{ label: `Subject ${i + 1}`, ...g.figure }] : [])) },
  };
}
/** (a) the Video bar today: its job (built per person by the MCP's builder, joined in order — the job the Studio's
 *  form holds), the analysis in the MCP's order (the analysis, mergeAnalysis, readWanJob), then POST /api/video's
 *  body through the route's mapping into startWanJob */
/** the analysis today's path made (runAnalysis' { model, usd, analysis, bodies, checks }), for the raw run's output */
let todayAnalysis: unknown = null;
async function todayVideo(db: FakeDb, values: Obj, props: { url: string; label: string }[], analyze: boolean, promptOverride?: string): Promise<Any> {
  todayAnalysis = null;
  const builds = [];
  for (const [i, e] of (values.characters as Obj[]).entries()) {
    builds.push(await buildWanJob(admin(db), UID, {
      clip_url: values.clip as string,
      character_id: e.characterId as string,
      outfit_id: (e.outfitId as string | null) ?? null,
      ...(i === 0 && values.backgroundId ? { background_id: values.backgroundId as string } : {}),
      ...(i === 0 && props.length ? { misc: props } : {}),
      ...(i === 0 ? { notes: values.notes as string, extra: values.extra as string } : {}),
    }));
  }
  const first = builds[0].job;
  const read = readWanJob({ ...first, characters: builds.map((b) => b.job.characters[0]), describe: values.describe });
  if (!read.ok) throw new Error(read.error);
  let job: WanJob = read.job;
  const body: Obj = { id: randomUUID(), settings: { resolution: values.resolution, duration: values.duration, ratio: values.ratio, audio: values.audio, seed: null } };
  if (analyze) {
    const { result } = await analyzeOwnClip(job, Date.now() + 250_000, OR_KEY);
    const merged: WanJob = { ...job };
    mergeAnalysis(merged, result);
    const again = readWanJob(merged);
    if (!again.ok) throw new Error(again.error);
    job = again.job;
    Object.assign(body, { analysisUsd: result.usd, analysis: result });
    todayAnalysis = result;
  }
  Object.assign(body, { job, characterId: builds[0].characterId, characterIds: builds.map((b) => b.characterId) }, promptOverride !== undefined ? { promptOverride } : {});
  const active = await getActiveAtlasKey(admin(db), UID);
  if (!active) throw new Error("no key");
  const { key, ...keyInfo } = active;
  // POST /api/video's mapping (src/app/api/video/route.ts), + the MCP's via stamp
  return startWanJob(admin(db), UID, {
    id: body.id as string,
    job,
    settings: body.settings as Any,
    analysisUsd: Number(body.analysisUsd),
    analysis: body.analysis,
    characterId: body.characterId as string,
    characterIds: (body.characterIds as unknown[]).slice(0, 3).map((x) => (typeof x === "string" ? x : null)),
    key,
    keyInfo,
    deadlineMs: Date.now() + 280_000,
    ...(typeof body.promptOverride === "string" ? { promptOverride: body.promptOverride } : {}),
    extraParams: { via: VIA },
  });
}

const goldenPrompt = (name: string) => readFileSync(join(GOLDEN_DIR, `${name}.txt`), "utf8");
/** single-person cases whose prompt needs nothing from the analysis: their composed prompt is the golden one with
 *  the analysis off too */
const NEEDS_NO_ANALYSIS = new Set(["01-one-woman-face-only", "03-one-man-new-background"]);
/** wanStart's upload names (the token without "@", the role, the file's extension) */
const TODAY_UPLOAD_NAME = /^(Image\d+|Video1)-(face|body|expressions|outfit|background|prop|video)\.[a-z0-9]+$/;
const extOf = (name: string) => /\.([a-z0-9]+)$/.exec(name)?.[1] ?? "";
let videoRuns = 0;

/** EX2 (2026-10-25): the case's first `k` references become Subject 1's EXTRAS (her pictures, role extra, each labelled as
 *  the reference was) — today's path still sends them as misc (her pictures' URLs, the labels), the raw run names them by
 *  id on the character entry (`extras`) and sends only the rest as `props`: the who step's extrasAsProps puts them back as
 *  the job's first props, so both paths must ship the same bytes */
function asHerExtras(seed: ReturnType<typeof seedVideo>, k: number): string[] {
  const ids: string[] = [];
  seed.props.slice(0, k).forEach((p, i) => {
    const from = p.url.slice(OWN.length + 1);
    const path = `characters/${UID}/${PEOPLE[0].id}/refs/extra-${i}.jpg`;
    files.set(path, files.get(from)!);
    const id = idOf("e7e7e7e7", i + 1);
    seed.db.tables.character_assets.push({ ...assetRow(id, PEOPLE[0].id, "extra", own(path)), is_default: false, sort: i, label: p.label, for_use: "any" });
    seed.props[i] = { url: own(path), label: p.label };
    ids.push(id);
  });
  return ids;
}
/** (c) against (b): the recipe sends what the graph runner sends — every upload, every LLM request and the submit body
 *  byte for byte — and leaves the same steps (status, attempt, what went in, what came out) and the same run. (b) is
 *  compared BEFORE its settle (its model step still running), so the run and the paid step are compared after (c)'s. */
/** NE1 (2026-12-18): script ports the recording has and today's definition no longer does (the butt switch, removed) */
const RETIRED_PORTS: ReadonlySet<string> = new Set(["naturalButt"]);
function recipeCase(tag: string, dbB: FakeDb, logB: Log, dbC: FakeDb, logC: Log, runId: string, cRun: { outcome: string; waits: number }, refused: boolean): void {
  const t = `${tag} · RECIPE`;
  check(`${t}: WIRE every upload (order, type, bytes, name), every LLM request and every submit body = the graph runner's, byte for byte`,
    JSON.stringify(logC.uploads) === JSON.stringify(logB.uploads) && JSON.stringify(logC.llm) === JSON.stringify(logB.llm) &&
    JSON.stringify(logC.submits) === JSON.stringify(logB.submits) && logC.runpod.length === 0 && logC.unknown.length === 0,
    { uploads: [logB.uploads.length, logC.uploads.length], llm: [logB.llm.length, logC.llm.length], submits: [logB.submits[0]?.body.slice(0, 200), logC.submits[0]?.body.slice(0, 200)], unknown: logC.unknown });
  const steps = (db: FakeDb) => db.tables.workflow_steps.filter((x) => x.run_id === runId).sort((x, y) => (x.key < y.key ? -1 : 1)) as Any[];
  const sb = steps(dbB);
  const sc = steps(dbC);
  const scriptKeys = (row: Any) => (isObj(row.inputs?.ports) ? (row.inputs.ports.outputs as Any[]).map((o) => o.key) : null);
  const inputsOf = (row: Any) => {
    if (!isObj(row.inputs)) return row.inputs ?? null;
    if (row.kind !== "script") return row.inputs;
    const { code: _c, ports, ...rest } = row.inputs as Any;
    void _c;
    return Object.fromEntries((ports.inputs as Any[]).filter((p) => !RETIRED_PORTS.has(p.key)).map((p) => [p.key, rest[p.key] ?? null]));
  };
  // NE1 (2026-12-18): the recording predates the removed "Butt natural, never exaggerated" switch; every recorded case
  // had it off (no line), so the merge's lines are the same without it — the check says so instead of ignoring it.
  const retiredOn = sb.filter((x) => x.kind === "script" && isObj(x.inputs) && [...RETIRED_PORTS].some((k) => (x.inputs as Any)[k] === true));
  check(`${t}: the recording's retired switches (NE1: naturalButt) were off`, retiredOn.length === 0, retiredOn.map((x) => x.key));
  const diffs: unknown[] = [];
  for (const x of sb) {
    const y = sc.find((z) => z.key === x.key);
    if (!y) {
      diffs.push([x.key, "missing"]);
      continue;
    }
    if (x.key === "video" && !refused) continue; // (b)'s still running here; compared below
    const keys = scriptKeys(x);
    const outB = keys && x.outputs ? Object.fromEntries(keys.map((k: string) => [k, x.outputs?.[k] ?? null])) : x.outputs;
    const outC = keys && y.outputs ? Object.fromEntries(keys.map((k: string) => [k, y.outputs[k] ?? null])) : y.outputs;
    const errB = x.kind === "script" ? scriptWords(x.error) || null : x.error;
    if (x.status !== y.status || x.attempt !== y.attempt || x.kind !== y.kind || !deq(inputsOf(x), y.inputs ?? null) || !deq(outB ?? null, outC ?? null) || (errB ?? null) !== (y.error ?? null) || r6(x.usd) !== r6(y.usd)) {
      diffs.push({ key: x.key, b: [x.status, x.attempt, errB, inputsOf(x), outB, x.usd], c: [y.status, y.attempt, y.error, y.inputs, outC, y.usd] });
    }
  }
  check(`${t}: the steps — status, attempt, what went in, what came out, the words of a refusal — = the graph runner's`, sb.length === sc.length && diffs.length === 0, diffs);
  const run = runOf(dbC, runId);
  if (refused) {
    check(`${t}: refused in the same words; the run failed, nothing made`,
      cRun.outcome === "failed" && run.status === "failed" && /^Step "prompt": /.test(run.error) && gens(dbC).length === 0, { outcome: cRun.outcome, error: run.error });
    return;
  }
  const v = sc.find((z) => z.key === "video");
  const g = gens(dbC)[0];
  check(`${t}: the paid step settled through the real settle + hook; the run is done with the video, the prompt and the analysis; the row is linked and stamped`,
    cRun.outcome === "done" && run.status === "done" && v.status === "done" && v.generation_id === g?.id && g?.status === "completed" &&
    run.outputs?.video === g.image_urls?.[0] && run.outputs?.prompt === sc.find((z) => z.key === "prompt").outputs?.prompt &&
    isObj(run.outputs?.analysis) && g.params?.workflow?.runId === runId && g.params?.workflow?.key === "video" && same(g.params?.via, VIA) &&
    run.cost.paidUsd === r6(spendOf(g)) && run.counts?.done + run.counts?.skipped === 9 && run.params.recipe === "video",
    { outcome: cRun.outcome, status: run.status, error: run.error, step: [v?.status, v?.generation_id], counts: run.counts, cost: run.cost });
}

async function videoCase(c: GoldenCase, analyze: boolean, promptOverride?: string, bodiesFail = false, herExtras = 0): Promise<void> {
  const tag = `${c.name} · analysis ${analyze ? "on" : "off"}${promptOverride !== undefined ? " · a hand-edited prompt" : ""}${bodiesFail ? " · the body-size call fails today = picture only raw" : ""}${herExtras ? ` · EX2 her ${herExtras} extra${herExtras > 1 ? "s" : ""} = the first props` : ""}`;
  const answers = analysisAnswers(c);
  llmAnswers = { who: answers.who, bodies: answers.bodies, bodiesFail };
  // (a) today
  resetLog();
  const seedA = seedVideo(c);
  if (herExtras) asHerExtras(seedA, herExtras);
  const a = await todayVideo(seedA.db, seedA.values, seedA.props, analyze, promptOverride);
  const logA = log;
  const analysisA = todayAnalysis as Any;
  // (b) the raw template — and (c) the recipe, on the same inputs and the same run id
  const seedRaw = () => {
    const seed = seedVideo(c);
    if (herExtras) {
      const ids = asHerExtras(seed, herExtras);
      const rest = seed.props.slice(herExtras);
      const entries = seed.values.characters as Obj[];
      seed.values.characters = [{ ...entries[0], extras: ids }, ...entries.slice(1)];
      if (rest.length) seed.values.props = rest;
      else delete seed.values.props;
    }
    return seed;
  };
  resetLog();
  const seedB = seedRaw();
  // V1: the body as inputs — the sizes today's stub answers (when the analysis is on and the call answers), else picture
  // only; the standard lines off (today's path has none)
  const figure = analyze && !bodiesFail ? (c.job.characters.find((g) => g.gender === "woman" && g.body && g.figure)?.figure ?? null) : null;
  const body = { ...(figure ? { sizes: "use sizes", ...figure } : { sizes: "picture only" }), fitLine: false, clingyFabric: false, skinLine: false, handsLine: false };
  const runId = idOf("7ec17e00", videoRuns + 1);
  const b = graphPart<Any>(`V ${tag}`, seedB.db, { log: true });
  const logB = log;
  videoRuns++;
  resetLog();
  const seedC = seedRaw();
  const cRun = await runRecipePath(seedC.db, "video", BUILTINS.video, { ...seedC.values, analyze, ...body, ...(promptOverride !== undefined ? { promptOverride } : {}) }, runId, (db, g) => settleDone(db, g.id, `${OUT}video.mp4`));
  const logC = log;
  recipeCase(tag, seedB.db, logB, seedC.db, logC, runId, cRun, !a.ok);
  const run = () => runOf(seedB.db, b.runId);
  const step = (k: string) => stepOf(seedB.db, b.runId, k);
  if (!a.ok) {
    // refused today (several people without the analysis: no targets) → the run fails at the prompt script, in the same
    // words after the graph runner's "Script: " (and its line) — PINNED; nothing made, nothing sent
    check(`${tag}: refused by both in the same words (raw: the "Assemble the Wan prompt" script's, after "Script: "), nothing written, nothing sent`,
      run().status === "failed" && step("prompt").status === "failed" && /^Script: /.test(step("prompt").error) && scriptWords(step("prompt").error) === a.error &&
      run().error === `Step "prompt": ${step("prompt").error}` && step("video").status === "cancelled" && step("merge").status === "done" &&
      gens(seedA.db).length === 0 && gens(seedB.db).length === 0 &&
      logA.submits.length + logA.uploads.length + logB.submits.length + logB.uploads.length + logB.llm.length === 0, { a, run: { status: run().status, error: run().error } });
    return;
  }
  const rowA = gens(seedA.db)[0];
  const rowB = gens(seedB.db)[0];
  if (herExtras) {
    const who = step("who").outputs ?? {};
    check(`${tag}: the who step — her extras out (labelled), the job's props = her extras first, then the run's own (the misc today's path sent)`,
      same((who.extras as Obj[]).map((x) => [x.url, x.label]), seedB.props.slice(0, herExtras).map((x) => [x.url, x.label])) &&
      same(((who.job as Obj).props as Obj[]).map((x) => [x.url, x.label]), seedA.props.map((x) => [x.url, x.label])) &&
      same(((who.references as Obj).props as Obj[]).map((x) => x.url), seedA.props.map((x) => x.url)), { extras: who.extras, props: (who.job as Obj)?.props });
  }
  check(`${tag}: the raw run's model step is linked to its deterministic row (a model run of the Wan 3.0 model), still running`,
    !!rowB && step("video").status === "running" && step("video").generation_id === rowB.id && run().status === "running" &&
    rowB.mode === "model" && rowB.model === "alibaba/wan-3.0-prime/reference-to-video", { step: step("video"), adv: b.adv, error: run().error });
  // ── the WIRE ──
  const bytesOf = (l: Log) => l.uploads.map((u) => ({ type: u.type, len: u.len, sha: u.sha }));
  check(`${tag}: WIRE every upload — order, type, bytes (sha256) = today's`, logA.uploads.length > 0 && same(bytesOf(logA), bytesOf(logB)), { a: bytesOf(logA), b: bytesOf(logB) });
  check(`${tag}: WIRE the upload names — today's <token>-<role>.<ext>; the run core's input_<k>.<ext>, the same extensions (pinned: the run core names its files)`,
    logA.uploads.every((u) => TODAY_UPLOAD_NAME.test(u.name)) && logB.uploads.every((u, k) => u.name === `input_${k}.${extOf(u.name)}`) &&
    same(logA.uploads.map((u) => extOf(u.name)), logB.uploads.map((u) => extOf(u.name))), { a: logA.uploads.map((u) => u.name), b: logB.uploads.map((u) => u.name) });
  check(`${tag}: WIRE the generateVideo body = submitWan's, byte for byte`,
    logA.submits.length === 1 && logB.submits.length === 1 && logB.submits[0].endpoint === "generateVideo" && logA.submits[0].body === logB.submits[0].body,
    { a: logA.submits[0]?.body.slice(0, 400), b: logB.submits[0]?.body.slice(0, 400) });
  const llmName = (x: Any) => x?.response_format?.json_schema?.name;
  const whoReqs = (l: Obj[]) => l.filter((x) => llmName(x) === "wan_replace_analysis");
  const bodyReqs = (l: Obj[]) => l.filter((x) => llmName(x) === "wan_body_sizes");
  if (analyze) {
    // today: the who's-who and the body sizes at once (runAnalysis); raw: two llm steps — each request byte for byte
    check(`${tag}: WIRE the "Who is who" request (system, the parts in order — the notes, the clip, the faces, outfits, background, references —, 0.2, reasoning, the schema) = today's, byte for byte`,
      whoReqs(logA.llm).length === 1 && whoReqs(logB.llm).length === 1 && JSON.stringify(whoReqs(logA.llm)[0]) === JSON.stringify(whoReqs(logB.llm)[0]), { a: logA.llm.length, b: logB.llm.length });
    check(`${tag}: WIRE ONE Gemini call on the raw path — no "Body sizes" request (today's: ${bodyReqs(logA.llm).length}; the sizes are inputs)`,
      bodyReqs(logB.llm).length === 0 && logB.llm.length === 1 && logA.llm.length === 1 + bodyReqs(logA.llm).length,
      { a: bodyReqs(logA.llm).length, b: logB.llm.length });
  } else check(`${tag}: WIRE no LLM call on either path`, logA.llm.length === 0 && logB.llm.length === 0);
  check(`${tag}: WIRE the stamp — the same prediction ("atlas:" + its id), processing`,
    typeof rowA.provider_job_id === "string" && rowA.provider_job_id.startsWith("atlas:pred-") && rowA.provider_job_id === rowB.provider_job_id &&
    rowA.status === "processing" && rowB.status === "processing", { a: rowA.provider_job_id, b: rowB.provider_job_id });
  const shipped = JSON.parse(logA.submits[0].body).prompt as string;
  if (promptOverride !== undefined) check(`${tag}: WIRE the hand edit ships on both`, shipped === promptOverride);
  else if ((analyze && !bodiesFail) || NEEDS_NO_ANALYSIS.has(c.name)) {
    // (the golden files carry Gemini's sizes: raw, the same sizes as inputs)
    check(`${tag}: WIRE the prompt that ships = the golden file, byte for byte (trimmed, as serve.py sent it)`, shipped === goldenPrompt(c.name).trim(), { got: shipped.slice(0, 200) });
  }
  // ── the steps: what each call sent and answered, what each script made ──
  const an = step("analysis");
  // V1: the run's analysis cost = the one call (today's adds the body call's)
  const wantUsd = Math.round(LLM_USD.who * 1e5) / 1e5;
  const todayUsd = Math.round((LLM_USD.who + (bodyReqs(logA.llm).length && !bodiesFail ? LLM_USD.bodies : 0)) * 1e5) / 1e5;
  if (analyze) {
    const who = requestMatches(an, whoReqs(logB.llm)[0]);
    check(`${tag}: the "Who is who" step's request = the body sent (each file in its place as { type, file, bytes, mime }); its response = the answer`,
      who.ok && responseIs(an, JSON.stringify(llmAnswers.who), LLM_USD.who), who.why || an.outputs?.response);
    const scripts = ["whoMessage", "checkWho", "merge", "prompt", "settings"];
    check(`${tag}: the scripts ran and kept their outputs (${scripts.join(" · ")})`,
      scripts.every((k) => step(k).status === "done" && isObj(step(k).outputs)) && Array.isArray(step("whoMessage").outputs.parts) && isObj(step("checkWho").outputs.analysis) &&
      typeof step("prompt").outputs.promptWire === "string" && isObj(step("settings").outputs.settings) && step("merge").outputs.analysisUsd === wantUsd &&
      !step("bodies") && !step("bodyMessage"),
      scripts.map((k) => [k, step(k).status, Object.keys(step(k).outputs ?? {})]));
  } else {
    check(`${tag}: the analysis off — its calls and their scripts skipped; merge, prompt, settings ran`,
      ["whoMessage", "analysis", "checkWho"].every((k) => step(k).status === "skipped") && ["merge", "prompt", "settings"].every((k) => step(k).status === "done"),
      ["whoMessage", "analysis", "checkWho", "merge"].map((k) => [k, step(k).status]));
  }
  // the settle: the provider's "done" on both rows → the mirror, the poster, the terminal write (and the hook)
  const outA = await settleDone(seedA.db, rowA.id, `${OUT}video.mp4`);
  const outB = graphPart<Any>(`V ${tag} · settle`, seedB.db, { log: false });
  check(`${tag}: both settle completed`, outA === "completed" && outB === "completed", { outA, outB });
  const fa = gens(seedA.db)[0];
  const fb = gens(seedB.db)[0];
  // ── the ROW (what the product reads) ──
  check(`${tag}: ROW character_id = today's (Subject 1); params.characterIds = today's`,
    fb.character_id === PEOPLE[0].id && fa.character_id === fb.character_id && same(fa.params.characterIds ?? null, fb.params.characterIds ?? null),
    { a: [fa.character_id, fa.params.characterIds], b: [fb.character_id, fb.params.characterIds] });
  check(`${tag}: ROW the prompt that shipped — params.run.inputs.prompt and run.sent.prompt = today's submit's`,
    fb.params.run?.inputs?.prompt === shipped && fb.params.run?.sent?.prompt === shipped, { got: String(fb.params.run?.inputs?.prompt).slice(0, 120) });
  check(`${tag}: ROW image_urls after the settle — one mirror each, the same bytes, the poster beside each`,
    fa.image_urls?.length === 1 && fb.image_urls?.length === 1 && mirrorSha(fa.image_urls[0]) !== null && mirrorSha(fa.image_urls[0]) === mirrorSha(fb.image_urls[0]) &&
    hasPoster(fa.image_urls[0]) && hasPoster(fb.image_urls[0]), { a: fa.image_urls, b: fb.image_urls });
  check(`${tag}: ROW params.atlasUsd = today's; the analysis's cost = the one call's (today's ${analyze ? todayUsd : 0}); the row's spend = today's less the body call`,
    r6(fa.params.atlasUsd) === r6(fb.params.atlasUsd) && r6(fa.params.analysisUsd ?? 0) === r6(analyze ? todayUsd : 0) && r6(fb.params.analysisUsd ?? 0) === r6(analyze ? wantUsd : 0) &&
    r6(spendOf(fa)) === r6(spendOf(fb) + (analyze ? todayUsd - wantUsd : 0)),
    { a: [fa.params.atlasUsd, fa.params.analysisUsd], b: [fb.params.atlasUsd, fb.params.analysisUsd] });
  check(`${tag}: ROW params.workflow (the step's stamp) + via on the raw row; via alone on today's`,
    isObj(fb.params.workflow) && fb.params.workflow.key === "video" && fb.params.workflow.runId === b.runId && same(fb.params.via, VIA) &&
    !("workflow" in fa.params) && same(fa.params.via, VIA));
  // ── the run ──
  const r = run();
  const result = r.outputs?.analysis as Any;
  // V1: the merge's { model, usd (the one call), analysis = today's, sizes (the inputs'), standardLines [], checks = today's
  // without the body-size problems (no call was asked for sizes) }
  const wantAnalysis = !analyze ? { model: null, usd: 0, analysis: null, sizes: figure ?? "picture only", standardLines: [], checks: [] } : {
    model: analysisA.model, usd: wantUsd, analysis: analysisA.analysis, sizes: figure ?? "picture only", standardLines: [],
    checks: (analysisA.checks as string[]).filter((x) => !/^Gemini (sized|gave no body sizes)/.test(x)),
  };
  check(`${tag}: the run is done; its outputs = the video (the mirror), the prompt that composed, the merge's analysis (today's analysis, the input sizes)`,
    r.status === "done" && r.outputs?.video === fb.image_urls[0] && r.outputs?.prompt === step("prompt").outputs?.prompt &&
    same(result ?? null, wantAnalysis) && step("video").status === "done" && step("video").outputs?.video === fb.image_urls[0],
    { status: r.status, error: r.error, got: result, want: wantAnalysis });
  check(`${tag}: the analysis ${analyze ? "ran — the call's cost only in its outputs.usd (usdOnRow), on the row as analysisUsd" : "was skipped — no analysisUsd on the row"}`,
    analyze ? an.status === "done" && an.usd === 0 && an.outputs?.usd === LLM_USD.who &&
      result?.usd === wantUsd && step("merge").outputs?.analysisUsd === wantUsd && fb.params.analysisUsd === wantUsd
      : an.status === "skipped" && !("analysisUsd" in fb.params),
    { status: an.status, usd: an.usd, out: an.outputs?.usd, wantUsd, row: fb.params.analysisUsd });
  check(`${tag}: cost.paidUsd = the row's spend (atlasUsd + analysisUsd); cost.llmUsd 0 — the analysis counted once`,
    r.cost.paidUsd === r6(spendOf(fb)) && r.cost.llmUsd === 0 && r6(spendOf(fb)) === r6((fb.params.atlasUsd as number) + (analyze ? wantUsd : 0)), { cost: r.cost, spend: spendOf(fb) });
}

for (const c of CASES) {
  await videoCase(c, true);
  await videoCase(c, false);
}
// a hand-edited prompt ships whatever the people count (startWanJob's rule, 2026-09-26) — two people, no analysis
await videoCase(CASES.find((c) => c.name.startsWith("04"))!, false, "@Image1 is the woman, @Image4 is the man; they swap into @Video1 as they are.");
// a body-size call that fails today = picture only raw: the same prompt (no size words), the rest of the analysis as today
await videoCase(CASES.find((c) => c.name.startsWith("02"))!, true, undefined, true);
// EX2 (2026-10-25): her extras ride as the first props — 07-props with its first reference her extra (the analysis on: the
// "Who is who" request, the uploads, the generateVideo body and the golden prompt byte for byte) and with both (off)
await videoCase(CASES.find((c) => c.name.startsWith("07"))!, true, undefined, false, 1);
await videoCase(CASES.find((c) => c.name.startsWith("07"))!, false, undefined, false, 2);
check("the Video template is the raw one, ONE Gemini call: measure → character → script → llm → script × 4 → model (version 5 — EX2: the who step's extrasAsProps)",
  same(BUILTINS.video.steps.map((s) => s.kind), ["measure", "character", "script", "llm", "script", "script", "script", "script", "model"]) &&
  BUILTINS.video.version === 5 && BUILTINS.video.steps[1].with.extrasAsProps === true && videoRuns === 18);
{
  // the recipe pauses after "prompt" (the Studio's Prepare: stop_after), then a NEW task (a continue, a crash and a wake)
  // runs it from the top: every finished step answers from its row — the LLM is not asked again — and the rest runs
  const c = CASES[0];
  const answers = analysisAnswers(c);
  llmAnswers = { who: answers.who, bodies: answers.bodies };
  resetLog();
  const seed = seedVideo(c);
  const values = { ...seed.values, analyze: true, sizes: "picture only", fitLine: false, clingyFabric: false, skinLine: false, handsLine: false };
  const id = idOf("7ec17e00", 900);
  const run0 = await makeBuiltinRun(seed.db, BUILTINS.video, "builtin:video", values, id);
  const row = runOf(seed.db, run0.id);
  row.stop_after = "prompt";
  const settledIds = new Set<string>();
  const deps = (taskId: string) => ({
    admin: admin(seed.db), taskId, wait: async () => undefined,
    poll: async () => {
      for (const g of gens(seed.db).filter((x) => x.status === "processing" && !settledIds.has(x.id))) {
        settledIds.add(g.id);
        await settleDone(seed.db, g.id, `${OUT}video.mp4`);
      }
    },
  });
  const first = await runRecipe(RECIPES.video, id, deps("task-a"));
  const paused = runOf(seed.db, id);
  const llmAfterFirst = log.llm.length;
  check("RECIPE stop_after \"prompt\": paused after the prompt, nothing sent to the video model, in the graph runner's words",
    first === "paused" && paused.status === "paused" && paused.error === 'Paused after "prompt" — continue_run starts the rest.' &&
    stepOf(seed.db, id, "prompt").status === "done" && stepOf(seed.db, id, "video").status === "pending" && log.submits.length === 0 && llmAfterFirst === 1,
    { first, status: paused.status, error: paused.error });
  // continue_run: stop_after cleared, the run live again — a NEW task takes it over (claimRun: the newest task owns it)
  paused.stop_after = null;
  paused.status = "running";
  const second = await runRecipe(RECIPES.video, id, deps("task-b"));
  check("RECIPE the new task owns the run and finishes it", second === "done" && runOf(seed.db, id).params.workerTask === "task-b", second);
  const done = runOf(seed.db, id);
  check("RECIPE continued from the top by a new task: the finished steps answered from their rows (one LLM call in all, each script once), the video sent once and settled, the run done",
    done.status === "done" && log.llm.length === 1 && log.submits.length === 1 &&
    ["measure", "who", "whoMessage", "analysis", "checkWho", "merge", "settings", "prompt", "video"].every((k) => stepOf(seed.db, id, k).status === "done" && stepOf(seed.db, id, k).attempt === 1),
    { status: done.status, llm: log.llm.length, submits: log.submits.length });
}
// RL1 (2026-11-30): the reel recipe runs its own outline (src/lib/reels/workflow.ts), not a built-in — reels:golden checks it;
// CSW1 (2026-12-01): Character swap likewise (src/lib/characterSwap/definition.ts) — character-swap:golden checks it;
// CSW4 (2026-12-01): Character swap · video likewise (src/lib/characterSwap/videoDefinition.ts) — character-swap-video:golden
// 12-02: the Cut-out tool's SAM 3 likewise (src/lib/studio/samCutout.ts) — character-swap-video:golden checks it
check("every built-in recipe runs its built-in's outline (slug + version); a new run of builtin:<slug> takes it (each item's in a batch) — not a saved copy, not another version; an unsaved one-step definition takes `one`",
  Object.values(RECIPES).filter((r) => r.slug !== "one" && r.slug !== "reel" && r.slug !== "character-swap" && r.slug !== "character-swap-video" && r.slug !== "sam-cutout").length === Object.keys(BUILTINS).length &&
  Object.entries(BUILTINS).every(([k, d]) => RECIPES[k]?.outline.slug === d.slug && RECIPES[k].outline.version === d.version &&
    recipeForNewRun({ id: null, slug: `builtin:${d.slug}`, version: d.version }) === RECIPES[k]) &&
  recipeForNewRun({ id: idOf("99999999", 1), slug: "video", version: BUILTINS.video.version }) === null &&
  recipeForNewRun({ id: null, slug: "builtin:video", version: BUILTINS.video.version + 1 }) === null &&
  recipeForNewRun({ id: null, slug: "builtin:one", version: 0 }) === null &&
  recipeForNewRun({ id: null, slug: null, version: 1, definition: { name: "x", version: 1, inputs: [], steps: [{ key: "run", kind: "model", with: {} }], outputs: [] } as Any }) === RECIPES.one &&
  recipeForNewRun({ id: null, slug: null, version: 1, definition: { name: "x", version: 1, inputs: [], steps: [{ key: "a", kind: "model", with: {} }], outputs: [] } as Any }) === null,
  Object.keys(BUILTINS));

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// I. Image — swap-golden's a / b, the one-click path: character → llm{swap.prompt} → gpu{qwen21-bfs}
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section = "I";
storageAt(S);
const CHAR_Q = idOf("55555555", 1);
const [Q_FACE, Q_BODY, Q_EXPR, OUTFIT_Q] = [idOf("a2a2a2a2", 1), idOf("a2a2a2a2", 2), idOf("a2a2a2a2", 3), idOf("b3b3b3b3", 1)];
/** swap-golden's pictures, moved from its test bench into the user's own folders (the llm node — the prompt writer's
 *  recipe — reads only the user's own files; today's writer reads any file on our storage): [the fixture's path, ours] */
const TB = "test-bench/qwen21-lut/inputs/";
const MOVED: Record<"canvas" | "head" | "body" | "expressions" | "clothing", [string, string]> = {
  canvas: [TB + "paris-scorts-vlada-812064-2.webp", `uploads/${UID}/paris-scorts-vlada-812064-2.webp`],
  head: [TB + "ChatGPT%20Image%2023.%20sep.%202026%2C%2017_58_31%201-Photoroom%201.png", `characters/${UID}/${CHAR_Q}/refs/head.png`],
  body: [TB + "Frame%2045%20%281%29.png", `characters/${UID}/${CHAR_Q}/refs/body.png`],
  expressions: [TB + "ChatGPT%20Image%2028.%20sep.%202026%2C%2021_59_14.png", `characters/${UID}/${CHAR_Q}/refs/expressions.png`],
  clothing: [TB + "_%20%2890%29.jpeg", `wardrobe/${UID}/outfits/clothing.jpeg`],
};
files.set(MOVED.canvas[1], { bytes: await sharp({ create: { width: 900, height: 1200, channels: 3, background: { r: 200, g: 120, b: 90 } } }).webp().toBuffer(), type: "image/webp" });
files.set(MOVED.head[1], { bytes: await png(210, 180, 160), type: "image/png" });
files.set(MOVED.body[1], { bytes: await png(200, 150, 140, 48, 96), type: "image/png" });
files.set(MOVED.expressions[1], { bytes: await png(220, 200, 190, 96, 64), type: "image/png" });
files.set(MOVED.clothing[1], { bytes: await jpg(30, 30, 160), type: "image/jpeg" });
/** a swap-golden graph with its pictures moved (the URLs only — every other byte as the fixture has it) */
const movedGraph = (file: string): Obj => {
  let text = readFileSync(join(FIX, "swap", file), "utf8");
  for (const [from, to] of Object.values(MOVED)) text = text.split(`${S}/${from}`).join(`${S}/${to}`);
  return JSON.parse(text) as Obj;
};
const GOLDEN_PROMPT = readFileSync(join(FIX, "swap-prompt", "final_prompt_to_qwen.txt"), "utf8").trimEnd();
const FIX_A = movedGraph("a.workflow.json");
const FIX_B = movedGraph("b.workflow.json");
check("the swap-golden graphs, their pictures moved: every picture URL now one of the user's (nothing else changed)",
  Object.values(MOVED).every(([from, to]) => !JSON.stringify(FIX_A).includes(from) && (to.includes("clothing") || JSON.stringify(FIX_A).includes(to))) &&
  JSON.stringify(FIX_B).includes(MOVED.clothing[1]));
const GRAPH = JSON.parse(readFileSync(join(FIX, "swap-prompt", "graph_api.json"), "utf8")) as Record<string, { inputs: Obj }>;
const GOLDEN_TASK = String(GRAPH["609"].inputs.prompt);
const { pyStrip, readTemplate } = await import("@/lib/swapPrompt");
const { BFS_FULLBODY_TEMPLATE } = await import("@/lib/swap/bfsFullbodyTemplate");
const GOLDEN_GEMINI = pyStrip(readFileSync(join(FIX, "swap-prompt", "gemini_output.txt"), "utf8"));
/** what the writer answered in the golden run: the template's opening is ours, the model continues it */
const CONTINUATION = GOLDEN_GEMINI.slice(readTemplate(BFS_FULLBODY_TEMPLATE).prefix.length + 1);
const seedImage = () => {
  const db = freshDb();
  db.tables.characters.push(characterRow(CHAR_Q, "Vlada", "woman"));
  db.tables.character_assets.push(assetRow(Q_FACE, CHAR_Q, "face", own(MOVED.head[1])), assetRow(Q_BODY, CHAR_Q, "body", own(MOVED.body[1])), assetRow(Q_EXPR, CHAR_Q, "expressions", own(MOVED.expressions[1])));
  db.tables.wardrobe_items.push(wardrobeRow(OUTFIT_Q, "outfit", own(MOVED.clothing[1])));
  return db;
};
/** a row as the product reads it: every column, the ids and timestamps normalised, params.workflow dropped */
const finalRow = (p: PathRecord, row: Row) => sortKeys(norm(row, p.ids));
const imageCases: { name: string; fix: Obj; bar: Obj; values: Obj }[] = [
  { name: "a (the prompt path, 80 steps)", fix: FIX_A, bar: { prompt: GOLDEN_PROMPT, seed: 23, batch: 1, steps: 80 }, values: { prompt: GOLDEN_PROMPT, seed: 23, batch: 1, steps: 80 } },
  { name: "b (40 steps + the clothing)", fix: FIX_B, bar: { prompt: GOLDEN_PROMPT, seed: 23, batch: 1, steps: 40, outfitId: OUTFIT_Q }, values: { prompt: GOLDEN_PROMPT, seed: 23, batch: 1, steps: 40, outfitId: OUTFIT_Q } },
  { name: "one-click (the notes → the writer → the golden prompt)", fix: FIX_A, bar: { task: GOLDEN_TASK, seed: 23, batch: 1, steps: 80 }, values: { task: GOLDEN_TASK, seed: 23, batch: 1, steps: 80 } },
];
for (const c of imageCases) {
  llmAnswers = { text: `\n ${CONTINUATION} \n` };
  // (a) the Image bar: POST /api/swap's body through the route's mapping (src/app/api/swap/route.ts), + the via stamp
  resetLog();
  const dbA = seedImage();
  const body: Obj = { id: randomUUID(), characterId: CHAR_Q, canvasUrl: own(MOVED.canvas[1]), ...c.bar };
  const a = await startSwapJob(admin(dbA), UID, {
    id: body.id as string,
    characterId: body.characterId as string,
    canvasUrl: body.canvasUrl as string,
    ...(body.prompt !== undefined ? { prompt: body.prompt as string } : {}),
    ...(body.task !== undefined ? { task: body.task as string } : {}),
    seed: body.seed as number,
    batch: body.batch as number,
    steps: body.steps as number,
    lutStrength: undefined,
    outfitId: typeof body.outfitId === "string" ? body.outfitId : null,
    deadlineMs: 285_000,
    extraParams: { via: VIA },
  });
  const logA = log;
  // (b) the raw template
  resetLog();
  const dbB = seedImage();
  const imageRunId = idOf("7ec17e01", imageCases.indexOf(c) + 1);
  const b = graphPart<Any>(`I ${c.name}`, dbB, { log: true });
  const logB = log;
  const pa: PathRecord = { db: dbA, log: logA, ids: idsOf(dbA) };
  const pb: PathRecord = { db: dbB, log: logB, ids: idsOf(dbB) };
  const st = (k: string) => stepOf(dbB, b.runId, k);
  check(`${c.name}: both start; the raw run's gpu step linked to its row (a swap row, as the bar's)`,
    a.ok && st("swap").status === "running" && st("swap").generation_id === gens(dbB)[0]?.id && gens(dbB)[0]?.mode === "swap" && gens(dbB).length === 1,
    { a, swap: st("swap"), write: st("write"), error: runOf(dbB, b.runId).error });
  // ── the WIRE ──
  const runA = logA.runpod.map((x) => normText(x, pa.ids));
  const runB = logB.runpod.map((x) => normText(x, pb.ids));
  check(`${c.name}: WIRE RunPod's /run body = today's, byte for byte (the row's id normalised — it names the folder and the webhook)`,
    runA.length === 1 && same(runA, runB), { a: runA.map((x) => x.slice(0, 300)), b: runB.map((x) => x.slice(0, 300)) });
  const wfA = JSON.parse(logA.runpod[0] ?? "null")?.input?.workflow;
  const wfB = JSON.parse(logB.runpod[0] ?? "null")?.input?.workflow;
  check(`${c.name}: WIRE the graph = swap-golden's fixture (its pictures moved) on both paths — deep, key order included`, same(wfA, c.fix) && same(wfB, c.fix));
  check(`${c.name}: WIRE nothing sent to the video provider`, logA.submits.length + logB.submits.length + logA.uploads.length + logB.uploads.length === 0);
  if (c.values.task) {
    check(`${c.name}: WIRE the writer's request = today's, byte for byte; the prompt written = final_prompt_to_qwen.txt`,
      logA.llm.length === 1 && same(logA.llm, logB.llm) && gens(dbB)[0].prompt === GOLDEN_PROMPT && gens(dbA)[0].prompt === GOLDEN_PROMPT, { a: logA.llm.length, b: logB.llm.length });
    check(`${c.name}: the writer step: its cost only in outputs.usd (usdOnRow) — on the row as promptMeta.usd (the "Final prompt" script's promptMeta = startSwapJob's)`,
      st("write").status === "done" && st("write").usd === 0 && st("write").outputs?.usd === LLM_USD.text && gens(dbB)[0].params.promptMeta?.usd === LLM_USD.text &&
      deq(gens(dbB)[0].params.promptMeta, gens(dbA)[0].params.promptMeta) && same(st("final").outputs?.promptMeta, gens(dbB)[0].params.promptMeta), { write: st("write").outputs?.usd, meta: gens(dbB)[0].params.promptMeta });
    const wq = requestMatches(st("write"), logB.llm[0]);
    check(`${c.name}: the "Write the prompt" step's request = the body sent (the system text, each picture after its <imageN> tag as { type, file, bytes, mime }, the notes); its response = the answer`,
      wq.ok && responseIs(st("write"), CONTINUATION, LLM_USD.text), wq.why || st("write").outputs?.response);
    check(`${c.name}: the scripts kept their outputs — the message (its parts, needWriter, the trigger), the final prompt`,
      st("message").status === "done" && st("message").outputs?.needWriter === true && Array.isArray(st("message").outputs?.parts) &&
      st("final").status === "done" && st("final").outputs?.prompt === GOLDEN_PROMPT);
  } else {
    check(`${c.name}: WIRE no writer call on the prompt path — the writer step skipped (the message says needWriter false), the hand-written prompt the final one ($0, no promptMeta)`,
      logA.llm.length === 0 && logB.llm.length === 0 && st("message").outputs?.needWriter === false && st("write").status === "skipped" &&
      st("final").outputs?.prompt === GOLDEN_PROMPT && st("final").outputs?.promptMeta === null && !("promptMeta" in gens(dbB)[0].params), { write: st("write").status, final: st("final").outputs });
  }
  check(`${c.name}: WIRE the stamp — RunPod's job, processing`, gens(dbA)[0].provider_job_id === gens(dbB)[0].provider_job_id && !!gens(dbB)[0].provider_job_id &&
    gens(dbA)[0].status === "processing" && gens(dbB)[0].status === "processing", [gens(dbA)[0].provider_job_id, gens(dbB)[0].provider_job_id]);
  // the settle: RunPod's COMPLETED on both rows
  const settle = async (db: FakeDb) => {
    const row = gens(db)[0];
    const pre = `${row.r2_prefix}`;
    const g0 = own(`${pre}/output_0.png`);
    const r0 = own(`${pre}/raw_0.png`);
    return settleSwapGeneration(admin(db), clone(row) as Any, {
      id: "job-1", status: "COMPLETED",
      output: { images: [g0, r0], outputs: [{ node: "683", prefix: "output", url: g0 }, { node: "461", prefix: "raw", url: r0 }], seconds: 41.5 },
    }, { source: "webhook" });
  };
  const outA = await settle(dbA);
  const outB = graphPart<Any>(`I ${c.name} · settle`, dbB, { log: false });
  check(`${c.name}: both settle completed`, outA === "completed" && outB === "completed", { outA, outB });
  // ── the ROW: the gpu step's row IS a swap row (params.swap, as the bar's): compared whole ──
  const ra = finalRow(pa, gens(dbA)[0]);
  const rb = finalRow(pb, gens(dbB)[0]);
  check(`${c.name}: ROW the settled row = today's — every column, params.swap (its refAssets: the three pictures used), promptMeta, the settle's stamps (ids / timestamps normalised, params.workflow + params.references aside, key order aside)`,
    same(ra, rb), { a: ra, b: rb });
  check(`${c.name}: ROW params.workflow (the stamp) + via on the raw row; via alone on today's`,
    isObj(gens(dbB)[0].params.workflow) && gens(dbB)[0].params.workflow.key === "swap" && same(gens(dbB)[0].params.via, VIA) && !("workflow" in gens(dbA)[0].params));
  const run = runOf(dbB, b.runId);
  const rowB = gens(dbB)[0];
  check(`${c.name}: the run is done — graded, raw, the prompt Qwen read`,
    run.status === "done" && same(run.outputs?.graded, [rowB.image_urls[0]]) && same(run.outputs?.raw, [rowB.image_urls[1]]) && String(run.outputs?.prompt).trim() === rowB.prompt,
    { status: run.status, error: run.error, outputs: run.outputs });
  check(`${c.name}: cost.paidUsd = the row's spend (GPU seconds + the writer's promptMeta.usd); llmUsd 0 — the writer counted once`,
    run.cost.paidUsd === r6(spendOf(rowB)) && run.cost.llmUsd === 0 && r6(spendOf(rowB)) === r6(spendOf(gens(dbA)[0])), { cost: run.cost, spend: spendOf(rowB) });
  // (c) the recipe, on the same inputs and run id, to the end
  resetLog();
  const dbC = seedImage();
  const cRun = await runRecipePath(dbC, "image", BUILTINS.image, { photo: own(MOVED.canvas[1]), characterId: CHAR_Q, ...c.values }, imageRunId, (db) => settle(db));
  recipeVsGraph(c.name, dbB, logB, dbC, log, imageRunId, cRun, "image");
}
{
  // AR1 (2026-10-24 — the references are a choice; Qwen 2.1 needs the face only): a character without a body picture
  // RUNS on both paths without one — the same pictures in the same order (canvas, head, expressions — numbered 1..3, no
  // gap), the same writer request (the sheet for these pictures: the no-body line, the body rules on <image4> — a picture
  // that does not exist, the template's own "no body swap" path), the same graph (601 + 621 gone, images.image_3 = the
  // expressions' 622). Before AR1 both refused ("… swap needs …" / "… this needs …").
  llmAnswers = { text: `\n ${CONTINUATION} \n` };
  const noBody = () => {
    const db = seedImage();
    db.tables.character_assets = db.tables.character_assets.filter((a) => a.id !== Q_BODY);
    return db;
  };
  resetLog();
  const dbA = noBody();
  const a = await startSwapJob(admin(dbA), UID, { characterId: CHAR_Q, canvasUrl: own(MOVED.canvas[1]), task: GOLDEN_TASK, seed: 23, deadlineMs: 285_000, extraParams: { via: VIA } });
  const logA = log;
  resetLog();
  const dbB = noBody();
  const b = graphPart<Any>("I AR1 no body picture", dbB, { log: true });
  const logB = log;
  const run = runOf(dbB, b.runId);
  const idsA = idsOf(dbA);
  const idsB = idsOf(dbB);
  const { sheetFor } = await import("@/lib/swap/sheet");
  const { composeSystem: cs } = await import("@/lib/swapPrompt");
  const { BFS_FULLBODY_TEMPLATE: TPL } = await import("@/lib/swap/bfsFullbodyTemplate");
  const wantSystem = cs(sheetFor(TPL, ["canvas", "head", "expressions"])).system;
  const sysOf = (body: Any) => (Array.isArray(body?.messages) ? body.messages.find((m: Any) => m.role === "system")?.content : undefined);
  const lastText = (body: Any) => {
    const user = (body?.messages ?? []).find((m: Any) => m.role === "user");
    const parts = Array.isArray(user?.content) ? user.content : [];
    return parts.filter((p: Any) => p.type === "text").map((p: Any) => p.text).pop();
  };
  check("AR1 no body picture: BOTH run without it (no refusal) — one writer call and one job each; the run's swap step linked to its row",
    a.ok && stepOf(dbB, b.runId, "swap").status === "running" && logA.llm.length === 1 && logB.llm.length === 1 && logA.runpod.length === 1 && logB.runpod.length === 1,
    { a, run: run.error, swap: stepOf(dbB, b.runId, "swap").status });
  check("AR1 no body picture: WIRE the writer's request = today's, byte for byte; its system = the sheet for (canvas, head, expressions) — \"There is no BODY reference.\", the body rules on <image4>; \"Images, in order: <image1>, <image2>, <image3>.\"",
    same(logA.llm, logB.llm) && sysOf(logA.llm[0]) === wantSystem && /There is no BODY reference\./.test(wantSystem) && /When there is no <image4>, or it is not a person/.test(wantSystem)
      && String(lastText(logA.llm[0])).startsWith("Images, in order: <image1>, <image2>, <image3>.\n\n"),
    { sys: sysOf(logA.llm[0]) === wantSystem, last: String(lastText(logA.llm[0])).slice(0, 60) });
  const wfA = JSON.parse(logA.runpod[0] ?? "null")?.input?.workflow;
  check("AR1 no body picture: WIRE RunPod's /run body = today's, byte for byte (ids normalised); the graph without 601 / 621, 496's images.image_1…3 = 619 · 620 · 622",
    same(logA.runpod.map((x) => normText(x, idsA)), logB.runpod.map((x) => normText(x, idsB))) && wfA && !("601" in wfA) && !("621" in wfA)
      && same(Object.entries(wfA["496"].inputs).filter(([k]) => k.startsWith("images.")), [["images.image_1", ["619", 0]], ["images.image_2", ["620", 0]], ["images.image_3", ["622", 0]]]),
    { keys: wfA ? Object.keys(wfA["496"].inputs) : null });
  check("AR1 no body picture: the rows keep what went — params.swap.refs { head, expressions } (no body), refAssets without a body, on both",
    !("body" in gens(dbA)[0].params.swap.refs) && !("body" in gens(dbB)[0].params.swap.refs) && same(Object.keys(gens(dbA)[0].params.swap.refs), Object.keys(gens(dbB)[0].params.swap.refs))
      && !("body" in (gens(dbA)[0].params.swap.refAssets ?? {})) && !("body" in (gens(dbB)[0].params.swap.refAssets ?? {})),
    { a: gens(dbA)[0]?.params.swap.refs, b: gens(dbB)[0]?.params.swap.refs });
}
{
  // EX1 (2026-10-25 — the slots are POSITIONS; her extras): her "Full sheet" extra in the Face slot + her "Tattoo" extra
  // toggled on — BOTH paths (the MCP's startSwapJob with refAssets.face = the extra + extraAssets, the Image built-in with
  // the same refAssets + extraAssets) send the same pictures in the same order (canvas, the full sheet as <image2>, body,
  // expressions, the tattoo <image5>), the same writer request (the sheet's "kind ≠ slot" line under Daniel's person line,
  // the tattoo's EXTRA line) and the same RunPod body; the rows keep her extras' ids (refAssets.extras).
  llmAnswers = { text: `\n ${CONTINUATION} \n` };
  const [X_FULL, X_TAT] = [idOf("a2a2a2a2", 7), idOf("a2a2a2a2", 8)];
  const fullUrl = `characters/${UID}/${CHAR_Q}/refs/full-sheet.png`;
  const tatUrl = `characters/${UID}/${CHAR_Q}/refs/tattoo.png`;
  files.set(fullUrl, { bytes: await png(190, 170, 150, 128, 96), type: "image/png" });
  files.set(tatUrl, { bytes: await png(60, 60, 60, 64, 64), type: "image/png" });
  const withExtras = () => {
    const db = seedImage();
    db.tables.character_assets.push(
      { ...assetRow(X_FULL, CHAR_Q, "extra", own(fullUrl)), is_default: false, sort: 0, label: "Full sheet" },
      { ...assetRow(X_TAT, CHAR_Q, "extra", own(tatUrl)), is_default: false, sort: 1, label: "Tattoo" },
    );
    return db;
  };
  resetLog();
  const dbA = withExtras();
  const a = await startSwapJob(admin(dbA), UID, { characterId: CHAR_Q, canvasUrl: own(MOVED.canvas[1]), task: GOLDEN_TASK, seed: 23, deadlineMs: 285_000, extraParams: { via: VIA }, refAssets: { face: X_FULL }, extraAssets: [X_TAT] });
  const logA = log;
  resetLog();
  const dbB = withExtras();
  const b = graphPart<Any>("I EX1 her extras", dbB, { log: true });
  const logB = log;
  const idsA = idsOf(dbA);
  const idsB = idsOf(dbB);
  const { sheetFor } = await import("@/lib/swap/sheet");
  const { composeSystem: cs } = await import("@/lib/swapPrompt");
  const { BFS_FULLBODY_TEMPLATE: TPL } = await import("@/lib/swap/bfsFullbodyTemplate");
  const wantSystem = cs(sheetFor(TPL, ["canvas", { role: "head", kind: "extra", label: "Full sheet" }, "body", "expressions", { role: "extra", kind: "extra", label: "Tattoo" }])).system;
  const sysOf = (body: Any) => (Array.isArray(body?.messages) ? body.messages.find((m: Any) => m.role === "system")?.content : undefined);
  check("EX1 her full sheet in the Face slot + her Tattoo extra: BOTH run — one writer call and one job each",
    a.ok && stepOf(dbB, b.runId, "swap").status === "running" && logA.llm.length === 1 && logB.llm.length === 1 && logA.runpod.length === 1 && logB.runpod.length === 1,
    { a, run: runOf(dbB, b.runId).error, swap: stepOf(dbB, b.runId, "swap").status });
  check("EX1 WIRE the writer's request = the MCP path's, byte for byte; its system = the sheet with \"- <image2> — here her \"Full sheet\"; use the face on it.\" and \"- <image5>: an EXTRA reference, \"Tattoo\" …\"",
    same(logA.llm, logB.llm) && sysOf(logA.llm[0]) === wantSystem && wantSystem.includes('- <image2> — here her "Full sheet"; use the face on it.') && wantSystem.includes('- <image5>: an EXTRA reference, "Tattoo" — used for what it shows (the notes say what).'),
    { same: same(logA.llm, logB.llm), sys: sysOf(logA.llm[0]) === wantSystem });
  const wfA = JSON.parse(logA.runpod[0] ?? "null")?.input?.workflow;
  const loadsA = wfA ? Object.values(wfA as Record<string, Any>).filter((n: Any) => n.class_type === "LoadImage").map((n: Any) => String(n.inputs.image).split("/").pop()) : [];
  check("EX1 WIRE RunPod's /run body = the MCP path's, byte for byte (ids normalised); the full sheet in the head's LoadImage, the tattoo the 5th picture",
    same(logA.runpod.map((x) => normText(x, idsA)), logB.runpod.map((x) => normText(x, idsB))) && !!wfA && String(wfA["475"]?.inputs?.image ?? "").endsWith("full-sheet.png") && loadsA.includes("tattoo.png"),
    { loadsA, head: wfA?.["475"]?.inputs?.image });
  check("EX1 the rows keep her extras' ids (params.swap.refAssets.extras) and the full sheet as the face's id, on both",
    same(gens(dbA)[0]?.params.swap.refAssets?.extras, [X_TAT]) && same(gens(dbB)[0]?.params.swap.refAssets?.extras, [X_TAT]) && gens(dbA)[0]?.params.swap.refAssets?.face === X_FULL && gens(dbB)[0]?.params.swap.refAssets?.face === X_FULL,
    { a: gens(dbA)[0]?.params.swap.refAssets, b: gens(dbB)[0]?.params.swap.refAssets });
}
check("the Image template is the raw one: character → script → llm → script → gpu (version 5 — EX1)", same(BUILTINS.image.steps.map((s) => s.kind), ["character", "script", "llm", "script", "gpu"]) && BUILTINS.image.version === 5);

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// U. Upscale — upscale-golden's F: measure → model{byteplus/video/upscaler}; an uploaded clip at 720p, a finished video
//    at 1080p (today by its row id; the raw template by its file + its character — what Reuse / the Run sheet fill in)
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section = "U";
storageAt(LOCAL);
const SRC_ID = idOf("66666666", 1);
const CHAR_U = PEOPLE[0].id;
const SRC_FILE = `characters/${UID}/${CHAR_U}/videos/${SRC_ID}/output_0.mp4`;
const seedUpscale = () => {
  const db = freshDb();
  files.set(`uploads/${UID}/clip.mp4`, { bytes: CLIP, type: "video/mp4" });
  files.set(SRC_FILE, { bytes: CLIP, type: "video/mp4" });
  db.tables.characters.push(characterRow(CHAR_U, "Ana", "woman"));
  db.tables.generations.push({ id: SRC_ID, user_id: UID, status: "completed", mode: "video", image_urls: [own(SRC_FILE)],
    character_id: CHAR_U, archived_at: null, created_at: "2026-09-30T10:00:00Z", params: { wan: true }, provider_job_id: "atlas:old", r2_prefix: `characters/${UID}/${CHAR_U}/videos/${SRC_ID}` });
  return db;
};
check("the Upscale template is the raw one: measure → model{byteplus/video/upscaler} (no wrapper of a core; version 3)",
  same(BUILTINS.upscale.steps.map((s) => s.kind), ["measure", "model"]) && BUILTINS.upscale.version === 3 && BUILTINS.upscale.steps[1].with.model === "byteplus/video/upscaler");
const upscaleCases: { name: string; bar: Obj; values: Obj; character: string | null }[] = [
  { name: "an uploaded clip at 720p", bar: { url: own(`uploads/${UID}/clip.mp4`), resolution: "720p" }, values: { source: own(`uploads/${UID}/clip.mp4`), resolution: "720p" }, character: null },
  { name: "a finished video at 1080p (today: its row id · raw: its file + its character)", bar: { sourceId: SRC_ID, resolution: "1080p" },
    values: { source: own(SRC_FILE), characterId: CHAR_U, resolution: "1080p" }, character: CHAR_U },
];
for (const c of upscaleCases) {
  // (a) the Upscale bar: POST /api/upscale's body through readUpscaleBody (src/app/api/upscale/route.ts), + the via stamp
  resetLog();
  const dbA = seedUpscale();
  const read = readUpscaleBody({ id: randomUUID(), ...c.bar });
  if (!read.ok) throw new Error(read.error);
  const a = await startUpscaleJob(admin(dbA), UID, { body: read.body, deadlineMs: Date.now() + 280_000, extraParams: { via: VIA } });
  const logA = log;
  // (b) the raw template
  resetLog();
  const dbB = seedUpscale();
  const upscaleRunId = idOf("7ec17e02", upscaleCases.indexOf(c) + 1);
  const b = graphPart<Any>(`U ${c.name}`, dbB, { log: true });
  const logB = log;
  const rowA = gens(dbA).find((g) => g.mode === "upscale")!;
  const rowB = gens(dbB).find((g) => g.mode === "model")!;
  const step = stepOf(dbB, b.runId, "upscale");
  check(`${c.name}: both start; the clip measured first, the model step linked to its row (a model run of the upscaler)`,
    a.ok && !!rowB && stepOf(dbB, b.runId, "measure").status === "done" && step.status === "running" && step.generation_id === rowB.id &&
    rowB.model === "byteplus/video/upscaler", { a, step, error: runOf(dbB, b.runId).error });
  // ── the WIRE ──
  const A = JSON.parse(logA.submits[0]?.body ?? "{}") as Obj;
  const Bd = JSON.parse(logB.submits[0]?.body ?? "{}") as Obj;
  const { video_url: urlA, ...restA } = A;
  const { video_url: urlB, ...restB } = Bd;
  check(`${c.name}: WIRE one generateVideo each — the same keys and values (the recipe's fixed settings, the resolution, the webhook), video_url aside`,
    logA.submits.length === 1 && logB.submits.length === 1 && logB.submits[0].endpoint === "generateVideo" && Object.keys(A).length === 8 &&
    deq(restA, restB) && same(Object.keys(A).sort(), Object.keys(Bd).sort()), { a: restA, b: restB });
  check(`${c.name}: WIRE NOT reproduced — the key ORDER: today the recipe's (upscaleRequestBody), the run core the schema's (scene before resolution)`,
    same(Object.keys(A), Object.keys(upscaleRequestBody("x", "720p", "y"))) &&
    same(Object.keys(Bd), ["model", "video_url", "tool_version", "scene", "resolution", "bitrate_level", "fps", "webhook_url"]), { a: Object.keys(A), b: Object.keys(Bd) });
  check(`${c.name}: WIRE NOT reproduced — the video: today our own URL, no upload; the run core uploads the clip (input_0.mp4, the same bytes) and sends the provider's copy`,
    urlA === c.values.source && logA.uploads.length === 0 && logB.uploads.length === 1 && logB.uploads[0].name === "input_0.mp4" &&
    logB.uploads[0].sha === sha(CLIP) && urlB === logB.uploads[0].url, { urlA, urlB, uploads: logB.uploads });
  check(`${c.name}: WIRE the stamp — each row on its prediction ("atlas:" + its id), processing (another prediction: the bodies differ)`,
    String(rowA.provider_job_id).startsWith("atlas:pred-") && String(rowB.provider_job_id).startsWith("atlas:pred-") && rowA.status === "processing" && rowB.status === "processing");
  const outA = await settleDone(dbA, rowA.id, `${OUT}video.mp4`);
  const outB = graphPart<Any>(`U ${c.name} · settle`, dbB, { log: false });
  check(`${c.name}: both settle completed`, outA === "completed" && outB === "completed", { outA, outB });
  const fa = gens(dbA).find((g) => g.id === rowA.id)!;
  const fb = gens(dbB).find((g) => g.id === rowB.id)!;
  // ── the ROW (what the product reads; params.upscale is gone by design — History shows the run by its model name + kind) ──
  check(`${c.name}: ROW character_id = today's (${c.character ? "the video's character: today from the source row, raw from the input" : "none"})`,
    fa.character_id === c.character && fb.character_id === c.character, { a: fa.character_id, b: fb.character_id });
  check(`${c.name}: ROW image_urls after the settle — one mirror each, the same bytes, the poster beside each`,
    fa.image_urls?.length === 1 && fb.image_urls?.length === 1 && mirrorSha(fa.image_urls[0]) !== null && mirrorSha(fa.image_urls[0]) === mirrorSha(fb.image_urls[0]) &&
    hasPoster(fa.image_urls[0]) && hasPoster(fb.image_urls[0]), { a: fa.image_urls, b: fb.image_urls });
  const secs = fa.params.upscale.sourceSeconds as number;
  check(`${c.name}: ROW NOT reproduced — params.atlasUsd: today pricing.ts's $0.003/s, the run core the catalog's $0.00344333/s (the same measured seconds)`,
    fa.params.atlasUsd === estUpscaleUsd(secs, c.values.resolution as "720p") && fb.params.atlasUsd === r6(0.00344333 * secs) && fb.params.atlasUsd !== fa.params.atlasUsd,
    { a: fa.params.atlasUsd, b: fb.params.atlasUsd, secs });
  check(`${c.name}: ROW params.run (the upscaler, its inputs: our clip, the resolution) + params.workflow + via on the raw row; params.upscale on today's alone`,
    fb.params.run?.model === "byteplus/video/upscaler" && fb.params.run?.inputs?.video_url === c.values.source && fb.params.run?.inputs?.resolution === c.values.resolution &&
    isObj(fb.params.workflow) && same(fb.params.via, VIA) && !("upscale" in fb.params) && isObj(fa.params.upscale) && !("workflow" in fa.params));
  const run = runOf(dbB, b.runId);
  check(`${c.name}: the run is done — the upscaled video (its poster beside it)`, run.status === "done" && run.outputs?.video === fb.image_urls[0], { status: run.status, error: run.error, outputs: run.outputs });
  check(`${c.name}: cost.paidUsd = the row's spend (atlasUsd); llmUsd 0`, run.cost.paidUsd === r6(spendOf(fb)) && run.cost.paidUsd === fb.params.atlasUsd && run.cost.llmUsd === 0, run.cost);
  resetLog();
  const dbC = seedUpscale();
  const cRun = await runRecipePath(dbC, "upscale", BUILTINS.upscale, c.values, upscaleRunId, (db, g) => settleDone(db, g.id, `${OUT}video.mp4`));
  recipeVsGraph(c.name, dbB, logB, dbC, log, upscaleRunId, cRun, "upscale");
}
{
  // a clip over 60 s: refused by both before anything is written or sent — in their own words
  const tmp2 = mkdtempSync(join(tmpdir(), "workflows-parity-long-"));
  ff(["-f", "lavfi", "-i", "testsrc=size=32x32:rate=1", "-t", "61", "-c:v", "mpeg4", "-pix_fmt", "yuv420p", join(tmp2, "long.mp4")]);
  files.set(`uploads/${UID}/long.mp4`, { bytes: readFileSync(join(tmp2, "long.mp4")), type: "video/mp4" });
  rmSync(tmp2, { recursive: true, force: true });
  resetLog();
  const dbA = seedUpscale();
  const read = readUpscaleBody({ url: own(`uploads/${UID}/long.mp4`), resolution: "720p" });
  const a = read.ok ? await startUpscaleJob(admin(dbA), UID, { body: read.body, extraParams: { via: VIA } }) : null;
  resetLog();
  const dbB = seedUpscale();
  const longId = idOf("7ec17e02", 9);
  const b = graphPart<Any>("U a 61 s clip", dbB, { log: true });
  const logB = log;
  const run = runOf(dbB, b.runId);
  resetLog();
  const dbC = seedUpscale();
  const cRun = await runRecipePath(dbC, "upscale", BUILTINS.upscale, { source: own(`uploads/${UID}/long.mp4`), resolution: "720p" }, longId, async () => undefined);
  recipeVsGraph("a 61 s clip", dbB, logB, dbC, log, longId, cRun, "upscale");
  check("a 61 s clip: refused by both, nothing written, nothing sent (today: \"The video is 61.0 s. Upscale takes at most 60 s …\"; raw: the measure step's \"The clip is 61.0 s. This step takes at most 60 s …\")",
    !!a && !a.ok && /^The video is 61\.0 s\. Upscale takes at most 60 s/.test(a.error) && run.status === "failed" && stepOf(dbB, b.runId, "measure").status === "failed" &&
    /^The clip is 61\.0 s\. This step takes at most 60 s/.test(stepOf(dbB, b.runId, "measure").error) && stepOf(dbB, b.runId, "upscale").status === "cancelled" &&
    gens(dbA).filter((g) => g.id !== SRC_ID).length === 0 && gens(dbB).filter((g) => g.id !== SRC_ID).length === 0 && log.submits.length + log.uploads.length === 0,
    { a, run: run.error });
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// C. Carousel — carousel-golden's 026-1 reading, all four styles × 2: character → llm{carousel.read} →
//    template{carousel.slide_prompt, map} → model{google/nano-banana-2/edit-developer, map, 4 at a time, declined → once more}
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section = "C";
{
  // the 026-1 reading (a copy of design/loop/carousel/samples/final-8-slides-026-1/analysis.json — the doc's Full example)
  const sample = JSON.parse(readFileSync(join(FIX, "workflows", "parity", "carousel-026-1.reading.json"), "utf8")) as { analysis: Obj; poses: Obj };
  const photo = await jpg(200, 120, 90, 1200, 1600);
  const CHAR_C = PEOPLE[0].id;
  const FACE_C = idOf("a3a3a3a3", 1);
  const PLAN = { styles: ["now", "big", "moment", "pro"], perStyle: 2 };
  const PHOTO = `uploads/${UID}/photo-026.jpg`;
  const FACE = `characters/${UID}/${CHAR_C}/refs/face.png`;
  const DECLINED = "Content violates platform security policy and has been blocked";
  const seedCarousel = () => {
    const db = freshDb();
    files.set(PHOTO, { bytes: photo, type: "image/jpeg" });
    files.set(FACE, { bytes: PICS["0:face"], type: "image/png" });
    db.tables.characters.push(characterRow(CHAR_C, "Ana", "woman"));
    db.tables.character_assets.push(assetRow(FACE_C, CHAR_C, "face", own(FACE)));
    return db;
  };
  const slides = planSlides(PLAN as Any);
  const outFor = async (idx: number, attempt: number) => {
    const url = `${OUT}slide-${idx}-${attempt}.jpg`;
    if (!outputs.has(url)) outputs.set(url, { bytes: await jpg(10 + idx * 20, 200 - idx * 20, 90 + attempt, 96, 128), type: "image/jpeg" });
    return url;
  };
  /** the provider's answers per slide: `declines[idx]` filter refusals first, then done */
  type Scenario = { name: string; faceVisible: string; declines: Record<number, number> };

  let carouselRuns = 0;
  /** the provider's answer to a slide's row in the recipe path: as (b) answered — `declines[idx]` refusals first */
  const slideResponder = (runId: string, declines: Record<number, number>) => {
    const seen: Record<number, number> = {};
    return async (db: FakeDb, g: Any) => {
      const k = db.tables.workflow_steps.find((x) => x.run_id === runId && x.key === "edit" && (x.generation_id === g.id || (x.generation_ids ?? []).includes(g.id))) as Any;
      const idx = (k?.map_index as number) + 1;
      seen[idx] = (seen[idx] ?? 0) + 1;
      if (seen[idx] <= (declines[idx] ?? 0)) await settleFailed(db, g.id, DECLINED);
      else await settleDone(db, g.id, await outFor(idx, seen[idx]));
    };
  };
  async function carouselCase(sc: Scenario): Promise<void> {
    const tag = sc.name;
    llmAnswers = { reading: { ...sample.analysis, face_visible: sc.faceVisible, poses: sample.poses } };
    const useRef = sc.faceVisible === "full" || sc.faceVisible === "partial";
    // ── (a) the Carousel bar: POST /api/carousel's body (the slide ids, the photo, the character, the plan's fields), + via
    resetLog();
    const dbA = seedCarousel();
    const ids: string[] = slides.map(() => randomUUID());
    const a = await startCarousel(admin(dbA), UID, { body: { ids, photoUrl: own(PHOTO), characterId: CHAR_C, ...PLAN }, deadlineMs: Date.now() + 280_000, extraParams: { via: VIA } });
    const httpA = imageMaxInFlight;
    const inFlightA = gens(dbA).filter((g) => g.status === "processing").length; // before any settle
    const firstSubmitsA = log.submits.length;
    // today's settles, slide by slide (a declined slide: retry.ts sends the same row again; twice → the row fails)
    const seenA: Record<number, number> = {};
    for (const row0 of [...gens(dbA)].sort((x, y) => x.params.carousel.idx - y.params.carousel.idx)) {
      const idx = row0.params.carousel.idx as number;
      for (let k = 0; k < 4; k++) {
        const row = gens(dbA).find((g) => g.id === row0.id)!;
        if (row.status !== "processing") break;
        seenA[idx] = (seenA[idx] ?? 0) + 1;
        if (seenA[idx] <= (sc.declines[idx] ?? 0)) await settleFailed(dbA, row.id, DECLINED);
        else await settleDone(dbA, row.id, await outFor(idx, seenA[idx]));
      }
    }
    const logA = log;
    // ── (b) the raw template ──
    resetLog();
    const dbB = seedCarousel();
    const carouselRunId = idOf("7ec17e03", ++carouselRuns);
    const { b, first, editsAfterStart, httpB, maxRunning } = graphPart<Any>(`C ${tag}`, dbB, { log: true });
    const edits = () => kidsOf(dbB, b.runId, "edit");
    const logB = log;
    const run = runOf(dbB, b.runId);
    check(`${tag}: the raw run — the character, the reading's script, the reading, the plan (8 slides) and the first 4 edits in the first advance, then the rest`,
      first.started === 8 && first.planned === 8 && a.ok && editsAfterStart === 4, { first, editsAfterStart, a: a.ok ? "ok" : a, error: run.error });
    // ── the WIRE ──
    check(`${tag}: WIRE the reading — one call on each path, the same request byte for byte (the reading script's text + the photo at 1536 + its schema)`, logA.llm.length === 1 && logB.llm.length === 1 && same(logA.llm, logB.llm), { a: logA.llm.length, b: logB.llm.length });
    const rq = requestMatches(stepOf(dbB, b.runId, "read"), logB.llm[0]);
    check(`${tag}: the "Read the photo" step's request = the body sent (the photo as { type, file, bytes, mime }); its response = the answer; the scripts kept theirs`,
      rq.ok && responseIs(stepOf(dbB, b.runId, "read"), JSON.stringify(llmAnswers.reading), LLM_USD.reading) &&
      stepOf(dbB, b.runId, "reading").status === "done" && typeof stepOf(dbB, b.runId, "reading").outputs?.text === "string" &&
      stepOf(dbB, b.runId, "plan").status === "done" && stepOf(dbB, b.runId, "plan").outputs?.useRef === useRef, rq.why || stepOf(dbB, b.runId, "read").outputs?.response);
    const parse = (s: { body: string }) => JSON.parse(s.body) as Obj;
    const byPrompt = (l: Log) => {
      const m = new Map<string, Obj[]>();
      for (const s of l.submits.filter((x) => x.endpoint === "generateImage")) {
        const j = parse(s);
        m.set(String(j.prompt), [...(m.get(String(j.prompt)) ?? []), j]);
      }
      return m;
    };
    const A = sample.analysis as Any;
    const want = slides.map((s) => buildSlidePrompt({ ...A, face_visible: sc.faceVisible }, poseSentence({ ...A, face_visible: sc.faceVisible }, sample.poses as Any, s.style, s.n)!).prompt);
    const subsA = byPrompt(logA);
    const subsB = byPrompt(logB);
    check(`${tag}: WIRE the slide prompts = buildSlidePrompt(the reading, each slide's pose) — 8 distinct, every one sent on both paths`,
      new Set(want).size === 8 && want.every((p) => subsA.has(p) && subsB.has(p)), { a: [...subsA.keys()].map((p) => p.slice(0, 50)), b: [...subsB.keys()].map((p) => p.slice(0, 50)) });
    const shaOfUrl = (l: Log) => new Map(l.uploads.map((u) => [u.url, u.sha]));
    const imgShas = (l: Log, j: Obj) => (Array.isArray(j.images) ? (j.images as string[]).map((u) => shaOfUrl(l).get(u) ?? `?${u}`) : null);
    const wantImages = useRef ? [sha(photo), sha(PICS["0:face"])] : [sha(photo)];
    const bodyDiffs: string[] = [];
    for (const p of want) {
      const ja = subsA.get(p)?.[0];
      const jb = subsB.get(p)?.[0];
      if (!ja || !jb) continue;
      const { images: ia, ...ra } = ja;
      const { images: ib, ...rb } = jb;
      void ia;
      void ib;
      if (!deq(ra, rb)) bodyDiffs.push(`values: ${JSON.stringify(ra).slice(0, 120)} ≠ ${JSON.stringify(rb).slice(0, 120)}`);
      if (!same(imgShas(logA, ja), wantImages) || !same(imgShas(logB, jb), wantImages)) bodyDiffs.push(`images: ${JSON.stringify(imgShas(logA, ja))} / ${JSON.stringify(imgShas(logB, jb))}`);
    }
    check(`${tag}: WIRE each slide's body: today's keys and values — the model, the prompt, the fixed settings, the webhook — and its images the same bytes in the same order (${useRef ? "the photo, then the face: the face shows" : "the photo alone: the face is hidden"})`,
      bodyDiffs.length === 0, bodyDiffs);
    const keysA = Object.keys(parse(logA.submits.find((s) => s.endpoint === "generateImage")!));
    const keysB = Object.keys(parse(logB.submits.find((s) => s.endpoint === "generateImage")!));
    check(`${tag}: WIRE NOT reproduced — the key ORDER of a slide's body: today the carousel's own (nanoEditRequestBody), the run core the model's schema`,
      same(keysA, [...Object.keys(nanoEditRequestBody("p", ["i"])), "webhook_url"]) &&
      same(keysB, ["model", "images", "prompt", "aspect_ratio", "resolution", "thinking_level", "enable_web_search", "top_p", "temperature", "seed", "enable_sync_mode", "enable_base64_output", "webhook_url"]),
      { a: keysA, b: keysB });
    const perSlide = useRef ? 2 : 1;
    const editRows = gens(dbB);
    check(`${tag}: WIRE NOT reproduced — the uploads: today the photo${useRef ? " and the face" : ""} once per carousel (photo.jpg${useRef ? ", face.png" : ""}); the run core uploads them for every slide it sends (input_0 / input_1) — the same bytes`,
      same(logA.uploads.map((u) => u.name), useRef ? ["photo.jpg", "face.png"] : ["photo.jpg"]) && same(logA.uploads.map((u) => u.sha), wantImages) &&
      logB.uploads.length === perSlide * editRows.length &&
      logB.uploads.every((u, i) => u.name === `input_${i % perSlide}.${i % perSlide === 0 ? "jpg" : "png"}` && u.sha === wantImages[i % perSlide]),
      { a: logA.uploads.map((u) => u.name), b: logB.uploads.map((u) => u.name).slice(0, 6), rows: editRows.length });
    check(`${tag}: in flight — today 4 submits at a time (all 8 predictions out before any settles); the raw template ≤ 4 edit STEPS at a time (4 reached), one submit at a time, the next sent as one settles`,
      httpA === 4 && inFlightA === 8 && firstSubmitsA === 8 && maxRunning === 4 && httpB === 1, { httpA, inFlightA, maxRunning, httpB });
    // ── the ROWS (what the product reads) ──
    const doneA = [...gens(dbA)].sort((x, y) => x.params.carousel.idx - y.params.carousel.idx);
    const kids = edits();
    const rowOfKid = (k: Any) => gens(dbB).find((g) => g.id === k.generation_id);
    check(`${tag}: ROW the character on every row (character_id), the prompt that shipped (params.run.inputs.prompt), in slide order`,
      kids.length === 8 && kids.every((k, i) => rowOfKid(k)?.character_id === CHAR_C && rowOfKid(k)?.params.run?.inputs?.prompt === want[i]) &&
      doneA.every((r, i) => r.character_id === CHAR_C && r.prompt === want[i]));
    const declinedTwice = Object.entries(sc.declines).filter(([, n]) => n >= 2).map(([i]) => Number(i));
    const completedA = doneA.filter((r) => r.status === "completed");
    const completedKids = kids.filter((k) => k.status === "done");
    check(`${tag}: ROW image_urls after the settle — one mirror per slide, the same bytes as today's, slide by slide; ${declinedTwice.length ? `slide ${declinedTwice.join(", ")} declined twice: failed on both` : "every slide made"}`,
      completedA.length === 8 - declinedTwice.length && completedKids.length === 8 - declinedTwice.length &&
      doneA.every((r, i) => (r.status === "completed") === (kids[i].status === "done") && (r.status !== "completed" || (r.image_urls.length === 1 && rowOfKid(kids[i])?.image_urls?.length === 1 &&
        mirrorSha(r.image_urls[0]) !== null && mirrorSha(r.image_urls[0]) === mirrorSha(rowOfKid(kids[i])?.image_urls[0])))),
      { a: doneA.map((r) => r.status), b: kids.map((k) => k.status) });
    const firstB = gens(dbB).find((g) => g.params.workflow?.stepId === kids[0].id && g.params.workflow?.attempt === 1);
    check(`${tag}: ROW params.atlasUsd = today's per slide ($0.028); the reading's cost on slide 1's first row ONLY (today: slide 1's analysisUsd; raw: the read step's usdOnRow usd → slide 1's edit) — the read step itself 0`,
      gens(dbB).every((g) => g.params.atlasUsd === CAROUSEL_USD_PER_SLIDE) && doneA.every((r) => r.params.atlasUsd === CAROUSEL_USD_PER_SLIDE) &&
      doneA[0].params.analysisUsd === LLM_USD.reading && doneA.slice(1).every((r) => !("analysisUsd" in r.params)) &&
      stepOf(dbB, b.runId, "read").usd === 0 && stepOf(dbB, b.runId, "read").outputs?.usd === LLM_USD.reading &&
      firstB?.params.analysisUsd === LLM_USD.reading && gens(dbB).filter((g) => "analysisUsd" in g.params).length === 1,
      gens(dbB).map((g) => [g.params.workflow?.key, g.params.workflow?.attempt, g.params.analysisUsd]));
    check(`${tag}: ROW params.workflow (each edit's stamp, its map item) + via on every raw row`,
      gens(dbB).every((g) => isObj(g.params.workflow) && g.params.workflow.key === "edit" && same(g.params.via, VIA)));
    // ── the run ──
    const urls = kids.map((k) => (k.status === "done" ? rowOfKid(k)?.image_urls?.[0] ?? null : null));
    check(`${tag}: the run is done — its outputs the slides' pictures in slide order (a failed slide null) and the original`,
      run.status === "done" && same(run.outputs?.slides, urls) && run.outputs?.original === own(PHOTO), { status: run.status, error: run.error, outputs: run.outputs });
    const spendA = r6(gens(dbA).reduce((s, r) => s + spendOf(r), 0));
    const spendB = r6(gens(dbB).reduce((s, r) => s + spendOf(r), 0));
    check(`${tag}: cost — raw paidUsd = Σ its rows' spend = today's rows' spend (8 × $0.028 + the reading once, a failed slide $0); llmUsd 0`,
      run.cost.paidUsd === spendB && run.cost.llmUsd === 0 && spendB === spendA &&
      spendA === r6((8 - declinedTwice.length) * CAROUSEL_USD_PER_SLIDE + LLM_USD.reading), { cost: run.cost, spendA, spendB });
    // ── a declined slide ──
    for (const [idxText, n] of Object.entries(sc.declines)) {
      const idx = Number(idxText);
      const rowA = doneA[idx - 1];
      const k = kids[idx - 1];
      const rowsB = gens(dbB).filter((g) => g.params.workflow?.stepId === k.id).sort((x, y) => x.params.workflow.attempt - y.params.workflow.attempt);
      const p = want[idx - 1];
      check(`${tag}: slide ${idx} declined ${n === 1 ? "once" : "twice"} — today the SAME row sent again (retried 1), ${n === 1 ? "then made" : "then failed"}; raw the step's second attempt on its OWN row (the first failed with the filter's words), ${n === 1 ? "then made" : "then the slide skipped"}; no third try anywhere`,
        rowA.params.carousel.retried === 1 && rowA.status === (n === 1 ? "completed" : "failed") && (subsA.get(p)?.length ?? 0) === 2 && same(subsA.get(p)![0], subsA.get(p)![1]) &&
        rowsB.length === 2 && rowsB[0].status === "failed" && rowsB[0].error === DECLINED && rowsB[1].status === (n === 1 ? "completed" : "failed") &&
        (subsB.get(p)?.length ?? 0) === 2 && k.attempt === 2 && k.status === (n === 1 ? "done" : "skipped") && !("analysisUsd" in rowsB[1].params),
        { a: { retried: rowA.params.carousel.retried, status: rowA.status, sent: subsA.get(p)?.length }, b: { rows: rowsB.map((r) => r.status), sent: subsB.get(p)?.length, attempt: k.attempt, status: k.status } });
    }
    // (c) the recipe, on the same inputs and run id, to the end (the provider answering each slide as it answered (b))
    resetLog();
    const dbC = seedCarousel();
    const cRun = await runRecipePath(dbC, "carousel", BUILTINS.carousel, { photo: own(PHOTO), characterId: CHAR_C, plan: PLAN }, carouselRunId, slideResponder(carouselRunId, sc.declines));
    recipeVsGraph(tag, dbB, logB, dbC, log, carouselRunId, cRun, "carousel");
  }

  await carouselCase({ name: "026-1", faceVisible: "full", declines: {} });
  await carouselCase({ name: "026-1 · the face hidden", faceVisible: "hidden", declines: {} });
  await carouselCase({ name: "026-1 · slide 1 declined once, slide 5 twice", faceVisible: "full", declines: { 1: 1, 5: 2 } });
  check("the Carousel template is the raw one: character → script → llm → script → model (map, every slide at once — CP1, declined or out of time → once more (E1), a failed slide skipped); CB4 version 4: + the grid's character → script → llm → script → model → media",
    same(BUILTINS.carousel.steps.map((s) => s.kind), ["character", "script", "llm", "script", "model", "character", "script", "llm", "script", "model", "media"]) && BUILTINS.carousel.version === 4 &&
    same(BUILTINS.carousel.steps.slice(5).map((s) => s.key), CAROUSEL_GRID_STEPS) &&
    same(BUILTINS.carousel.steps[4].retry, { on: ["declined", "transient"], times: 1 }) && BUILTINS.carousel.steps[4].concurrency === 38 && BUILTINS.carousel.steps[4].onError === "skip");

  {
    // the reader gave one pose for `big` (two asked): slide 4 (big 2) has no pose. Today its row fails with startCarousel's
    // words and the other seven go; raw: the plan script keeps that slide with prompt null and the same words (`error`),
    // its edit is refused by the model node before anything is made (PINNED: the run core's words, no row) and skipped
    // (onError: skip); the other seven go, the run is done with a null in that place
    const tag = "026-1 · the reader gave one pose for big";
    const poses = { ...sample.poses, big: [(sample.poses.big as string[])[0]] };
    llmAnswers = { reading: { ...sample.analysis, face_visible: "full", poses } };
    resetLog();
    const dbA = seedCarousel();
    const ids: string[] = slides.map(() => randomUUID());
    const a = await startCarousel(admin(dbA), UID, { body: { ids, photoUrl: own(PHOTO), characterId: CHAR_C, ...PLAN }, deadlineMs: Date.now() + 280_000, extraParams: { via: VIA } });
    for (const row of gens(dbA).filter((g) => g.status === "processing")) await settleDone(dbA, row.id, await outFor(row.params.carousel.idx, 1));
    const rowsA = [...gens(dbA)].sort((x, y) => x.params.carousel.idx - y.params.carousel.idx);
    resetLog();
    const dbB = seedCarousel();
    const poseRunId = idOf("7ec17e03", 9);
    const b = graphPart<Any>(`C ${tag}`, dbB, { log: true });
    const logB = log;
    const kids = () => kidsOf(dbB, b.runId, "edit");
    const plan = stepOf(dbB, b.runId, "plan").outputs?.slides as Any[];
    const k4 = kids()[3];
    const run = runOf(dbB, b.runId);
    check(`${tag}: today slide 4's row fails with "The reader gave 1 poses for big", the other seven made`,
      a.ok && rowsA[3].status === "failed" && rowsA[3].error === "The reader gave 1 poses for big" && rowsA.filter((r) => r.status === "completed").length === 7, rowsA.map((r) => [r.status, r.error]));
    check(`${tag}: raw — the plan keeps slide 4 with prompt null and the same words; its edit refused before any row (the run core's words — PINNED), skipped; the other seven made; the run done, slide 4 null`,
      plan?.length === 8 && plan[3].prompt === null && plan[3].error === "The reader gave 1 poses for big" &&
      k4?.status === "skipped" && k4?.error === 'Not sent — fix these: "images" is required; "prompt" is required' && !gens(dbB).some((g) => g.params.workflow?.stepId === k4.id) &&
      gens(dbB).filter((g) => g.status === "completed").length === 7 && run.status === "done" && Array.isArray(run.outputs?.slides) && run.outputs.slides[3] === null &&
      run.outputs.slides.filter((x: unknown) => typeof x === "string").length === 7,
      { plan: plan?.map((x) => x.error ?? "ok"), k4: [k4?.status, k4?.error], run: [run.status, run.error] });
    resetLog();
    const dbC = seedCarousel();
    const cRun = await runRecipePath(dbC, "carousel", BUILTINS.carousel, { photo: own(PHOTO), characterId: CHAR_C, plan: PLAN }, poseRunId, slideResponder(poseRunId, {}));
    recipeVsGraph(tag, dbB, logB, dbC, log, poseRunId, cRun, "carousel");
  }
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// R. The recipes with stand-in providers — Seedance 2.5 and Image · Edit, which have no "today" path to hold them to:
//    the graph runner and the recipe on the same run, with the character, measure, llm and model nodes answering from
//    fixtures (Seedance: seedance-golden's busstop run — the recorded describe / transcripts / voice / brief / prompt)
//    and every script REAL; every step row, the run and its outputs compared to the end
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section = "R";
{
  const SD = JSON.parse(readFileSync(join(FIX, "seedance", "busstop", "replies.json"), "utf8")) as Any;
  const SDIN = JSON.parse(readFileSync(join(FIX, "seedance", "busstop", "inputs.json"), "utf8")) as Any;
  const pic = (role: string) => ({ url: own(`characters/${UID}/${PEOPLE[0].id}/refs/${role}.png`), assetId: null });
  const her = { name: "Elena", gender: "female", face: pic("face"), body: pic("body"), expressions: pic("expressions"), outfit: { ...pic("outfit"), name: "Black leather jacket & combat boots" } };
  const who = {
    job: { characters: [her], props: [] }, references: { face: her.face, body: her.body, expressions: her.expressions, outfit: { id: null, name: her.outfit.name, url: her.outfit.url } },
    extras: [], kinds: {}, characterId: PEOPLE[0].id, characterIds: [PEOPLE[0].id], refAssets: { face: null },
  };
  const answer = (text: string, usd = 0.001) => {
    let j: unknown = null;
    try {
      j = JSON.parse(text);
    } catch {
      j = null;
    }
    return { ok: true as const, outputs: { text, json: j, usd, model: "google/gemini-3.7-flash", request: { stand: "in" }, response: { content: text } }, usd: 0 };
  };
  const worn = JSON.stringify({ garments: ["a grey hoodie"], footwear: "white sneakers", accessories: [], coverage: "covered", action_uses: "none" });
  /** the llm node, answering by what it was asked (stateless: the graph starts side by side what the recipe starts in order) */
  const llmFake = async (_ctx: unknown, w: Any) => {
    const name = w.response_format?.json_schema?.name;
    if (name === "seedance_transcript") return answer(w.model === SEEDANCE.SEEDANCE_LLM.verify ? SD.transcribeB : SD.transcribeA);
    if (name === "seedance_worn") return answer(worn);
    if (w.system === SDT.DESCRIBE_SYSTEM) return answer(SD.describe);
    if (w.system === SDT.LISTEN_SYSTEM) return answer(SD.listen);
    if (w.model === SEEDANCE.SEEDANCE_LLM.write && w.temperature === SEEDANCE.SEEDANCE_SAMPLING.write) return answer(SD.write);
    if (w.temperature === SEEDANCE.SEEDANCE_SAMPLING.brief) return answer(SD.brief[w.seed === SEEDANCE.SEEDANCE_SAMPLING.seed ? 0 : Math.min(1, SD.brief.length - 1)]);
    return answer("Replace the person in <image1> with the woman in the references; keep the light and the room.");
  };
  const stand: Any = {
    ...registry,
    character: { ...registry.character, start: async () => ({ ok: true, outputs: clone(who), usd: 0 }) },
    measure: { ...registry.measure, start: async () => ({ ok: true, outputs: { seconds: SDIN.clip.seconds, width: 1080, height: 1920, fps: 30, hasAudio: true }, usd: 0 }) },
    llm: { ...registry.llm, start: llmFake },
    model: { ...registry.model, start: async (_c: unknown, w: Any) => ({ ok: true, outputs: { video: `${OUT}${w.model.replace(/\W+/g, "-")}.mp4`, image: `${OUT}edit.png`, images: [`${OUT}edit.png`] }, usd: 0.5 }) },
  };
  const cases: { tag: string; slug: "seedance" | "image-edit"; def: WorkflowDefinition; values: Obj; want: (db: FakeDb, id: string) => boolean }[] = [
    {
      tag: "Seedance · busstop (the writer on, her voice)", slug: "seedance", def: BUILTINS.seedance,
      values: { clip: own(`uploads/${UID}/IMG_8549.mp4`), characters: [{ characterId: PEOPLE[0].id }], voice: own(`uploads/${UID}/elena-english.mp3`), duration: 11, resolution: "720p", ratio: "9:16", voiceMode: "accent" },
      want: (db, id) => runOf(db, id).status === "done" && ["describe", "transcribeA", "transcribeB", "observe", "listen", "brief", "write", "video"].every((k) => stepOf(db, id, k).status === "done"),
    },
    {
      tag: "Seedance · no voice (the recorded prompt cites her voice: refused by the prompt check)", slug: "seedance", def: BUILTINS.seedance,
      values: { clip: own(`uploads/${UID}/IMG_8549.mp4`), characters: [{ characterId: PEOPLE[0].id }], duration: "auto" },
      want: (db, id) => runOf(db, id).status === "failed" && stepOf(db, id, "listen").status === "skipped" && stepOf(db, id, "check").status === "failed" && stepOf(db, id, "video").status === "cancelled",
    },
    {
      tag: "Seedance · a hand-written prompt (every writing step skipped)", slug: "seedance", def: BUILTINS.seedance,
      values: { clip: own(`uploads/${UID}/IMG_8549.mp4`), characters: [{ characterId: PEOPLE[0].id }], voice: own(`uploads/${UID}/elena-english.mp3`), promptOverride: SD.write },
      want: (db, id) => runOf(db, id).status === "done" && ["describe", "brief", "write"].every((k) => stepOf(db, id, k).status === "skipped") && stepOf(db, id, "video").status === "done",
    },
    {
      tag: "Image · Edit · the writer", slug: "image-edit", def: BUILTINS["image-edit"],
      values: { photo: own(`uploads/${UID}/photo.jpg`), characterId: PEOPLE[0].id, task: "her at the beach" },
      want: (db, id) => runOf(db, id).status === "done" && stepOf(db, id, "write").status === "done" && stepOf(db, id, "edit").status === "done",
    },
    {
      tag: "Image · Edit · a hand-written prompt", slug: "image-edit", def: BUILTINS["image-edit"],
      values: { photo: own(`uploads/${UID}/photo.jpg`), characterId: PEOPLE[0].id, prompt: "Make her the woman in the references." },
      want: (db, id) => runOf(db, id).status === "done" && stepOf(db, id, "write").status === "skipped",
    },
  ];
  for (const [n, c] of cases.entries()) {
    const id = idOf("7ec17e04", n + 1);
    resetLog();
    const dbB = freshDb();
    graphPart<Any>(`R ${c.tag}`, dbB, { log: true });
    const logB = log;
    check(`${c.tag}: the graph runner, with stand-in providers, runs it to the end`, c.want(dbB, id),
      { status: runOf(dbB, id).status, error: runOf(dbB, id).error, steps: dbB.tables.workflow_steps.filter((x) => x.run_id === id).map((x) => `${x.key}:${x.status}`) });
    resetLog();
    const dbC = freshDb();
    const cRun = await runRecipePath(dbC, c.slug, c.def, c.values, id, async () => undefined, stand);
    recipeVsGraph(c.tag, dbB, logB, dbC, log, id, cRun, c.slug);
  }

  // the Playground's one-step run (oneStep.ts modelDefinition — the Seedance model's own page): the `one` recipe
  {
    const { getModel } = await import("@/lib/models/catalog");
    const { modelDefinition } = await import("@/lib/workflows/oneStep");
    const m = await getModel(SEEDANCE.SEEDANCE_MODEL);
    const def = validateDefinition(modelDefinition(m!, { advanced: true }), registry);
    const id = idOf("7ec17e05", 1);
    const make = async (db: FakeDb) => {
      const pv = presetValuesFor((def as Any).definition, { prompt: "a woman waves", duration: 5 }, { mode: "run" });
      return createRun(admin(db), {
        id, userId: UID, workflow: { id: null, slug: null, name: (def as Any).definition.name, version: 1, definition: (def as Any).definition },
        inputs: (pv as Any).values, params: { source: "playground", model: m!.id } as Any, estimate: estimateRun((def as Any).definition, (pv as Any).values, [], registry),
      });
    };
    const dbB = freshDb();
    graphPart<Any>("R the Playground's one-step run", dbB, { log: false });
    const dbC = freshDb();
    await make(dbC);
    const outcome = await runRecipe(RECIPES.one, id, { admin: admin(dbC), taskId: "task-one", wait: async () => undefined, runner: { registry: stand } });
    const sb = stepOf(dbB, id, "run");
    const sc = stepOf(dbC, id, "run");
    check("the Playground's one-step run (a model page's definition) takes the `one` recipe: the same step (what went in, what came out) and the same run outputs as the graph runner",
      def.ok && recipeForNewRun({ id: null, slug: null, version: 1, definition: (def as Any).definition }) === RECIPES.one && outcome === "done" &&
      runOf(dbB, id).status === "done" && runOf(dbC, id).status === "done" && sb.status === "done" && sc.status === "done" && deq(sb.inputs, sc.inputs) && deq(sb.outputs, sc.outputs) &&
      deq(runOf(dbB, id).outputs, runOf(dbC, id).outputs) && sc.inputs.prompt === "a woman waves",
      { outcome, b: [runOf(dbB, id).status, runOf(dbB, id).error, runOf(dbB, id).outputs], c: [runOf(dbC, id).status, runOf(dbC, id).error, runOf(dbC, id).outputs], inB: sb?.inputs, inC: sc?.inputs });
  }

  // a batch ("Run all"): the parent admits the items `concurrency` at a time (src/lib/recipes/batch.ts); each item is
  // the recipe's own run
  {
    const db = freshDb();
    const v = validateDefinition(BUILTINS["image-edit"], registry) as Any;
    const base = { photo: own(`uploads/${UID}/photo.jpg`), characterId: PEOPLE[0].id };
    const pv = presetValuesFor(v.definition, base, { mode: "run" }) as Any;
    const parentId = idOf("7ec17e06", 1);
    await createRun(admin(db), {
      id: parentId, userId: UID, workflow: { id: null, slug: "builtin:image-edit", name: v.definition.name, version: v.definition.version, definition: v.definition },
      inputs: pv.values, items: [{ task: "her at the beach" }, { prompt: "Make her the woman in the references." }], concurrency: 1, params: { source: "mcp" }, estimate: estimateRun(v.definition, pv.values, [], registry),
    });
    const kids = () => db.tables.workflow_runs.filter((r) => r.parent_run_id === parentId).sort((a, b) => a.item_index - b.item_index) as Any[];
    const stamped = [runOf(db, parentId), ...kids()].every((r) => r.params.recipe === "image-edit");
    const deps = { admin: admin(db), taskId: "task-item", wait: async () => undefined, runner: { registry: stand } };
    const early = await runRecipe(RECIPES["image-edit"], kids()[0].id, deps);
    // the parent's task: each of its waits runs the items it admitted (their own tasks, woken by the admission)
    const seen: string[][] = [];
    const outs: string[] = [];
    const batchDeps = {
      ...deps,
      taskId: "task-batch",
      wait: async () => {
        seen.push(kids().map((k) => k.status));
        for (const k of kids()) if (k.status === "running") outs.push(await runRecipe(RECIPES["image-edit"], k.id, deps));
      },
    };
    // the parent's task: runTask (a batch — src/lib/recipes/batch.ts)
    const { outcome } = await runTask(parentId, UID, batchDeps);
    const parent = runOf(db, parentId);
    check("a batch: an item waits (queued) until the batch admits it; the batch admits one at a time (concurrency 1), each item runs as the recipe, and the batch derives done with both items' outputs",
      stamped && early === "ended" && outcome === "done" && same(seen, [["running", "queued"], ["done", "running"]]) && same(outs, ["done", "done"]) &&
      kids().every((k) => k.status === "done") && parent.status === "done" && parent.counts?.itemsDone === 2 &&
      Array.isArray(parent.outputs?.items) && parent.outputs.items.length === 2 && parent.outputs.items.every((x: Any) => typeof x?.image === "string"),
      { early, outcome, seen, outs, kids: kids().map((k) => [k.status, k.error]), parent: [parent.status, parent.error, parent.outputs, parent.counts] });
  }
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// G. CB4 (2026-12-02) — the Carousel's 2×2 grid branch, outline ↔ recipe: no graph runner records version 4, so the
//    recipe runs with stand-in providers (the character, the two readings, the model, the split answering from fixtures;
//    every script REAL) and each step row's fields are held to the OUTLINE's `with` resolved on the run's own rows (its
//    inputs, the outputs of the steps before it, a map child's $item) — what the graph runner would have sent; every
//    `when` decides as the outline says
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section = "G";
{
  const { resolveValue, whenValue } = await import("@/lib/workflows/resolve");
  const { GRID_READER, gridPrompt, checkGridReading } = await import("@/lib/carousel/grid");
  const sample = JSON.parse(readFileSync(join(FIX, "workflows", "parity", "carousel-026-1.reading.json"), "utf8")) as { analysis: Obj; poses: Obj };
  const GRID_ANSWER = {
    shot: "photo taken by someone else", place: "hotel bathroom with a freestanding tub", framing: "three-quarter body, camera at chest height.",
    keep: ["white ribbed tank top", "gold hoop earrings", "the marble counter"],
    shots: [
      "She sits on the edge of the tub, laughing, one hand in the water; camera low on her left, waist-up.",
      "She leans toward the mirror fixing her lipstick; camera behind her right shoulder, chest-up close shot.",
      "She wraps a towel round her shoulders by the window, looking back; camera at the door, three-quarter body.",
      "Close-up: chin on her hand at the counter, a slow smile into the lens; camera at eye level, head-and-shoulders.",
    ],
  };
  const FACE_G = own(`characters/${UID}/${PEOPLE[0].id}/refs/face.png`);
  const BUST_G = own(`characters/${UID}/${PEOPLE[0].id}/refs/bust-grey.png`);
  const PHOTO_G = own(`uploads/${UID}/her.png`);
  const BUST_ID = idOf("b0b0b0b0", 1);
  const llmAnswer = (text: string) => ({ ok: true as const, outputs: { text, json: JSON.parse(text), usd: 0.004, model: "google/gemini-3.8-flash", request: { stand: "in" }, response: { content: text } }, usd: 0 });
  const standG = (bust: boolean): Any => ({
    ...registry,
    character: {
      ...registry.character,
      start: async (_c: unknown, w: Any) => ({
        ok: true,
        outputs: {
          job: { characters: [{ name: "Ana", gender: "woman", face: { url: FACE_G } }] }, characterId: PEOPLE[0].id,
          extras: bust && (w.characters?.[0]?.extras ?? []).includes(BUST_ID) ? [{ url: BUST_G, label: "Bust, clothes grey", assetId: BUST_ID }] : [],
        },
        usd: 0,
      }),
    },
    llm: {
      ...registry.llm,
      start: async (_c: unknown, w: Any) =>
        llmAnswer(JSON.stringify(w.response_format?.json_schema?.name === "grid_reading" ? GRID_ANSWER : { ...sample.analysis, face_visible: "full", poses: sample.poses })),
    },
    model: { ...registry.model, start: async (c: Any, w: Any) => ({ ok: true, outputs: { image: `${OUT}${c.stepKey}-${w.resolution}-${c.stepId.slice(-6)}.png` }, usd: 0 }) },
    media: {
      ...registry.media,
      start: async (_c: unknown, w: Any) => ({
        ok: true,
        outputs: { urls: (w.grids as (string | null)[]).flatMap((g) => (g ? [1, 2, 3, 4].map((n) => `${g.replace(/\.png$/, "")}-${n}.png`) : [null, null, null, null])), width: 1792, height: 2400 },
        usd: 0,
      }),
    },
  });
  const C = BUILTINS.carousel;
  const PLAN_G = { styles: ["now", "pro"], perStyle: 1 };
  /** each row's fields = the outline's `with` resolved on the run's rows (a script: its declared input ports) */
  const fieldsHeld = (db: FakeDb, runId: string): string[] => {
    const run = runOf(db, runId);
    const rows = db.tables.workflow_steps.filter((x) => x.run_id === runId) as Any[];
    const scope = { inputs: run.inputs, steps: Object.fromEntries(rows.filter((r) => r.map_index === null).map((r) => [r.key, { outputs: r.outputs ?? null }])), run: { id: runId } };
    const bad: string[] = [];
    for (const s of C.steps) {
      const top = rows.find((r) => r.key === s.key && r.map_index === null);
      const runs = s.when === undefined || whenValue(s.when, scope as Any);
      if (!top || (top.status === "skipped") === runs) bad.push(`${s.key}: ${top?.status} though its when says ${runs}`);
      if (!top || top.status !== "done") continue;
      const pick = (v: Any) => (s.kind === "script" ? Object.fromEntries(((s.with.ports as Any).inputs as Any[]).map((p) => [p.key, v[p.key] ?? null])) : v);
      if (s.map === undefined) {
        const want = pick(resolveValue(s.with, scope as Any) as Any);
        if (!deq(top.inputs, want)) bad.push(`${s.key}: ${JSON.stringify(top.inputs).slice(0, 160)} ≠ ${JSON.stringify(want).slice(0, 160)}`);
        continue;
      }
      const items = resolveValue(s.map, scope as Any) as unknown[];
      const kids = rows.filter((r) => r.key === s.key && r.map_index !== null).sort((a, b) => a.map_index - b.map_index);
      if (!deq(top.inputs?.items, items) || kids.length !== items.length) bad.push(`${s.key}: the items differ`);
      kids.forEach((k, i) => {
        const want = resolveValue(s.with, { ...(scope as Any), item: items[i] });
        if (!deq(k.inputs, want)) bad.push(`${s.key}[${i}]: ${JSON.stringify(k.inputs).slice(0, 160)} ≠ ${JSON.stringify(want).slice(0, 160)}`);
      });
    }
    return bad;
  };
  const statuses = (db: FakeDb, id: string) => Object.fromEntries(C.steps.map((s) => [s.key, stepOf(db, id, s.key)?.status]));

  // (1) the slides and two grids
  {
    const id = idOf("7ec17e07", 1);
    const db = freshDb();
    const r = await runRecipePath(db, "carousel", C, { photo: PHOTO_G, characterId: PEOPLE[0].id, faceAssetId: null, plan: PLAN_G, grid: 2, bust: BUST_ID }, id, async () => undefined, standG(true));
    const run = runOf(db, id);
    check("CB4 a plan + 2 grids: the run is done; every step of both branches done", r.outcome === "done" && run.status === "done" && Object.values(statuses(db, id)).every((x) => x === "done"),
      { outcome: r.outcome, error: run.error, steps: statuses(db, id) });
    const bad = fieldsHeld(db, id);
    check("CB4 a plan + 2 grids: OUTLINE ↔ RECIPE — every step's fields (a map child's too) = the outline's `with` resolved on the run's rows; each `when` as the outline says", bad.length === 0, bad);
    const ask = stepOf(db, id, "gridReading").outputs;
    const read = stepOf(db, id, "gridRead");
    check("CB4 the grid's reading: the owner's reader prompt + her picture at 1536, strict grid_reading; the pictures [her picture, her face, her bust extra]",
      same(ask?.parts, [{ text: GRID_READER }, { file: PHOTO_G, kind: "image", image: { edge: 1536 } }]) && ask?.response_format?.json_schema?.name === "grid_reading" &&
      same(ask?.images, [PHOTO_G, FACE_G, BUST_G]) && read.inputs?.temperature === 0.4 && read.inputs?.model === "google/gemini-3.8-flash", { ask, read: read.inputs });
    const plan = stepOf(db, id, "gridPlan").outputs;
    const want = gridPrompt((checkGridReading(GRID_ANSWER) as Any).reading);
    const kids = kidsOf(db, id, "grid");
    check("CB4 the grid's prompt (the step's output, for the run view) = grid.ts gridPrompt(the reading); one item per grid, the reading's cost on grid 1 only; each call 4k, 3:4, seed -1, the three pictures",
      plan?.prompt === want && plan?.grids?.length === 2 && plan.grids.every((g: Any) => g.prompt === want && same(g.images, [PHOTO_G, FACE_G, BUST_G])) &&
      plan.grids[0].analysisUsd === 0.004 && plan.grids[1].analysisUsd === null && same(plan.reading?.shots, GRID_ANSWER.shots) &&
      kids.length === 2 && kids.every((k: Any) => k.inputs.resolution === "4k" && k.inputs.aspect_ratio === "3:4" && k.inputs.seed === -1 && k.inputs.prompt === want),
      { plan, kids: kids.map((k: Any) => k.inputs) });
    const edits = kidsOf(db, id, "edit");
    check("CB4 the slides unchanged: 1k, their own prompts (2 slides: now 1, pro 1)", edits.length === 2 && edits.every((k: Any) => k.inputs.resolution === "1k" && k.inputs.prompt !== want));
    const gridImgs = kids.map((k: Any) => k.outputs?.image);
    check("CB4 the run's outputs: the slides, the original, the two grids, and the grids' slides (four per grid, in order)",
      same(run.outputs?.grids, gridImgs) && run.outputs?.gridSlides?.length === 8 && run.outputs.gridSlides[0] === gridImgs[0].replace(/\.png$/, "-1.png") &&
      run.outputs.gridSlides[7] === gridImgs[1].replace(/\.png$/, "-4.png") && run.outputs?.slides?.length === 2 && run.outputs?.original === PHOTO_G, run.outputs);
  }
  // (2) Grid alone (a plan with no style)
  {
    const id = idOf("7ec17e07", 2);
    const db = freshDb();
    const r = await runRecipePath(db, "carousel", C, { photo: PHOTO_G, characterId: PEOPLE[0].id, plan: { styles: [], perStyle: 2 }, grid: 1, bust: BUST_ID }, id, async () => undefined, standG(true));
    const st = statuses(db, id);
    check("CB4 Grid alone: the slides' reading, plan and edits skipped (their `when`), the grid's branch done; the run done with four grid slides",
      r.outcome === "done" && ["reading", "read", "plan", "edit"].every((k) => st[k] === "skipped") && CAROUSEL_GRID_STEPS.every((k) => st[k] === "done") &&
      runOf(db, id).outputs?.slides === null && runOf(db, id).outputs?.gridSlides?.length === 4, { st, out: runOf(db, id).outputs });
    check("CB4 Grid alone: OUTLINE ↔ RECIPE", fieldsHeld(db, id).length === 0, fieldsHeld(db, id));
  }
  // (3) a grid without her bust picture: refused before the grid's reading is paid; the slides go on
  {
    const id = idOf("7ec17e07", 3);
    const db = freshDb();
    const r = await runRecipePath(db, "carousel", C, { photo: PHOTO_G, characterId: PEOPLE[0].id, plan: PLAN_G, grid: 1 }, id, async () => undefined, standG(false));
    const st = statuses(db, id);
    check("CB4 no bust picture: the grid's pictures step says why and skips; the paid reading and the grid are never sent (skipped); the slides made; the run done",
      r.outcome === "done" && st.gridRefs === "done" && st.gridReading === "skipped" && /needs her Bust-up picture \(06\)/.test(stepOf(db, id, "gridReading").error ?? "") &&
      st.gridRead === "skipped" && stepOf(db, id, "gridRead").attempt === 0 && st.grid === "skipped" && kidsOf(db, id, "grid").length === 0 && st.split === "skipped" && st.edit === "done" &&
      runOf(db, id).outputs?.grids === null, { st, why: stepOf(db, id, "gridReading").error, read: [stepOf(db, id, "gridRead").error, stepOf(db, id, "gridRead").attempt] });
  }
}

check("QP1: the run core asked the free quote (no answer here: the list's figures stand)", quoteAsks > 0, quoteAsks);
check("no fetch went anywhere unstubbed", allUnknown.length === 0, allUnknown);
server.close();
console.log(`\n${pass}/${pass + fails.length} passed${fails.length ? ` — ${fails.length} FAILED:\n  ${fails.join("\n  ")}` : ""}`);
process.exit(fails.length ? 1 : 0);
