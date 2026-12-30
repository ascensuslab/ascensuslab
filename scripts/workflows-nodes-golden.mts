// Workflows nodes golden (docs/WORKFLOWS.md §4 NN, 2026-10-07) — offline, free: no provider, no LLM, no RunPod, no R2,
// no Supabase. The run-golden harness (models-run-golden / carousel-golden): an in-memory FakeDb, a fetch stub that
// answers the provider's API, the LLM transport, RunPod's /run and "our storage" (https://storage.realstagram.ai/…, the
// files made here), and REAL ffmpeg on clips made here (no clip ships in scripts/fixtures/).
//   C  every node's contract: the registry's six raw kinds (RB2, 2026-10-07 night: the core.* wrappers are gone; RAW,
//      2026-10-07: slice S1's `script` allowed beside them — it runs inside its recipe only), inputs are valid
//      FieldSpecs (kinds, widgets, options, ranges — and the models layer's validateInputs takes each node's fields with a
//      sample), outputs declared and typed, timeouts in bounds, paid ⇔ onSettle, estimate pure (twice the same, ≥ 0, no
//      fetch, a reference → estimated)
//   R  runpod.json: every worker has a builder, its endpoint is a variable NAME, its ranges are SWAP_LIMITS, its
//      defaults SWAP_DEFAULTS
//   T  template (RAW, 2026-10-07 — slice S2): the {{key}} renderer (fields, dotted paths, vars, null, a missing key named
//      once), `renderer` optional ("text" the only one); the named renderers GONE — "wan.compose" & co. refused in words
//      (a 400), not an option for validateInputs, their fields not fields for validate.ts; template.ts imports none of the
//      wan / carousel / swap code
//   M  measure on real ffmpeg: = probeClip, the 14 s words, another cap's words, not ours, not a video
//   L  llm RAW (docs/WORKFLOWS_RAW.md "The contract" — slice S2, 2026-10-07: "we have to see every call exactly how it is")
//      on the chat stub that records every body: titled "LLM", the contract's fields in order, no gone field, no import of
//      the three app calls; system + user rendered, the answer as it came; `request` = the recorded body (temperature
//      absent → 0.7 in both; usage kept) and, with files, each data URL replaced in its place by { type, file, bytes = the
//      data's decoded size, mime, width / height, seconds }; `response` = { content, finish_reason, model, usage };
//      usdOnRow; the sampling fields + reasoning → { enabled: true } in the transport's order; response_format byte for
//      byte (strict absent = true), json parsed, text raw (the fence kept), no JSON → transient + one retry; json parsed
//      without it when the answer is JSON; user + 2 pictures + a clip → [text, pictures, clip] from prepImageForLlm / the
//      file; parts [text, picture edge 1536, text, clip, text] in that order with the SAME prep (the edge's size in the
//      request), the swap writer's PNG (preparePicture 1.0 MP), text-only parts a list; parts reproduce TODAY'S calls
//      BYTE FOR BYTE — writeSwapPrompt, readPhoto, the Wan who's-who and body-size calls (analyzeOwnClip); refusals
//      before any call (a long clip, 11 pictures, two clips, not own files, unknown model, user xor parts, parts + files,
//      a missing blank, response_format not the request field, reasoning / numbers, the gone prompt / schema / output,
//      bad parts entries, a model that does not read / watch / answer to a schema — the part named); llmFieldProblems
//      (24 cases); the deadline (nothing fetched or sent), one transient retry, a refusal never retried, the words never
//      name the LLM provider; minStartLeftMs 45 s with a clip / 15 s otherwise; the estimate
//   H  character: = buildWanJob for one person, two people joined, blockers in its words, the saved settings
//   S  runpodStart = startSwapJob's prompt path: the SAME graph bytes (= swap-golden's a/b fixtures) and the SAME
//      generations insert (minus the id) on a and b; the gpu node (deterministic id, the stamp, 409); refusals
//      write nothing; a failed submit fails the row; onSettle
//   K  the model node on the harness: the insert carries params.workflow + via under the core's own keys, the
//      deterministic id, a 409 on a second start; RB2 — the row's character (the column), every person's, the LLM's
//      cost (analysisUsd: on the step's FIRST row only), the provider's content filter → `declined` (at the settle
//      and at the submit); `character` gives Subject 1's picture ids (refAssets)
//   AD (slice AD, 2026-10-08 — Daniel: "the node should be adaptable … it doesn't have an image input in the node") the
//      adaptive shapes: llm (shapeBy model) for a vision + video + audio + schema model (every port, request / response
//      outputs) / a pictures-only one / a text-only one / a stub without structured outputs (no response_format port) /
//      a stub that only hears, `parts` on every model (user then not required), the {{key}} value ports (none from
//      parts), the gone fields refused in words; model = the schema's fields on a stubbed getModel (hidden left out,
//      the outputs by kind, `inputs` lifting a required field, unknown / unsupported / unreadable); gpu = the qwen21-bfs
//      worker's; the validator on the REAL registry (audio on a model that does not hear it → the words; a model field
//      that does not exist; the four built-ins on their exact ports — a SKIP while builtins.ts cannot load them, S3 in
//      progress); the MCP's and the routes' listings with model= /
//      worker=; the audio call path on the chat stub (wav as it is, m4a / a clip's sound → mp3, > 10 min, no sound
//      track, a model that does not hear, another user's file); the model node's `poster` output; the character node's
//      own pictures as ports (image1–3 = face / body / expressions + the role names; no outfit / background), wired
//      into a model's picture list (validates; a clip there does not)
//   npm run workflows:nodes-golden        exit 0 = all passed; otherwise the failures, exit 1
import { execFileSync } from "node:child_process";
import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";

// throwaway settings, set before anything reads them
delete process.env.CLOUDFLARE_R2_PUBLIC_URL; // our storage = https://storage.realstagram.ai (served by the stub)
process.env.R2_ENDPOINT = "https://golden-account.r2.cloudflarestorage.com";
process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "golden-access-key";
process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "golden-secret-key";
process.env.R2_BUCKET = "golden-bucket";
process.env.ATLAS_KEY_SECRET = "workflows-nodes-golden-throwaway-secret";
delete process.env.OPENROUTER_API_KEY; // PK1: the llm node reads the user's own OpenRouter key from the store, never the env
// PK1 D: the GPU runs on the account's own RunPod key + its endpoint id (a provider_keys row below), never the env
delete process.env.RUNPOD_API_KEY;
delete process.env.RUNPOD_SWAP_ENDPOINT;
process.env.ATLAS_WEBHOOK_BASE_URL = "https://www.realstagram.ai";
process.env.RUNPOD_WEBHOOK_TOKEN = "golden-hook-token";

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
const skips: string[] = [];
/** a case another slice's work in progress keeps from running (named, never counted as passed) */
function skip(name: string, why: string): void {
  skips.push(`${name} — ${why}`);
  console.log(`SKIP  ${name} — ${why}`);
}
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = detail === "" ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)?.slice(0, 600)}`;
  if (ok) pass++;
  else fails.push(`${name}${d}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : d}`);
}
/** order-sensitive deep equality (the JSON text) */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sortKeys = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sortKeys) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys((v as Obj)[k])])) : v;
/** deep equality, key order ignored */
const deq = (a: unknown, b: unknown) => same(sortKeys(a), sortKeys(b));
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FIX = join(ROOT, "scripts", "fixtures");

// ── ids ────────────────────────────────────────────────────────────────────────────────────────────────────────
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";
const KEY_ID = "44444444-4444-4444-8444-444444444444";
/** PK1: the account's own OpenRouter key (the llm node's) */
const OR_KEY_ID = "45454545-4545-4545-8545-454545454545";
const OR_KEY = "sk-or-golden-nodes-5678";
/** PK1 D: the account's own RunPod key, with its endpoint id for the swap worker */
const RP_KEY_ID = "46464646-4646-4646-8646-464646464646";
const RP_KEY = "rpa_GOLDEN_NODES_9012";
const CHAR = "22222222-2222-4222-8222-222222222222"; // Elena: face + body + expressions, all on our storage
const CHAR2 = "23232323-2323-4323-8323-232323232323"; // Marco: a man, face only
const CHAR_NOFACE = "33333333-3333-4333-8333-333333333333";
const CHAR_Q = "55555555-5555-4555-8555-555555555555"; // the swap golden's pictures
const [E_FACE, E_BODY, E_EXPR, M_FACE, Q_FACE, Q_BODY, Q_EXPR] = [
  "a1a1a1a1-0000-4000-8000-000000000001", "a1a1a1a1-0000-4000-8000-000000000002", "a1a1a1a1-0000-4000-8000-000000000003",
  "a1a1a1a1-0000-4000-8000-000000000004", "a1a1a1a1-0000-4000-8000-000000000005", "a1a1a1a1-0000-4000-8000-000000000006",
  "a1a1a1a1-0000-4000-8000-000000000007",
];
const OUTFIT_Q = "b2b2b2b2-0000-4000-8000-000000000001";
const BACKGROUND = "b2b2b2b2-0000-4000-8000-000000000002";
/** the spec's deterministic ids (ids.ts: sha256 over "wf" + the parts joined by \0, a v8 UUID) — restated here */
function uuidFrom(...parts: (string | number)[]): string {
  const b = createHash("sha256").update(["wf", ...parts.map(String)].join("\u0000")).digest().subarray(0, 16);
  b[6] = (b[6] & 0x0f) | 0x80;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

// ── our storage + the stubs ────────────────────────────────────────────────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const OR_URL = "https://openrouter.ai/api/v1/chat/completions";
const ATLAS = "https://api.atlascloud.ai/api/v1";
const RUNPOD = "https://api.runpod.ai/v2";
const files = new Map<string, { bytes: Buffer; type: string }>();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
let orCalls: Obj[] = [];
/** PK1: each OpenRouter call's Authorization header */
let orAuths: string[] = [];
let atlasCalls: { url: string; body?: Obj }[] = [];
let runpodCalls: { url: string; body: Obj; auth?: string }[] = [];
let storageGets: string[] = [];
const unknown: string[] = [];
let fetches = 0;
let orAnswer: (body: Obj, n: number) => Response | Promise<Response> = () => json(500, { error: { message: "no answer set", code: 500 } });
let atlasGenAnswer: (n: number) => Response = (n) => json(200, { code: 200, data: { id: `pred-${n}` } });
let runpodAnswer: (n: number) => Response = (n) => json(200, { id: `job-${n}`, status: "IN_QUEUE" });
let orThrows: Error | null = null;
let quoteAsks = 0;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  // QP1 (2026-10-21): the provider's free QUOTE endpoint — no answer here (503), so every figure stays the price list's (the
  // pins below compare those); asked, never billed
  if (url === "https://api.atlascloud.ai/api/v1/model/calculate") {
    quoteAsks++;
    return new Response(JSON.stringify({ code: 503, msg: "golden: no quote" }), { status: 503, headers: { "content-type": "application/json" } });
  }
  fetches++;
  if (url === OR_URL) {
    if (orThrows) throw orThrows;
    const body = JSON.parse(String(init?.body)) as Obj;
    orCalls.push(body);
    orAuths.push(new Headers(init?.headers).get("authorization") ?? "");
    return orAnswer(body, orCalls.length);
  }
  if (url.startsWith(ATLAS + "/")) {
    if (url === `${ATLAS}/model/uploadMedia`) {
      atlasCalls.push({ url });
      return json(200, { code: 200, data: { download_url: `https://provider-files.example/${atlasCalls.length}` } });
    }
    if (/\/model\/generate(Video|Image|Audio)$/.test(url)) {
      atlasCalls.push({ url, body: JSON.parse(String(init?.body)) as Obj });
      return atlasGenAnswer(atlasCalls.filter((c) => c.body).length);
    }
    unknown.push(url);
    throw new Error(`unstubbed provider call: ${url}`);
  }
  if (url.startsWith(RUNPOD + "/")) {
    runpodCalls.push({ url, body: JSON.parse(String(init?.body)) as Obj, auth: new Headers(init?.headers).get("authorization") ?? "" });
    return runpodAnswer(runpodCalls.length);
  }
  if (url.startsWith("https://static.atlascloud.ai/")) return new Response("offline", { status: 404 }); // the catalog's schema → its saved fixture
  const f = files.get(url);
  if (f) {
    storageGets.push(url);
    return new Response(new Uint8Array(f.bytes), { status: 200, headers: { "content-type": f.type, "content-length": String(f.bytes.length) } });
  }
  if (url.startsWith(S + "/")) return new Response("not found", { status: 404 });
  unknown.push(url);
  throw new Error(`unstubbed fetch: ${url}`);
}) as typeof fetch;
const reset = () => {
  orCalls = [];
  orAuths = [];
  atlasCalls = [];
  runpodCalls = [];
  storageGets = [];
  orThrows = null;
  atlasGenAnswer = (n) => json(200, { code: 200, data: { id: `pred-${n}` } });
  runpodAnswer = (n) => json(200, { id: `job-${n}`, status: "IN_QUEUE" });
};
const orJson = (data: unknown, usd = 0.0042) => () =>
  json(200, { model: "google/gemini-3.8-flash", choices: [{ finish_reason: "stop", message: { content: JSON.stringify(data) } }], usage: { cost: usd, prompt_tokens: 120, completion_tokens: 40 } });
const orText = (content: string, usd = 0.0012) => () =>
  json(200, { model: "google/gemini-3.8-flash", choices: [{ finish_reason: "stop", message: { content } }], usage: { cost: usd, prompt_tokens: 12, completion_tokens: 5 } });
const orRefuse = () => json(200, { model: "google/gemini-3.8-flash", choices: [{ finish_reason: "content_filter", message: { content: "" } }] });
const orDown = () => json(503, { error: { message: "upstream overloaded", code: 503 } });

// ── the media (ffmpeg + sharp, made here) ─────────────────────────────────────────────────────────────────────
const sharp = (await import("sharp")).default;
const tmp = mkdtempSync(join(tmpdir(), "workflows-nodes-golden-"));
const ff = (args: string[]) => execFileSync(ffmpegPath as unknown as string, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
ff(["-f", "lavfi", "-i", "testsrc=size=64x114:rate=10", "-t", "2", "-c:v", "mpeg4", "-pix_fmt", "yuv420p", join(tmp, "clip.mp4")]);
ff(["-f", "lavfi", "-i", "testsrc=size=32x32:rate=1", "-t", "15", "-c:v", "mpeg4", "-pix_fmt", "yuv420p", join(tmp, "long.mp4")]);
const CLIP = readFileSync(join(tmp, "clip.mp4"));
const LONG = readFileSync(join(tmp, "long.mp4"));
const CLIP_PATH = join(tmp, "clip.mp4");
const png = (r: number, g: number, b: number, w = 64, h = 64) => sharp({ create: { width: w, height: h, channels: 3, background: { r, g, b } } }).png().toBuffer();
const PICS = { face: await png(210, 180, 160), body: await png(200, 150, 140, 48, 96), expr: await png(220, 200, 190, 96, 64) };
const PHOTO = await sharp({ create: { width: 900, height: 1200, channels: 3, background: { r: 200, g: 120, b: 90 } } }).jpeg().toBuffer();
const own = (p: string) => `${S}/uploads/${UID}/${p}`;
const charPic = (c: string, n: string) => `${S}/characters/${UID}/${c}/refs/${n}`;
files.set(own("clip.mp4"), { bytes: CLIP, type: "video/mp4" });
files.set(own("long.mp4"), { bytes: LONG, type: "video/mp4" });
files.set(own("photo.jpg"), { bytes: PHOTO, type: "image/jpeg" });
files.set(own("still.png"), { bytes: PICS.face, type: "image/png" });
files.set(`${S}/uploads/${OTHER}/clip.mp4`, { bytes: CLIP, type: "video/mp4" });
for (const [c, n, b] of [[CHAR, "face.png", PICS.face], [CHAR, "body.png", PICS.body], [CHAR, "expr.png", PICS.expr], [CHAR2, "face.png", PICS.face]] as const) {
  files.set(charPic(c, n), { bytes: b, type: "image/png" });
}
files.set(`${S}/wardrobe/${UID}/backgrounds/beach.png`, { bytes: PICS.expr, type: "image/png" });

// the swap golden's pictures (scripts/swap-golden.mts — never fetched on the prompt path)
const INPUTS = "https://storage.realstagram.ai/test-bench/qwen21-lut/inputs/";
const CANVAS = INPUTS + "paris-scorts-vlada-812064-2.webp";
const HEAD = INPUTS + "ChatGPT%20Image%2023.%20sep.%202026%2C%2017_58_31%201-Photoroom%201.png";
const BODY = INPUTS + "Frame%2045%20%281%29.png";
const EXPRESSIONS = INPUTS + "ChatGPT%20Image%2028.%20sep.%202026%2C%2021_59_14.png";
const CLOTHING = INPUTS + "_%20%2890%29.jpeg";
const GOLDEN_PROMPT = readFileSync(join(FIX, "swap-prompt", "final_prompt_to_qwen.txt"), "utf8").trimEnd();
const FIX_A = JSON.parse(readFileSync(join(FIX, "swap", "a.workflow.json"), "utf8")) as Obj;
const FIX_B = JSON.parse(readFileSync(join(FIX, "swap", "b.workflow.json"), "utf8")) as Obj;

// ── the fake database (carousel-golden's: JSON paths, range, multi-row inserts) + every insert's payload kept ─────
type Row = Obj;
function valueAt(r: Row, col: string): unknown {
  const parts = col.split(/(->>|->)/);
  let v: unknown = r[parts[0]];
  let text = false;
  for (let i = 1; i < parts.length; i += 2) {
    text = parts[i] === "->>";
    v = v && typeof v === "object" ? (v as Obj)[parts[i + 1]] : undefined;
  }
  if (v === undefined) return null;
  if (text && v !== null && typeof v !== "string") return typeof v === "object" ? JSON.stringify(v) : String(v);
  return v;
}
class FakeDb {
  tables: Record<string, Row[]> = { generations: [], provider_keys: [], characters: [], character_assets: [], wardrobe_items: [] };
  inserts: { table: string; payload: Obj }[] = [];
  writes = 0;
  clock = Date.now();
  failUpdate: (table: string, patch: Obj) => boolean = () => false;
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private filters: ((r: Row) => boolean)[] = [];
  private payload: Obj | Obj[] = {};
  private want: "many" | "single" | "maybe" = "many";
  private rng: [number, number] | null = null;
  private lim = Infinity;
  constructor(private db: FakeDb, private table: string) {}
  select() { return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => { const x = valueAt(r, c); return x === v || (typeof v === "string" && x !== null && String(x) === v); }); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(valueAt(r, c))); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => (valueAt(r, c) ?? null) === v); return this; }
  order() { return this; }
  limit(n: number) { this.lim = n; return this; }
  range(a: number, b: number) { this.rng = [a, b]; return this; }
  single() { this.want = "single"; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  insert(row: Obj | Obj[]) { this.op = "insert"; this.payload = row; return this; }
  update(patch: Obj) { this.op = "update"; this.payload = patch; return this; }
  delete() { this.op = "delete"; return this; }
  then<A, B>(okf?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return new Promise<{ data: unknown; error: unknown }>((res) => setImmediate(() => res(this.run()))).then(okf, no);
  }
  private run(): { data: unknown; error: unknown } {
    const t = (this.db.tables[this.table] ??= []);
    const clone = <T,>(r: T): T => JSON.parse(JSON.stringify(r)) as T;
    if (this.op === "insert") {
      const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
      if (rows.some((p) => p.id && t.some((r) => r.id === p.id))) return { data: null, error: { code: "23505", message: "duplicate key" } };
      this.db.writes++;
      const made = rows.map((p) => {
        this.db.inserts.push({ table: this.table, payload: clone(p) });
        this.db.clock += 1;
        const row = { id: randomUUID(), provider_job_id: null, image_urls: null, error: null, completed_at: null, archived_at: null, character_id: null,
          created_at: new Date(this.db.clock).toISOString(), ...clone(p) };
        t.push(row);
        return row;
      });
      return { data: this.want === "many" ? made.map(clone) : clone(made[0]), error: null };
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      if (this.db.failUpdate(this.table, this.payload as Obj)) return { data: null, error: { message: "stub: the database said no" } };
      if (hit.length) this.db.writes++;
      for (const r of hit) Object.assign(r, clone(this.payload));
      return { data: hit.map(clone), error: null };
    }
    if (this.op === "delete") {
      if (hit.length) this.db.writes++;
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      return { data: hit.map(clone), error: null };
    }
    let out = hit.map(clone);
    if (this.rng) out = out.slice(this.rng[0], this.rng[1] + 1);
    out = out.slice(0, this.lim);
    if (this.want === "many") return { data: out, error: null };
    if (this.want === "single" && out.length !== 1) return { data: null, error: { message: `${out.length} rows` } };
    return { data: out[0] ?? null, error: null };
  }
}
function keyRow(userId: string, id: string, plain: string, provider = "atlas", extra: Obj = {}): Row {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.ATLAS_KEY_SECRET!).digest(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return { id, user_id: userId, provider, extra, name: "Test key", key_last4: plain.slice(-4), active: true, created_at: "2026-09-01T00:00:00Z", deleted_at: null,
    key_ciphertext: `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")}` };
}
const T0 = "2026-10-01T00:00:00Z";
const character = (id: string, name: string, gender: "woman" | "man", settings: Obj = {}) => ({
  id, user_id: UID, name, gender, template_id: null, notes: `${name}'s saved notes`, extra: `${name}'s saved extra`, settings,
  default_outfit_id: null, created_at: T0, updated_at: T0, avatar_url: null,
});
const asset = (id: string, cid: string, role: string, url: string) =>
  ({ id, user_id: UID, character_id: cid, role, url, name: null, width: null, height: null, is_default: true, sort: 0, created_at: T0 });
const freshDb = (withKey = true, withLlmKey = true, withGpuKey = true) => {
  const db = new FakeDb();
  if (withKey) db.tables.provider_keys.push(keyRow(UID, KEY_ID, "stub-key-nodes-1234"));
  if (withLlmKey) db.tables.provider_keys.push(keyRow(UID, OR_KEY_ID, OR_KEY, "openrouter"));
  if (withGpuKey) db.tables.provider_keys.push(keyRow(UID, RP_KEY_ID, RP_KEY, "runpod", { endpoints: { "qwen21-bfs": "goldenendpoint" } }));
  db.tables.characters.push(
    character(CHAR, "Elena", "woman", { resolution: "720p", ratio: "9:16", describe: true }),
    character(CHAR2, "Marco", "man"),
    character(CHAR_NOFACE, "Mia", "woman"),
    character(CHAR_Q, "Vlada", "woman"),
    { ...character("66666666-6666-4666-8666-666666666666", "Not yours", "woman"), user_id: OTHER },
  );
  db.tables.character_assets.push(
    asset(E_FACE, CHAR, "face", charPic(CHAR, "face.png")),
    asset(E_BODY, CHAR, "body", charPic(CHAR, "body.png")),
    asset(E_EXPR, CHAR, "expressions", charPic(CHAR, "expr.png")),
    asset(M_FACE, CHAR2, "face", charPic(CHAR2, "face.png")),
    asset(Q_FACE, CHAR_Q, "face", HEAD),
    asset(Q_BODY, CHAR_Q, "body", BODY),
    asset(Q_EXPR, CHAR_Q, "expressions", EXPRESSIONS),
  );
  db.tables.wardrobe_items.push(
    { id: OUTFIT_Q, user_id: UID, kind: "outfit", folder: "", url: CLOTHING, name: null, width: null, height: null, sort: 0, created_at: T0, labels: {}, tags: [] },
    { id: BACKGROUND, user_id: UID, kind: "background", folder: "", url: `${S}/wardrobe/${UID}/backgrounds/beach.png`, name: "beach", width: null, height: null, sort: 0, created_at: T0, labels: {}, tags: [] },
  );
  return db;
};
const admin = (db: FakeDb) => db as unknown as Any;
const gens = (db: FakeDb) => db.tables.generations as Any[];
const genInserts = (db: FakeDb) => db.inserts.filter((i) => i.table === "generations").map((i) => i.payload as Any);

// ── the modules (after the env and the stubs) ─────────────────────────────────────────────────────────────────
const T = await import("@/lib/workflows/types");
const { registry, getNode, llmFieldProblems } = await import("@/lib/workflows/nodes/index");
const { ANY_FIELD, validateDefinition } = await import("@/lib/workflows/validate");
const { renderTemplate, renderWith, TEMPLATE_RENDERERS } = await import("@/lib/workflows/nodes/template");
const { llmWords, llmMinStartLeftMs, LLM_DEADLINE_MARGIN_MS, LLM_MIN_CALL_MS, NO_LLM_KEY } = await import("@/lib/workflows/nodes/llm");
const { NO_GPU_KEY } = await import("@/lib/workflows/nodes/runpod");
const { KEY_SECRET_MISSING } = await import("@/lib/providerKeyStore");
const { tooLongWords } = await import("@/lib/workflows/nodes/measure");
const { startRunpodJob } = await import("@/lib/workflows/runpodStart");
const { RUNPOD_WORKERS, RUNPOD_BUILDERS, SWAP_SETTLE_TIMEOUT_MS, getRunpodBuilder, swapOutputsOf } = await import("@/lib/workflows/runpodWorkers");
const { ATLAS_TIMEOUT_MS, MODEL_RUN_TIMEOUT_MS } = await import("@/lib/wanSettle");
const { DEFAULT_LLM, estimateLlmUsd, listLlmModels } = await import("@/lib/workflows/llmCatalog");
const { validateInputs } = await import("@/lib/models/validate");
const { wanSizes } = await import("@/lib/wan/compose");
const { prepImageForLlm, probeClip } = await import("@/lib/wan/media");
const { clipTooLong, CLIP_MISSING } = await import("@/lib/wan/request");
const { buildWanJob } = await import("@/lib/workflows/wanJobBuild");
const { ANALYSIS_SCHEMA_NAME, analysisJsonSchema, mergedPrompt } = await import("@/lib/carousel/prompts");
const { READ_EDGE, READ_TEMPERATURE, readPhoto } = await import("@/lib/carousel/read");
const {
  SWAP_CANVAS_MEGAPIXELS, SWAP_PROMPT_MAX_TOKENS, SWAP_PROMPT_MODEL, SWAP_PROMPT_SEED, SWAP_PROMPT_TEMPERATURE, SWAP_REF_MEGAPIXELS,
  composeSystem, preparePicture, writeSwapPrompt,
} = await import("@/lib/swapPrompt");
const { SCHEMA: WAN_SCHEMA, bodyMessageParts, bodySchema, bodySystem, whoMessageParts } = await import("@/lib/wan/analyze");
const { ANALYZE_PROMPT } = await import("@/lib/wan/templates");
const { analyzeOwnClip } = await import("./analyze-clip-ref");
const { BFS_FULLBODY_TEMPLATE } = await import("@/lib/swap/bfsFullbodyTemplate");
const { SWAP_LIMITS, SWAP_DEFAULTS } = await import("@/lib/swapGraph");
const { MAX_SWAP_PROMPT_CHARS, startSwapJob } = await import("@/lib/swapStart");
const { MAX_SWAP_EXTRAS } = await import("@/lib/swapSlots");
const { MODELS } = await import("@/lib/llm-models");
type NodeCtx = import("@/lib/workflows/types").NodeCtx;
type NodeDef = import("@/lib/workflows/types").NodeDef;
type SettledRow = import("@/lib/workflows/types").SettledRow;

const VIA = { token: "tok-golden", tokenName: "Golden agent", at: "2026-10-07T00:00:00.000Z" };
/** a step's context: a fresh run/step, attempt 1, the deterministic generation ids, the stamp */
function ctxFor(db: FakeDb, over: Partial<NodeCtx> & { extra?: Obj } = {}): NodeCtx & { workflowStamp: Obj } {
  const runId = randomUUID();
  const stepKey = over.stepKey ?? "step";
  const stepId = uuidFrom("wf-step", runId, stepKey, "");
  const attempt = over.attempt ?? 1;
  const workflow = { runId, stepId, key: stepKey, attempt };
  const { extra, ...rest } = over;
  return {
    admin: admin(db),
    userId: UID,
    runId,
    stepId,
    stepKey,
    attempt,
    generationId: (i = 0) => uuidFrom("wf-gen", stepId, attempt, i),
    deadlineMs: Date.now() + 280_000,
    extraParams: { via: VIA, workflow, ...(extra ?? {}) } as NodeCtx["extraParams"],
    characterId: null,
    now: () => Date.now(),
    ...rest,
    workflowStamp: workflow,
  };
}
const node = (kind: string): NodeDef => {
  const n = getNode(kind);
  if (!n) throw new Error(`no node ${kind}`);
  return n;
};

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// C. the contract
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const KINDS = ["llm", "template", "measure", "character", "model", "gpu"];
/** RAW (2026-10-07): slice S1 adds the `script` node in the same wave (it runs inside its recipe only) —
 *  here it is only allowed beside the six */
// RL1 (2026-11-30): + `media` (ffmpeg on the worker; the reel recipe's trim / frame / export). MS2 (2026-12-19): + the Voice
// engine's three (VE1 2026-12-12, nodes/voice.ts — `voice`, `lipsync`, `depth`), which run inside their recipes
const OTHER_KINDS = ["script", "media", "voice", "lipsync", "depth"];
const FIELD_KINDS = new Set(["text", "textarea", "integer", "number", "boolean", "select", "slider", "upload", "uploads", "json"]);
const ACCEPTS = new Set(["image", "video", "audio", "any"]);
{
  check("C the registry holds the six raw kinds (no core.* wrapper — RB2) and nothing else (but S1's script)",
    KINDS.every((k) => k in registry) && Object.keys(registry).every((k) => KINDS.includes(k) || OTHER_KINDS.includes(k)), Object.keys(registry));
  check("C getNode: each kind → its NodeDef; unknown / workflow / prototype / the gone core.* keys → null",
    KINDS.every((k) => getNode(k) === registry[k] && registry[k].kind === k) &&
    getNode("workflow") === null && getNode("nope") === null && getNode("__proto__") === null && getNode("constructor") === null &&
    ["core.wan", "core.swap", "core.upscale", "core.carousel"].every((k) => getNode(k) === null));
  check("C the registry is frozen", Object.isFrozen(registry));
  const open = KINDS.filter((k) => registry[k].inputs.some((f) => f.name === ANY_FIELD));
  const anyField = (k: string) => registry[k].inputs.find((f) => f.name === ANY_FIELD);
  check("C open fields (validate.ts ANY_FIELD \"*\"): exactly llm + model, a hidden optional json field; model's outputs open too, nobody else's",
    same(open, ["llm", "model"]) && open.every((k) => anyField(k)!.kind === "json" && anyField(k)!.hidden === true && anyField(k)!.required === false) &&
    same(KINDS.filter((k) => registry[k].outputs.some((o) => o.key === ANY_FIELD)), ["model"]), open);
  const SAMPLES: Record<string, Obj> = {
    llm: { user: "Say hi", temperature: 0.7 },
    template: { renderer: "text", text: "x" },
    measure: { video: own("clip.mp4") },
    character: { characters: [{ characterId: CHAR }] },
    model: { model: "google/nano-banana-2/text-to-image-developer" },
    gpu: { worker: "qwen21-bfs", canvas: own("photo.jpg"), head: charPic(CHAR, "face.png"), body: charPic(CHAR, "body.png"), expressions: charPic(CHAR, "expr.png"), prompt: "p" },
  };
  const REFS: Record<string, Obj> = {
    llm: { user: "$inputs.p", model: "$inputs.model", images: "$inputs.pics" },
    model: { model: "$inputs.m", prompt: "$inputs.p" },
    gpu: { worker: "qwen21-bfs", steps: "$inputs.steps", batch: "$inputs.batch", prompt: "$steps.p.outputs.text" },
  };
  for (const k of KINDS) {
    const n = registry[k];
    const names = n.inputs.map((f) => f.name);
    const bad: string[] = [];
    if (!n.title) bad.push("no title");
    if (new Set(names).size !== names.length) bad.push("duplicate input names");
    for (const f of n.inputs) {
      if (f.name !== ANY_FIELD && !/^[A-Za-z_][\w-]{0,39}$/.test(f.name)) bad.push(`${f.name}: not a key`);
      if (!FIELD_KINDS.has(f.kind)) bad.push(`${f.name}: kind ${f.kind}`);
      if (typeof f.label !== "string" || !f.label || typeof f.description !== "string") bad.push(`${f.name}: label / description`);
      if (typeof f.required !== "boolean") bad.push(`${f.name}: required`);
      if (f.widget !== undefined && !(T.WIDGETS as readonly string[]).includes(f.widget)) bad.push(`${f.name}: widget ${f.widget}`);
      if (f.kind === "select" && !(f.options?.length && f.options.every((o) => (typeof o.value === "string" || typeof o.value === "number") && typeof o.label === "string"))) bad.push(`${f.name}: options`);
      if ((f.kind === "upload" || f.kind === "uploads") && f.accept !== undefined && !ACCEPTS.has(f.accept)) bad.push(`${f.name}: accept`);
      if (f.min !== undefined && f.max !== undefined && !(f.min <= f.max)) bad.push(`${f.name}: min > max`);
      if (f.dependsOn && !f.dependsOn.every((d) => names.includes(d))) bad.push(`${f.name}: dependsOn ${f.dependsOn}`);
    }
    const keys = n.outputs.map((o) => o.key);
    if (!keys.length || new Set(keys).size !== keys.length) bad.push("outputs empty or repeated");
    for (const o of n.outputs) if (!(T.OUTPUT_TYPES as readonly string[]).includes(o.type) || (o.key !== ANY_FIELD && !/^[A-Za-z_][\w-]{0,39}$/.test(o.key))) bad.push(`output ${o.key}: ${o.type}`);
    if (!(n.timeoutS > 0 && n.timeoutS <= n.maxTimeoutS && n.maxTimeoutS <= T.WORKFLOW_LIMITS.maxTimeoutS)) bad.push("timeouts");
    if (n.paid !== (typeof n.onSettle === "function")) bad.push("paid ⇔ onSettle");
    check(`C ${k}: inputs are FieldSpecs (kinds, widgets, options, ranges), outputs typed, timeouts, paid ⇔ onSettle`, !bad.length, bad);

    // the models layer's own reader takes the node's fields: the sample passes, an unknown key is refused
    const pseudo = { id: k, name: k, kind: "image", task: "", endpoint: "generateImage", resultPath: "prediction", fields: n.inputs, price: { category: "fixed_request", label: "", lowestText: "", discount: 1, rows: [] } } as Any;
    const v = validateInputs(pseudo, SAMPLES[k], { userId: UID });
    check(`C ${k}: validateInputs takes the node's fields with a sample`, v.ok, v.ok ? "" : v.errors);
    if (!open.includes(k)) {
      const refusedUnknown = validateInputs(pseudo, { ...SAMPLES[k], definitelyNotAField: 1 }, { userId: UID });
      check(`C ${k}: validateInputs refuses a key the node does not declare`, !refusedUnknown.ok);
    }

    // the estimate: pure (twice the same, no fetch), ≥ 0, a reference → estimated
    const before = fetches;
    const e1 = n.estimate({});
    const e2 = n.estimate({});
    const s1 = n.estimate(SAMPLES[k]);
    const s2 = n.estimate(SAMPLES[k]);
    const okE = (e: Any) => typeof e.usd === "number" && Number.isFinite(e.usd) && e.usd >= 0 && ["key", "app", "none"].includes(e.paidBy) && typeof e.text === "string" && typeof e.estimated === "boolean";
    check(`C ${k}: estimate pure (twice the same, no fetch), usd ≥ 0, paidBy known`, same(e1, e2) && same(s1, s2) && okE(e1) && okE(s1) && fetches === before, { e1, s1 });
    if (REFS[k]) {
      const r = n.estimate(REFS[k]);
      check(`C ${k}: a reference in the fields → estimated, still ≥ 0`, r.estimated && okE(r), r);
    }
    check(`C ${k}: who pays — paid nodes key/app, instant ones the user's key (llm — PK1) or none`,
      n.paid ? s1.paidBy !== "none" : k === "llm" ? s1.paidBy === "key" : s1.paidBy === "none" && s1.usd === 0, s1);
  }
  // the providers are never named in a node's words
  const words = JSON.stringify(Object.values(registry).map((n) => ({ t: n.title, d: n.description, i: n.inputs, o: n.outputs, e: n.estimate({}) })));
  check("C no node's title / description / fields / outputs / estimate names the provider, the LLM provider or the GPU host",
    !/atlas|openrouter|runpod/i.test(words), words.match(/.{40}(atlas|openrouter|runpod).{40}/i)?.[0]);
  check("C the GPU worker's kind is \"gpu\" (never the host's name), titled \"GPU worker\"", registry.gpu?.title === "GPU worker" && getNode("runpod") === null);
  const WAN = "alibaba/wan-3.0-prime/reference-to-video";
  const mw = (w: Obj) => node("model").estimate({ model: WAN, ...w });
  check("C estimates: model Wan 3.0 720p × 5 s = estWanUsd (the catalog's tier = the app's); the budget's stand-ins price fields an earlier step will give (RB2)",
    mw({ resolution: "720p", duration: 5 }).usd === 0.63 && mw({ resolution: "$steps.s.outputs.r", duration: "$steps.s.outputs.d", budget: { resolution: "720p", duration: 5 } }).usd === 0.63 &&
    mw({ resolution: "720p", duration: 5, budget: { duration: 14 } }).usd === 0.63 && mw({ resolution: "$steps.s.outputs.r", duration: "$steps.s.outputs.d" }).usd === mw({}).usd && mw({}).usd !== 0.63,
    [mw({ resolution: "720p", duration: 5 }), mw({ resolution: "$steps.s.outputs.r", duration: "$steps.s.outputs.d", budget: { resolution: "720p", duration: 5 } })]);
  const up = (w: Obj) => node("model").estimate({ model: "byteplus/video/upscaler", video_url: "$inputs.v", resolution: "1080p", ...w });
  // VG1 (2026-12-30): the list now has a tier per resolution and frame rate — the 1080p one asked for here, by its settings
  const upRows = (await import("@/lib/models/catalog")).getCatalogEntry("byteplus/video/upscaler")!.price.rows;
  const upRate = (upRows.find((r) => String(r.quoteDefaults?.resolution).toLowerCase() === "1080p") ?? upRows[0]).usd;
  check("C estimates: a model priced by its input clip's length — budget.inputSeconds (the Upscale's 60 s) × the catalog's per second",
    up({ budget: { inputSeconds: 60 } }).usd === Math.round(60 * upRate * 1e6) / 1e6 && up({}).usd < up({ budget: { inputSeconds: 60 } }).usd, [up({ budget: { inputSeconds: 60 } }), up({})]);
  check("C estimates: llm = estimateLlmUsd's token rule on what the call sends (RAW: no named call's flat figure any more)",
    node("llm").estimate({ user: "x".repeat(400), max_tokens: 100 }).usd === estimateLlmUsd(DEFAULT_LLM, { promptChars: 400, maxTokens: 100 }).usd);
  // EB's validator on this registry: the open fields pass, a closed node's stray key does not, a model's per-kind output reads
  const def = (steps: Obj[], outputs: Obj[] = []) => ({ name: "t", version: 1, inputs: [{ key: "angle", type: "text" }, { key: "clip", type: "video" }], steps, outputs });
  const v1 = validateDefinition(def([
    { key: "hook", kind: "llm", with: { user: "Write for {{angle}}", angle: "$inputs.angle", response_format: { type: "json_schema", json_schema: { name: "hook", schema: { type: "object" } } } } },
    { key: "pic", kind: "model", with: { model: "google/nano-banana-2/text-to-image-developer", prompt: "$steps.hook.outputs.json.notes", aspect_ratio: "9:16" } },
    { key: "len", kind: "measure", with: { video: "$inputs.clip", maxSeconds: 14 } },
  ], [{ key: "image", from: "$steps.pic.outputs.image" }, { key: "seconds", from: "$steps.len.outputs.seconds" }]), registry);
  check("C validate.ts on the registry: llm {{key}} values + a model's own fields + its per-kind output pass", v1.ok, v1.ok ? "" : v1.errors);
  const v2 = validateDefinition(def([{ key: "len", kind: "measure", with: { video: "$inputs.clip", angle: "$inputs.angle" } }]), registry);
  check("C validate.ts on the registry: a stray key on a closed node is refused", !v2.ok && v2.errors.some((e) => e.path === "steps[0].with.angle"), v2.ok ? "" : v2.errors);
  const v3 = validateDefinition(def([{ key: "a", kind: "llm", with: { video: "$inputs.angle", user: "x" } }]), registry);
  check("C validate.ts on the registry: a text input into the llm's clip field is a type error", !v3.ok, v3.ok ? "" : v3.errors);
  // minStartLeftMs (types.ts): llm only, a function of the resolved fields
  const msl = registry.llm.minStartLeftMs;
  const mslOf = (w: Obj) => (typeof msl === "function" ? msl(w) : msl);
  check("C minStartLeftMs: llm — 45 s with a clip among its files (= the paid rule, so wait_for_run can start it), else 15 s (RAW); model its own (MF — the files it sends); the other kinds none",
    typeof msl === "function" && mslOf({ user: "x", video: own("clip.mp4") }) === 45_000 && mslOf({ parts: [{ text: "x" }, { file: own("clip.mp4") }] }) === 45_000 &&
    mslOf({ user: "x" }) === 15_000 && mslOf({ user: "x", images: [own("photo.jpg")] }) === 15_000 && mslOf({ user: "x", video: null }) === 15_000 &&
    typeof registry.model.minStartLeftMs === "function" &&
    KINDS.filter((k) => k !== "llm" && k !== "model").every((k) => registry[k].minStartLeftMs === undefined));
  // the paid steps wait as long as their rows may: the cores' own settle limits
  const swapSettleSrc = readFileSync(join(ROOT, "src/lib/swapSettle.ts"), "utf8");
  const swapLimit = /const TIMEOUT_MS = (\d+) \* (\d+) \* (\d+);/.exec(swapSettleSrc);
  check("C SWAP_SETTLE_TIMEOUT_MS = swapSettle's own TIMEOUT_MS (read from its source)",
    !!swapLimit && Number(swapLimit[1]) * Number(swapLimit[2]) * Number(swapLimit[3]) === SWAP_SETTLE_TIMEOUT_MS && SWAP_SETTLE_TIMEOUT_MS === 90 * 60_000, swapLimit?.[0]);
  const tos = Object.fromEntries(KINDS.map((k) => [k, [registry[k].timeoutS, registry[k].maxTimeoutS]]));
  check("C the paid steps' timeoutS = their rows' settle limits: gpu 5 400 (swapSettle), model 5 400 (MODEL_RUN_TIMEOUT_MS)",
    registry.gpu.timeoutS * 1000 === SWAP_SETTLE_TIMEOUT_MS && registry.model.timeoutS * 1000 === MODEL_RUN_TIMEOUT_MS &&
    ATLAS_TIMEOUT_MS === 2_700_000 && MODEL_RUN_TIMEOUT_MS === 5_400_000 &&
    KINDS.every((k) => registry[k].timeoutS <= registry[k].maxTimeoutS && registry[k].maxTimeoutS <= T.WORKFLOW_LIMITS.maxTimeoutS), tos);
  check("C runpod.json: the qwen21-bfs worker's timeoutS = swapSettle's limit, its ceiling + 600 s",
    RUNPOD_WORKERS["qwen21-bfs"].timeoutS * 1000 === SWAP_SETTLE_TIMEOUT_MS && RUNPOD_WORKERS["qwen21-bfs"].maxTimeoutS === SWAP_SETTLE_TIMEOUT_MS / 1000 + 600);
  // the ceilings: the core's limit + 600 s at least (a step never times out in the tick before its row's own settle
  // fails it in the row's words), exactly that where it was at the limit; the built-ins' timeouts fit under them
  const ceil = (k: string) => registry[k].maxTimeoutS;
  check("C the ceilings: gpu / model 6 000 (the limit + 600 s: a row's own settle fails it first, in its words)",
    ceil("gpu") === SWAP_SETTLE_TIMEOUT_MS / 1000 + 600 && ceil("model") === MODEL_RUN_TIMEOUT_MS / 1000 + 600 &&
    ["gpu", "model"].every((k) => ceil(k) >= registry[k].timeoutS + 600), tos);
  check("C the built-ins' paid timeouts (5 400 each: the model runs, the swap) fit under the ceilings", 5400 <= ceil("model") && 5400 <= ceil("gpu"));
  check("C estimates: a Nano Banana 2 edit slide = $0.028 (1K, no web search — the carousel's figure)",
    node("model").estimate({ model: "google/nano-banana-2/edit-developer", prompt: "$item.prompt", images: "$item.images", resolution: "1k", enable_web_search: false }).usd === 0.028);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// R. runpod.json
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
{
  const entries = Object.entries(RUNPOD_WORKERS);
  check("R runpod.json lists qwen21-bfs first", entries[0]?.[0] === "qwen21-bfs");
  for (const [id, w] of entries) {
    const bad: string[] = [];
    if (w.id !== id) bad.push("id ≠ key");
    if (!getRunpodBuilder(w) || !(w.builder in RUNPOD_BUILDERS)) bad.push(`no builder ${w.builder}`);
    // PK1 D: the endpoint id is the USER's (their RunPod key's extra.endpoints[<worker>]) — none in the catalog
    if ("endpointEnv" in w || /endpoint/i.test(Object.keys(w).join(","))) bad.push("an endpoint field in the catalog");
    for (const [k, lim] of Object.entries(w.limits)) {
      if (typeof lim === "number") continue;
      const f = w.inputs.find((x) => x.name === k);
      if (!f || f.min !== lim.min || f.max !== lim.max) bad.push(`range ${k} ≠ its input's`);
    }
    if (!w.outputs.length) bad.push("no outputs");
    check(`R ${id}: a builder, no endpoint in the catalog (PK1: the user's), its inputs' ranges = its limits`, !bad.length, bad);
  }
  const q = RUNPOD_WORKERS["qwen21-bfs"];
  const f = (n: string) => q.inputs.find((x) => x.name === n)!;
  check("R qwen21-bfs: the limits ARE SWAP_LIMITS", deq(q.limits, SWAP_LIMITS), q.limits);
  check("R qwen21-bfs: batch / steps / lutStrength / megapixels ranges = SWAP_LIMITS",
    f("batch").min === SWAP_LIMITS.batch.min && f("batch").max === SWAP_LIMITS.batch.max &&
    f("steps").min === SWAP_LIMITS.steps.min && f("steps").max === SWAP_LIMITS.steps.max &&
    f("lutStrength").min === SWAP_LIMITS.lutStrength.min && f("lutStrength").max === SWAP_LIMITS.lutStrength.max &&
    f("megapixels").min === SWAP_LIMITS.megapixels.min && f("megapixels").max === SWAP_LIMITS.megapixels.max);
  check("R qwen21-bfs: extras ≤ MAX_SWAP_EXTRAS (clothing + 5 = SWAP_LIMITS.extraRefs), prompt ≤ 20 000",
    f("extras").maxItems === MAX_SWAP_EXTRAS && MAX_SWAP_EXTRAS + 1 === SWAP_LIMITS.extraRefs && f("prompt").maxLength === MAX_SWAP_PROMPT_CHARS);
  check("R qwen21-bfs: the defaults are the template's (SWAP_DEFAULTS); megapixels has none (absent = the template's, as startSwapJob)",
    f("batch").default === SWAP_DEFAULTS.batch && f("steps").default === SWAP_DEFAULTS.steps && f("lutStrength").default === SWAP_DEFAULTS.lutStrength && f("megapixels").default === undefined);
  check("R qwen21-bfs: the inputs in <imageN> order (AR1: body / expressions optional, the head required; EX1: AR1's solo / full inputs gone — her sheets ride in extras) + the run's fields",
    same(q.inputs.map((x) => x.name), ["canvas", "head", "body", "expressions", "clothing", "extras", "prompt", "seed", "batch", "steps", "lutStrength", "megapixels"]) &&
    same(q.inputs.slice(0, 4).map((x) => x.required), [true, true, false, false]));
  check("R qwen21-bfs: model / mode / folder = the swap row's", q.model === "qwen21-bfs" && q.mode === "swap" && q.folder === "swaps");
  const est = RUNPOD_BUILDERS["qwen21-bfs"].estimate({ steps: 40, batch: 2 });
  check("R qwen21-bfs: the estimate = estSwapUsd", est === 0.086, est);
  // AR1 (2026-10-24): the references are a choice — the face required (Qwen's sentence), the rest when given, in order
  {
    const { SWAP_NO_FACE } = await import("@/lib/swapGraph");
    const SB = "https://storage.realstagram.ai/characters/u/c/refs/";
    const base = { canvas: "https://storage.realstagram.ai/generations/u/c.png", prompt: "p", seed: 1 };
    const build = (v: Record<string, unknown>) => RUNPOD_BUILDERS["qwen21-bfs"].build({ ...base, ...v });
    const noFace = build({ body: SB + "b.png" });
    // EX1: her full sheet is an extra now — it rides in `extras`, after the clothing
    const built = build({ head: SB + "h.png", expressions: SB + "e.png", clothing: SB + "o.png", extras: [SB + "f.png"] });
    const wf = built.ok ? (built.built.workflow as Record<string, { inputs: Record<string, unknown> }>) : null;
    const refs = built.ok ? (built.built.params({}).swap as { refs: Record<string, unknown> }).refs : null;
    const many = build({ head: SB + "h.png", body: SB + "b.png", expressions: SB + "e.png", clothing: SB + "o.png", extras: [1, 2, 3, 4, 5, 6].map((i) => `${SB}x${i}.png`) });
    const got = [!noFace.ok && noFace.error, !!wf && !("601" in wf) && Object.keys(wf["496"].inputs).filter((k) => k.startsWith("images.")).length, refs, !many.ok && many.error];
    check("R AR1 / EX1 qwen21-bfs: no face → Qwen's sentence; head + expressions + clothing + her full-sheet extra → the graph numbers them 1..5 (no body: 601 gone), params.swap.refs keeps what went; six extras refused in words",
      same(got, [SWAP_NO_FACE, 5, { head: SB + "h.png", expressions: SB + "e.png", clothing: SB + "o.png", extras: [SB + "f.png"] }, "At most 5 extra pictures."]), got);
  }
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// T. template — plain text with {{key}} blanks (RAW, 2026-10-07: the named renderers are gone)
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
{
  const Tn = node("template");
  const txt = renderWith({ renderer: "text", text: "Hi {{name}}, {{ obj.a }} / {{list.1}} / {{ angle }} / [{{empty}}] / {{n}}", name: "Ana", obj: { a: "deep" }, list: ["x", "y"], vars: { angle: "gym" }, empty: null, n: 3 });
  check("T text: {{key}} from the step's fields, dotted paths, list indexes, vars, null → \"\", numbers as JSON",
    txt.ok && (txt.outputs as Any).text === "Hi Ana, deep / y / gym / [] / 3", txt);
  const noRenderer = renderWith({ text: "{{a}}!", vars: { a: "yes" } });
  check("T the renderer may be left out — \"text\" is the only one", noRenderer.ok && (noRenderer.outputs as Any).text === "yes!" && same(TEMPLATE_RENDERERS, ["text"]), noRenderer);
  const typo = renderWith({ renderer: "text", text: "{{angel}} and {{angel}}", angle: "x" });
  check("T text: a key the step lacks → refused, named once", !typo.ok && typo.error.includes("{{angel}}") && typo.error.split("{{angel}}").length === 2, typo);
  check("T renderTemplate leaves single braces and non-keys alone", same(renderTemplate("{a} {{ 1x }} {{}}", {}), { ok: true, text: "{a} {{ 1x }} {{}}" }));
  const viaNode = (await Tn.start(ctxFor(freshDb()), { renderer: "text", text: "{{x}} y", vars: { x: "1" } })) as Any;
  check("T through the node's start: { text } and nothing else", viaNode.ok && same(viaNode.outputs, { text: "1 y" }), viaNode);
  // the named renderers are gone: words, a 400, and the validator / the models layer's reader refuse what they took
  const GONE = ["wan.compose", "wan.merge_analysis", "wan.settings", "carousel.pose", "carousel.slide_prompt", "swap.system_prompt", "swap.final_prompt"];
  const goneR = GONE.map((r) => renderWith({ renderer: r, text: "x" }));
  check("T the named renderers are gone: each → refused in words (\"a template only fills text now … a script step\")",
    goneR.every((r, i) => !r.ok && r.error.startsWith(`No renderer "${GONE[i]}"`) && /the named renderers are gone/.test(r.error) && /script step/.test(r.error)), goneR);
  const gone400 = (await Tn.start(ctxFor(freshDb()), { renderer: "wan.compose", job: {} })) as Any;
  check("T the node answers renderer \"wan.compose\" with a 400 in those words", !gone400.ok && gone400.status === 400 && /^No renderer "wan\.compose"/.test(gone400.error), gone400);
  const pseudo = { id: "template", name: "template", kind: "image", task: "", endpoint: "generateImage", resultPath: "prediction", fields: Tn.inputs, price: { category: "fixed_request", label: "", lowestText: "", discount: 1, rows: [] } } as Any;
  const vi = validateInputs(pseudo, { renderer: "wan.compose", text: "x" }, { userId: UID });
  check("T validateInputs (validate.ts rule 12's reader): renderer \"wan.compose\" is not one of the options", !vi.ok, vi);
  const vdef = validateDefinition({ name: "t", version: 1, inputs: [{ key: "job", type: "json" }], steps: [{ key: "c", kind: "template", with: { renderer: "wan.compose", job: "$inputs.job" } }], outputs: [] }, registry);
  check("T validate.ts: a step written for wan.compose → `job` is not a field and `text` is missing",
    !vdef.ok && vdef.errors.some((e) => e.path === "steps[0].with.job") && vdef.errors.some((e) => /text/.test(`${e.path} ${e.message}`)), vdef.ok ? "" : vdef.errors);
  check("T the template's fields: renderer (optional, \"text\" its only option), text (required), vars; one output: text",
    same(Tn.inputs.map((f) => f.name), ["renderer", "text", "vars"]) && Tn.inputs[0].required === false && Tn.inputs[0].default === "text" && same(Tn.inputs[0].options?.map((o) => o.value), ["text"]) &&
    Tn.inputs[1].required === true && same(Tn.outputs.map((o) => o.key), ["text"]), Tn.inputs.map((f) => f.name));
  const tplSrc = readFileSync(join(ROOT, "src/lib/workflows/nodes/template.ts"), "utf8");
  check("T template.ts imports none of the wan / carousel / swap code (the renderers' code is gone) and never wan/render.ts",
    !/from\s+["']@\/lib\/(wan|carousel|swap)/.test(tplSrc) && !/from\s+["']@\/lib\/wan\/render["']/.test(tplSrc));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// M. measure — real ffmpeg
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
{
  const m = node("measure");
  const direct = await probeClip(CLIP_PATH);
  const r = (await m.start(ctxFor(freshDb()), { video: own("clip.mp4") })) as Any;
  check("M a 2 s clip: seconds / width / height / fps = probeClip's (fps 10 — the glue of 2026-10-07 reads it from ffmpeg)",
    r.ok && r.outputs.seconds === direct.seconds && r.outputs.width === direct.width && r.outputs.height === direct.height && r.outputs.fps === direct.fps && direct.fps === 10 &&
    Math.abs(direct.seconds - 2) < 0.05 && direct.width === 64 && direct.height === 114, { r, direct });
  const long = (await m.start(ctxFor(freshDb()), { video: own("long.mp4"), maxSeconds: 14 })) as Any;
  check("M a 15 s clip at 14 s → clipTooLong's words, verbatim", !long.ok && long.status === 400 && long.error === clipTooLong(15) && tooLongWords(15, 14) === clipTooLong(15), long);
  const cap = (await m.start(ctxFor(freshDb()), { video: own("clip.mp4"), maxSeconds: 1 })) as Any;
  check("M another cap → the same shape of words", !cap.ok && cap.error === "The clip is 2.0 s. This step takes at most 1 s — trim it first.", cap);
  const okCap = (await m.start(ctxFor(freshDb()), { video: own("clip.mp4"), maxSeconds: 60 })) as Any;
  check("M under the cap → measured", okCap.ok);
  const theirs = (await m.start(ctxFor(freshDb()), { video: `${S}/uploads/${OTHER}/clip.mp4` })) as Any;
  const foreign = (await m.start(ctxFor(freshDb()), { video: "https://evil.example/clip.mp4" })) as Any;
  const empty = (await m.start(ctxFor(freshDb()), {})) as Any;
  check("M another user's file / a foreign URL / none → refused before any fetch",
    !theirs.ok && !foreign.ok && theirs.status === 400 && /own files/.test(theirs.error) && !empty.ok && empty.error === CLIP_MISSING);
  const pic = (await m.start(ctxFor(freshDb()), { video: own("photo.jpg") })) as Any;
  check("M a picture → probeClip's words (400)", !pic.ok && pic.status === 400 && /MP4, MOV or WebM/.test(pic.error), pic);
  // OF1 (2026-11-05): ctx.ownerIds = the run's account's owner-id set (a clip moved into the team keeps its former account's id)
  const moved = (await m.start(ctxFor(freshDb(), { ownerIds: [UID, OTHER] }), { video: `${S}/uploads/${OTHER}/clip.mp4` })) as Any;
  const narrow = (await m.start(ctxFor(freshDb(), { ownerIds: [UID] }), { video: `${S}/uploads/${OTHER}/clip.mp4` })) as Any;
  const none = (await m.start(ctxFor(freshDb(), { ownerIds: [] }), { video: own("clip.mp4") })) as Any;
  check("M OF1 ctx.ownerIds: a set member's clip is measured; the account alone refuses it; an EMPTY set refuses even the account's own (a wiring bug shows)",
    moved.ok && Math.abs(moved.outputs.seconds - 2) < 0.05 && !narrow.ok && /own files/.test(narrow.error) && !none.ok && /own files/.test(none.error), { moved, narrow, none });
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// L. llm — RAW: the step's fields ARE the request (the chat stub records every body as sent)
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const userParts = (body: Obj): Any[] => {
  const u = (body.messages as Any[]).find((m) => m.role === "user");
  return Array.isArray(u.content) ? u.content : [{ type: "text", text: u.content }];
};
/** a data URL's payload, decoded */
const decoded = (dataUrl: string) => Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
{
  const L = node("llm");
  const msl = (w: Obj) => llmMinStartLeftMs(w);
  check("L the node: titled \"LLM\"; the base fields in the contract's order; no gone field (recipe and its fields, output, schema, prompt)",
    L.title === "LLM" && !/prompt enhance/i.test(JSON.stringify({ t: L.title, d: L.description, i: L.inputs, o: L.outputs })) &&
    same(L.inputs.map((f) => f.name), ["model", "system", "user", "images", "video", "audio", "parts", "maxSeconds", "temperature", "max_tokens", "seed", "reasoning", "response_format", "usdOnRow", "vars", ANY_FIELD]) &&
    same(L.outputs.map((o) => o.key), ["text", "json", "usd", "model", "tokens", "request", "response"]) &&
    L.inputs.find((f) => f.name === "temperature")?.default === 0.7, L.inputs.map((f) => f.name));
  check("L llm.ts no longer imports the three app calls (analyzeOwnClip / writeSwapPrompt / readPhoto stay in code for the old bars)",
    !/import[^;]*\b(analyzeOwnClip|writeSwapPrompt|readPhoto)\b/.test(readFileSync(join(ROOT, "src/lib/workflows/nodes/llm.ts"), "utf8")));

  // ── text: system + user rendered, the answer as it came; `request` = the recorded body; `response` = the raw answer ──
  reset();
  orAnswer = orText("Hello there");
  let r = (await L.start(ctxFor(freshDb()), { system: "You are {{who}}.", user: "Say {{word}} in {{ vars.lang }}", who: "terse", word: "hi", vars: { lang: "French" } })) as Any;
  const b = orCalls[0] as Any;
  check("L text: one call on the default model, the system + the rendered user text (a plain string: no file), the answer as it came, usd, tokens, model",
    r.ok && orCalls.length === 1 && b.model === DEFAULT_LLM && b.messages[0].role === "system" && b.messages[0].content === "You are terse." &&
    b.messages[1].content === "Say hi in French" && !("response_format" in b) && !("reasoning" in b) &&
    r.outputs.text === "Hello there" && r.outputs.json === null && r.outputs.usd === 0 && r.usd === 0.0012 && same(r.outputs.tokens, { in: 12, out: 5 }) && r.outputs.model === "google/gemini-3.8-flash", { r, b });
  check("L request (no file): the recorded body itself, key for key in the transport's order; temperature absent → 0.7 in the body AND the request; usage { include: true } as sent",
    same(r.outputs?.request, b) && same(Object.keys(b), ["model", "messages", "temperature", "usage"]) && b.temperature === 0.7 && r.outputs.request.temperature === 0.7 &&
    same(r.outputs.request.usage, { include: true }), r.outputs?.request);
  check("L response: { content, finish_reason, model, usage { prompt_tokens, completion_tokens, cost } } — the answer as it came",
    same(r.outputs?.response, { content: "Hello there", finish_reason: "stop", model: "google/gemini-3.8-flash", usage: { prompt_tokens: 12, completion_tokens: 5, cost: 0.0012 } }), r.outputs?.response);
  reset();
  orAnswer = orText("Hello there");
  const onRow = (await L.start(ctxFor(freshDb()), { user: "x", usdOnRow: true })) as Any;
  const offRow = (await L.start(ctxFor(freshDb()), { user: "x", usdOnRow: false })) as Any;
  check("L usdOnRow: on → the cost only in outputs.usd (the step's usd 0: the paid row carries it); off → the step carries it and outputs.usd is 0 (wired into a row it could never count twice — RB1 / RB2)",
    onRow.ok && onRow.usd === 0 && onRow.outputs.usd === 0.0012 && offRow.ok && offRow.usd === 0.0012 && offRow.outputs.usd === 0, { onRow, offRow });
  check("L usdOnRow is declared: boolean, default false, advanced", (() => {
    const f = L.inputs.find((x) => x.name === "usdOnRow");
    return !!f && f.kind === "boolean" && f.default === false && f.advanced === true && f.label === "cost stamped on the paid row";
  })());
  reset();
  orAnswer = orText("ok");
  const sampled = (await L.start(ctxFor(freshDb()), { user: "p", temperature: 0.3, seed: 5, max_tokens: 77, reasoning: true })) as Any;
  const sb = orCalls[0] as Any;
  check("L temperature / max_tokens / seed / reasoning: the request's own fields in the transport's order — reasoning true → { enabled: true }; the request = the body",
    sampled.ok && sb.temperature === 0.3 && sb.seed === 5 && sb.max_tokens === 77 && same(sb.reasoning, { enabled: true }) &&
    same(Object.keys(sb), ["model", "messages", "temperature", "usage", "max_tokens", "reasoning", "seed"]) && same(sampled.outputs.request, sb), sb);
  reset();
  orAnswer = orText("ok");
  const noThink = (await L.start(ctxFor(freshDb()), { user: "p", reasoning: false, temperature: 0 })) as Any;
  check("L reasoning false → no reasoning field; temperature 0 is sent as 0", noThink.ok && !("reasoning" in (orCalls[0] as Any)) && (orCalls[0] as Any).temperature === 0);

  // ── response_format: the request field byte for byte; json parsed; text the raw answer ──
  const schema = { type: "object", additionalProperties: false, required: ["hook", "notes"], properties: { hook: { type: "string" }, notes: { type: "string" } } };
  const RF = { type: "json_schema", json_schema: { name: "brief", strict: true, schema } };
  const RAW = "```json\n{ \"hook\": \"Morning gym\",\n  \"notes\": \"She lifts.\" }\n```";
  reset();
  orAnswer = orText(RAW, 0.002);
  r = (await L.start(ctxFor(freshDb()), { user: "Write the brief for {{angle}}", angle: "gym", response_format: RF })) as Any;
  const jb = orCalls[0] as Any;
  check("L response_format: the body's field is BYTE FOR BYTE the step's (strict true); json parsed; text = the raw answer (the fence and the spacing kept)",
    r.ok && JSON.stringify(jb.response_format) === JSON.stringify(RF) && same(r.outputs.json, { hook: "Morning gym", notes: "She lifts." }) &&
    r.outputs.text === RAW && r.outputs.response.content === RAW && JSON.stringify(r.outputs.request.response_format) === JSON.stringify(RF), { r, rf: jb?.response_format });
  reset();
  orAnswer = orText("{\"hook\":\"a\",\"notes\":\"b\"}");
  const noStrict = { type: "json_schema", json_schema: { name: "brief", schema } };
  r = (await L.start(ctxFor(freshDb()), { user: "x", response_format: noStrict })) as Any;
  check("L response_format without `strict` → strict true in the request (strict absent = true)",
    r.ok && same((orCalls[0] as Any).response_format, RF), (orCalls[0] as Any)?.response_format);
  reset();
  orAnswer = orText("not JSON at all");
  r = (await L.start(ctxFor(freshDb()), { user: "x", response_format: RF })) as Any;
  check("L response_format and an answer that is not JSON → transient, retried ONCE, then failed (\"did not answer with JSON\")",
    !r.ok && r.transient === true && r.status === 502 && /did not answer with JSON/.test(r.error) && orCalls.length === 2, { r, n: orCalls.length });
  reset();
  orAnswer = orText("```json\n{\"a\": 1}\n```");
  r = (await L.start(ctxFor(freshDb()), { user: "x" })) as Any;
  check("L no response_format: json = the answer parsed when it is JSON (the fence taken off), text the raw answer; nothing asked of the model",
    r.ok && same(r.outputs.json, { a: 1 }) && r.outputs.text === "```json\n{\"a\": 1}\n```" && !("response_format" in orCalls[0]), r);

  // ── `user` + files: [the text, the pictures, the clip]; the request shows each file in its place ──
  reset();
  orAnswer = orText("Two pictures and a clip");
  r = (await L.start(ctxFor(freshDb()), { user: "Look", images: [charPic(CHAR, "face.png"), own("photo.jpg")], video: own("clip.mp4") })) as Any;
  const sent = orCalls[0] as Any;
  const parts = sent ? userParts(sent) : [];
  const want1 = await prepImageForLlm(charPic(CHAR, "face.png"), { what: "Picture 1" });
  const want2 = await prepImageForLlm(own("photo.jpg"), { what: "Picture 2" });
  check("L user + 2 pictures + a clip: [the text, picture 1, picture 2, the clip] — the pictures = prepImageForLlm's JPEGs, the clip the file as it is (an MP4 under 8 MB)",
    r.ok && same(parts.map((p: Any) => p.type), ["text", "image_url", "image_url", "video_url"]) && parts[0].text === "Look" &&
    parts[1].image_url.url === want1 && parts[2].image_url.url === want2 && parts[3].video_url.url === `data:video/mp4;base64,${CLIP.toString("base64")}`, parts.map((p: Any) => p.type));
  const req = r.outputs?.request as Any;
  const rc = req?.messages?.[0]?.content ?? [];
  check("L request with files: the recorded body, each data URL replaced in its place by { type, file, bytes (= the data's decoded size), mime, width / height (a picture), seconds (the clip) }",
    !!req && same({ ...req, messages: null }, { ...sent, messages: null }) && req.messages.length === 1 && req.messages[0].role === "user" && same(rc[0], parts[0]) &&
    same(rc[1], { type: "image_url", file: charPic(CHAR, "face.png"), bytes: decoded(want1).length, mime: "image/jpeg", width: 64, height: 64 }) &&
    same(rc[2], { type: "image_url", file: own("photo.jpg"), bytes: decoded(want2).length, mime: "image/jpeg", width: 768, height: 1024 }) &&
    rc[3]?.type === "video_url" && rc[3].file === own("clip.mp4") && rc[3].bytes === CLIP.length && rc[3].mime === "video/mp4" && Math.abs(rc[3].seconds - 2) < 0.05 &&
    same(Object.keys(rc[3]), ["type", "file", "bytes", "mime", "seconds"]) && !/data:|base64/.test(JSON.stringify(req)), { req: req && { ...req, messages: rc } });
  check("L the request for 8 KB of media stays small (no file bytes in the step's outputs)", JSON.stringify(req ?? {}).length < 2_000, JSON.stringify(req ?? {}).length);

  // ── parts: interleaved text and files, each file's prep by its entry ──
  reset();
  orAnswer = orText("ok");
  const P = [{ text: "First the photo:" }, { file: own("photo.jpg"), image: { edge: 1536 } }, { text: "Then the clip:" }, { file: own("clip.mp4") }, { text: "{{angle}} — sent as written" }];
  r = (await L.start(ctxFor(freshDb()), { system: "S", parts: P })) as Any;
  const pp = orCalls.length ? userParts(orCalls[0]) : [];
  const e1536 = await prepImageForLlm(own("photo.jpg"), { edge: 1536 });
  check("L parts [text, picture (edge 1536), text, clip, text] → the body's content in THAT order; the picture = prepImageForLlm(url, { edge: 1536 }), the clip = the file; the texts as written ({{…}} not filled, no value needed)",
    r.ok && same(pp.map((p: Any) => p.type), ["text", "image_url", "text", "video_url", "text"]) && pp[0].text === "First the photo:" && pp[1].image_url.url === e1536 &&
    pp[2].text === "Then the clip:" && pp[3].video_url.url === `data:video/mp4;base64,${CLIP.toString("base64")}` && pp[4].text === "{{angle}} — sent as written", pp.map((p: Any) => p.type));
  const prc = (r.outputs?.request as Any)?.messages?.[1]?.content ?? [];
  check("L parts' request: the edge took effect (the 900 × 1200 photo sent at 900 × 1200, not 768 × 1024); the clip measured",
    prc[1]?.width === 900 && prc[1]?.height === 1200 && prc[1]?.bytes === decoded(e1536).length && prc[3]?.type === "video_url" && Math.abs(prc[3].seconds - 2) < 0.05, prc);
  reset();
  orAnswer = orText("ok");
  r = (await L.start(ctxFor(freshDb()), { parts: [{ text: "<image1>" }, { file: own("photo.jpg"), image: { megapixels: 1.0, format: "png" } }, { text: "go" }] })) as Any;
  const png1 = await preparePicture(PHOTO, 1.0);
  const pv = (r.outputs?.request as Any)?.messages?.[0]?.content?.[1];
  check("L parts: image { megapixels: 1.0, format: \"png\" } → preparePicture(bytes, 1.0).dataUrl — the swap writer's PNG; its size and type in the request",
    r.ok && userParts(orCalls[0])[1].image_url.url === png1.dataUrl && same(pv, { type: "image_url", file: own("photo.jpg"), bytes: decoded(png1.dataUrl).length, mime: "image/png", width: png1.width, height: png1.height }), pv);
  reset();
  orAnswer = orText("ok");
  r = (await L.start(ctxFor(freshDb()), { parts: [{ file: own("photo.jpg"), image: { format: "png" } }] })) as Any;
  check("L parts: format \"png\" without megapixels → 1.0 MP (the swap writer's reference size)", r.ok && userParts(orCalls[0])[0].image_url.url === png1.dataUrl);
  reset();
  orAnswer = orText("ok");
  r = (await L.start(ctxFor(freshDb()), { parts: [{ text: "only text" }] })) as Any;
  check("L parts with text only → a list of one text part (parts are always a list)", r.ok && same((orCalls[0] as Any).messages[0].content, [{ type: "text", text: "only text" }]), (orCalls[0] as Any)?.messages);

  // ── parts can say today's calls BYTE FOR BYTE: the swap writer, the carousel reader, the Wan who's-who + body sizes ──
  const db = freshDb();
  const writer = "she is wearing the outfit from <image5>, standing.";
  const pics = [own("photo.jpg"), charPic(CHAR, "face.png"), charPic(CHAR, "body.png"), charPic(CHAR, "expr.png")];
  const task = "body swap, pale skin";
  reset();
  orAnswer = orText(writer, 0.0066);
  const ws = await writeSwapPrompt({ key: OR_KEY, imageUrls: pics, task });
  const swapBody = JSON.stringify(orCalls[0]);
  reset();
  orAnswer = orText(writer, 0.0066);
  const swapParts = [
    ...pics.flatMap((u, i) => [{ text: `<image${i + 1}>` }, { file: u, image: { megapixels: i === 0 ? SWAP_CANVAS_MEGAPIXELS : SWAP_REF_MEGAPIXELS, format: "png" } }]),
    { text: `Images, in order: ${pics.map((_, i) => `<image${i + 1}>`).join(", ")}.\n\n${task}` },
  ];
  r = (await L.start(ctxFor(db), { model: SWAP_PROMPT_MODEL, system: composeSystem(BFS_FULLBODY_TEMPLATE).system, parts: swapParts,
    temperature: SWAP_PROMPT_TEMPERATURE, max_tokens: SWAP_PROMPT_MAX_TOKENS, seed: SWAP_PROMPT_SEED })) as Any;
  check("L parts = the swap writer's request BYTE FOR BYTE (writeSwapPrompt's body: the template's system, <imageN> + the PNGs at 1.4 / 1.0 MP, the task line, 0.4 · 8192 · seed 0)",
    ws.ok && r.ok && orCalls.length === 1 && JSON.stringify(orCalls[0]) === swapBody && r.outputs.text === writer, { ws: ws.ok, r: r.ok ? "ok" : r.error });
  const READ = { shot: "mirror selfie", face_visible: "full", face_notes: "front", holding: "phone", framing: "close", keep: ["phone"], left_panel: "l", right_panel: "r",
    reveal_left: null, reveal_right: null, poses: { big: ["b1", "b2"] } };
  reset();
  orAnswer = orJson(READ, 0.0031);
  const BIG = ["big"] as Any;
  const rp = await readPhoto(own("photo.jpg"), BIG, 2, { deadlineMs: Date.now() + 100_000, key: OR_KEY });
  const readBody = JSON.stringify(orCalls[0]);
  reset();
  orAnswer = orJson(READ, 0.0031);
  r = (await L.start(ctxFor(db), { model: MODELS.carouselRead, parts: [{ text: mergedPrompt(BIG, 2) }, { file: own("photo.jpg"), image: { edge: READ_EDGE } }],
    temperature: READ_TEMPERATURE, response_format: { type: "json_schema", json_schema: { name: ANALYSIS_SCHEMA_NAME, strict: true, schema: analysisJsonSchema(BIG, 2) } } })) as Any;
  check("L parts = the carousel reader's request BYTE FOR BYTE (readPhoto's body: the merged prompt, the photo at 1536, 0.4, the reading schema); json = the reading",
    rp.ok && r.ok && JSON.stringify(orCalls[0]) === readBody && same(r.outputs.json, READ), { rp: rp.ok, r: r.ok ? "ok" : r.error });
  const built = await buildWanJob(admin(db), UID, { clip_url: own("clip.mp4"), character_id: CHAR });
  const WHO = { people: [{ id: "p1", description: "a woman in red", on_screen: "all" }], assignments: [{ label: "Subject 1", person: "p1", target: "the woman in red in @Video1" }],
    keep: [], notes: ["she walks"], changes: [], description: "She walks to the door.", problems: [] };
  const BODIES = { bodies: [{ label: "Subject 1", bust: wanSizes("bust")[0], waist: wanSizes("waist")[0], hips: wanSizes("hips")[0], butt: wanSizes("butt")[0] }] };
  const byName = (body: Obj) => ((body as Any).response_format?.json_schema?.name === "wan_body_sizes" ? orJson(BODIES, 0.002)() : orJson(WHO, 0.008)());
  reset();
  orAnswer = byName;
  const analysed = await analyzeOwnClip(built.job as Any, Date.now() + 200_000, OR_KEY);
  const whoBody = JSON.stringify(orCalls.find((c: Any) => c.response_format?.json_schema?.name === "wan_replace_analysis"));
  const sizeBody = JSON.stringify(orCalls.find((c: Any) => c.response_format?.json_schema?.name === "wan_body_sizes"));
  /** analyze.ts's message items → parts (a clip by its kind, a picture by its extension) */
  const asParts = (items: Any[]) => items.map((it) => (it.kind === "text" ? { text: it.text } : it.kind === "video" ? { file: it.src, kind: "video" } : { file: it.src }));
  const rf = (name: string, s: Obj) => ({ type: "json_schema", json_schema: { name, strict: true, schema: s } });
  reset();
  orAnswer = byName;
  const whoR = (await L.start(ctxFor(db), { model: MODELS.wanAnalyze, system: ANALYZE_PROMPT, parts: asParts(whoMessageParts(built.job as Any, analysed.seconds)),
    temperature: 0.2, reasoning: true, response_format: rf("wan_replace_analysis", WAN_SCHEMA) })) as Any;
  check("L parts = the Wan who's-who request BYTE FOR BYTE (runWho's body: ANALYZE_PROMPT, the notes, the clip measured, the face …, 0.2, reasoning, the analysis schema)",
    whoR.ok && orCalls.length === 1 && JSON.stringify(orCalls[0]) === whoBody && same(whoR.outputs.json, WHO), whoR.ok ? "bytes differ" : whoR.error);
  reset();
  orAnswer = byName;
  const sizeR = (await L.start(ctxFor(db), { model: MODELS.wanBody, system: bodySystem(), parts: asParts(bodyMessageParts(built.job as Any)),
    temperature: 0.1, reasoning: true, response_format: rf("wan_body_sizes", bodySchema()) })) as Any;
  check("L parts = the Wan body-size request BYTE FOR BYTE (runBodies' body: the scales filled, Subject 1 + the body picture, 0.1, reasoning, the sizes schema)",
    sizeR.ok && JSON.stringify(orCalls[0]) === sizeBody && same(sizeR.outputs.json, BODIES), sizeR.ok ? "bytes differ" : sizeR.error);
  check("L the who's-who step needs 45 s left to start (a clip in its parts)", msl({ parts: asParts(whoMessageParts(built.job as Any, analysed.seconds)) }) === 45_000);

  // ── refused before any call ──
  const refusedBefore = async (name: string, w: Obj, re: RegExp | string, status = 400) => {
    reset();
    orAnswer = orText("should not be called");
    const x = (await L.start(ctxFor(freshDb()), w)) as Any;
    const words = typeof re === "string" ? x.error === re : re.test(x.error ?? "");
    check(`L refused before any call: ${name}`, !x.ok && x.status === status && words && orCalls.length === 0, x);
  };
  await refusedBefore("a clip over 14 s → clipTooLong's words", { user: "x", video: own("long.mp4") }, clipTooLong(15));
  await refusedBefore("a clip over 14 s in parts → the same words", { parts: [{ text: "x" }, { file: own("long.mp4") }] }, clipTooLong(15));
  await refusedBefore("11 pictures", { user: "x", images: Array(11).fill(own("photo.jpg")) }, /^At most 10 pictures/);
  await refusedBefore("11 pictures in parts", { parts: Array(11).fill({ file: own("photo.jpg") }) }, /^At most 10 pictures/);
  await refusedBefore("two clips in parts", { parts: [{ file: own("clip.mp4") }, { file: own("long.mp4") }] }, /One clip at most/);
  await refusedBefore("another user's picture", { user: "x", images: [`${S}/uploads/${OTHER}/a.png`] }, /^Picture 1 must be one of your own files/);
  await refusedBefore("a foreign clip", { user: "x", video: "https://evil.example/a.mp4" }, /^The clip must be one of your own files/);
  await refusedBefore("parts: another user's file", { parts: [{ text: "x" }, { file: `${S}/uploads/${OTHER}/clip.mp4` }] }, /^Part 2 must be one of your own files/);
  await refusedBefore("parts: a foreign URL", { parts: [{ file: "https://evil.example/a.png" }] }, /^Part 1 must be one of your own files/);
  await refusedBefore("an unknown model", { user: "x", model: "nobody/nothing-1" }, /No LLM "nobody\/nothing-1"/);
  await refusedBefore("neither user nor parts", { system: "x" }, /needs `user`.*or `parts`/);
  await refusedBefore("user AND parts", { user: "x", parts: [{ text: "y" }] }, /exclusive/);
  await refusedBefore("parts + images", { parts: [{ text: "y" }], images: [own("photo.jpg")] }, /`parts` carries its own files/);
  await refusedBefore("a {{key}} the step lacks", { user: "{{nope}}" }, /\{\{nope\}\}/);
  await refusedBefore("response_format { type: json_object }", { user: "x", response_format: { type: "json_object" } }, /^response_format is the request field as sent: .* — "type" is "json_object", not "json_schema"\.$/);
  await refusedBefore("response_format strict false", { user: "x", response_format: { type: "json_schema", json_schema: { name: "a", strict: false, schema: {} } } }, /"strict" is always true/);
  await refusedBefore("response_format with a field the request does not send", { user: "x", response_format: { ...RF, extra: 1 } }, /"extra", which the request does not send/);
  await refusedBefore("reasoning \"yes\"", { user: "x", reasoning: "yes" }, "reasoning is true, false, or low/medium/high." /* K2 (12-06) widened it; repinned by MU1 */);
  await refusedBefore("temperature 3", { user: "x", temperature: 3 }, "temperature must be a number from 0 to 2.");
  await refusedBefore("the old `prompt` field → its words", { prompt: "x" }, /^`prompt` is now `user`/);
  await refusedBefore("the old `schema` field → its words", { user: "x", schema: { type: "object" } }, /^`schema` is now `response_format`/);
  await refusedBefore("the old `output` field → its words", { user: "x", output: "json" }, /^`output` is gone/);
  await refusedBefore("a part that is text AND a file", { parts: [{ text: "a", file: own("photo.jpg") }] }, /^Part 1: a text part is \{ "text": "…" \} and nothing else\.$/);
  await refusedBefore("a picture prep on a clip", { parts: [{ file: own("clip.mp4"), image: { edge: 512 } }] }, /^Part 1: "image" \(the picture's prep\) is for a picture; this part is a clip\.$/);
  await refusedBefore("megapixels without format png", { parts: [{ file: own("photo.jpg"), image: { megapixels: 1 } }] }, /goes with "format": "png"/);
  const noVision = listLlmModels({ all: true }).find((m) => !m.vision);
  const noVideo = listLlmModels({ all: true }).find((m) => m.vision && !m.video);
  const noSchema = listLlmModels({ all: true }).find((m) => !m.structuredOutputs);
  if (noVision) await refusedBefore(`pictures to a model that reads none (${noVision.id})`, { user: "x", model: noVision.id, images: [own("photo.jpg")] }, /does not read pictures — pick a model that does\.$/);
  const reEsc = (t: string) => t.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
  if (noVideo) await refusedBefore(`a clip to a model that watches none (${noVideo.id})`, { user: "x", model: noVideo.id, video: own("clip.mp4") }, new RegExp("^" + reEsc(noVideo.name) + " does not watch video — pick a model that does\\.$"));
  if (noVideo) await refusedBefore(`a clip in parts to that model → the same words, the part named`, { model: noVideo.id, parts: [{ text: "x" }, { file: own("clip.mp4") }] }, /does not watch video \(part 2 is a clip\) — pick a model that does\.$/);
  if (noSchema) await refusedBefore(`response_format to a model that takes none (${noSchema.id})`, { user: "x", model: noSchema.id, response_format: RF }, /cannot answer to a JSON schema/);
  check("L the catalog has models to test the flags with", !!noVision && !!noVideo && !!noSchema);

  // ── llmFieldProblems (literal values only; a reference is not judged) ──
  const fp = (w: Obj) => llmFieldProblems(w).map((p) => p.field);
  const fpCases: [Obj, string[]][] = [
    [{ system: "x" }, ["user"]],
    [{ user: "x" }, []],
    [{ parts: [{ text: "x" }] }, []],
    [{ user: "x", parts: [{ text: "y" }] }, ["parts"]],
    [{ parts: [{ text: "x" }], images: ["$inputs.a"] }, ["parts"]],
    [{ parts: [{ text: "x" }], video: own("clip.mp4") }, ["parts"]],
    [{ user: "x", response_format: noStrict }, []],
    [{ user: "x", response_format: { type: "json_schema", json_schema: { name: "a", strict: false, schema: {} } } }, ["response_format"]],
    [{ user: "x", response_format: { type: "json_schema", json_schema: { name: "a b", schema: {} } } }, ["response_format"]],
    [{ user: "x", response_format: { type: "json_schema", json_schema: { name: "a", schema: "x" } } }, ["response_format"]],
    [{ user: "x", response_format: "$steps.s.outputs.json" }, []],
    [{ user: "x", reasoning: "yes" }, ["reasoning"]],
    [{ user: "x", reasoning: true }, []],
    [{ user: "x", temperature: 2.5, max_tokens: 0 }, ["temperature", "max_tokens"]],
    [{ prompt: "x" }, ["prompt", "user"]],
    [{ user: "Improve: {{prompt}}", prompt: "x" }, []],
    [{ parts: [{ text: "x" }, { file: "$steps.w.outputs.face" }, "$steps.w.outputs.part"] }, []],
    [{ parts: [{ file: own("photo.jpg"), image: { edge: 1536, format: "png" } }] }, ["parts"]],
    [{ parts: [{ file: own("clip.mp4"), image: { edge: 512 } }] }, ["parts"]],
    [{ parts: [] }, ["user"]],
    [{ parts: "$steps.build.outputs.parts" }, []],
    [{ user: "x", model: "nobody/x" }, ["model"]],
    [{ user: "x", model: "$inputs.m" }, []],
    [{ user: "x", images: Array(11).fill(own("photo.jpg")) }, ["images"]],
  ];
  const fpBad = fpCases.filter(([w, want]) => !same(fp(w), want)).map(([w, want]) => ({ w, want, got: fp(w) }));
  check(`L llmFieldProblems: user XOR parts; parts + files; response_format as the request field; reasoning boolean; the numbers; the gone fields (not when a blank); parts' entries; references not judged (${fpCases.length} cases)`,
    !fpBad.length, fpBad);

  // ── the deadline, the retry, the refusals, the words ──
  reset();
  orAnswer = (_b, n) => (n === 1 ? orDown() : orText("second time")());
  const t0 = Date.now();
  r = (await L.start(ctxFor(freshDb()), { user: "x" })) as Any;
  check("L a transient failure (503) → ONE retry inside, then the answer", r.ok && orCalls.length === 2 && r.outputs.text === "second time" && Date.now() - t0 >= 1900, { r, n: orCalls.length });
  // the call's own deadline: the caller's − 5 s, never under 10 s — refused as transient before anything is sent
  const lateCases: [string, Obj][] = [
    ["a call with a user text", { user: "x" }],
    ["a call with parts and a clip", { parts: [{ text: "x" }, { file: own("clip.mp4") }] }],
    ["a call with pictures", { user: "x", images: [own("photo.jpg")] }],
  ];
  for (const [name, w] of lateCases) {
    reset();
    orAnswer = orText("should not be called");
    const late = (await L.start(ctxFor(freshDb(), { deadlineMs: Date.now() + LLM_DEADLINE_MARGIN_MS + LLM_MIN_CALL_MS - 1_000 }), w)) as Any;
    check(`L ${name} with 14 s left (the call would get < 10 s) → refused as transient with words, nothing fetched or sent`,
      !late.ok && late.transient === true && late.status === 503 && /too little to answer — nothing was sent/.test(late.error) && orCalls.length === 0 && storageGets.length === 0, late);
  }
  reset();
  orAnswer = orText("in time");
  const justOk = (await L.start(ctxFor(freshDb(), { deadlineMs: Date.now() + LLM_DEADLINE_MARGIN_MS + LLM_MIN_CALL_MS + 3_000 }), { user: "x" })) as Any;
  check("L 18 s left (the call gets ≈ 13 s ≥ 10 s) → the call is made", justOk.ok && orCalls.length === 1, justOk);
  reset();
  orAnswer = () => orDown();
  const tight = (await L.start(ctxFor(freshDb(), { deadlineMs: Date.now() + 25_000 }), { user: "x" })) as Any;
  check("L a transient failure with < 30 s on the caller's clock → no retry (one call), transient", !tight.ok && tight.transient === true && orCalls.length === 1, { tight, n: orCalls.length });
  reset();
  orAnswer = () => orDown();
  r = (await L.start(ctxFor(freshDb()), { user: "x" })) as Any;
  check("L two transient failures → failed, transient (the runner may retry), two calls", !r.ok && r.transient === true && r.status === 502 && orCalls.length === 2, r);
  reset();
  orAnswer = orRefuse;
  r = (await L.start(ctxFor(freshDb()), { user: "x" })) as Any;
  check("L a content refusal → { ok: false, refused: true } (422), never retried", !r.ok && r.refused === true && r.status === 422 && !r.transient && orCalls.length === 1, r);
  reset();
  orAnswer = orRefuse;
  r = (await L.start(ctxFor(freshDb()), { user: "x", response_format: RF })) as Any;
  check("L a content refusal with response_format → refused too, never retried", !r.ok && r.refused === true && orCalls.length === 1, r);
  reset();
  orThrows = new TypeError("fetch failed");
  r = (await L.start(ctxFor(freshDb()), { user: "x" })) as Any;
  check("L the transport down: words that never name the LLM provider", !r.ok && !/openrouter/i.test(r.error) && /could not be reached/.test(r.error), r);
  // PK1 (2026-10-30): the call runs on the account's OWN OpenRouter key — the Authorization header, never the body
  reset();
  orAnswer = orText("ok");
  r = (await L.start(ctxFor(freshDb()), { user: "x" })) as Any;
  check("L PK1: the call carries the account's own OpenRouter key as its Authorization header, never in the body",
    r.ok && orAuths.length === 1 && orAuths[0] === `Bearer ${OR_KEY}` && !JSON.stringify(orCalls[0]).includes(OR_KEY) && !JSON.stringify(r.outputs.request).includes(OR_KEY), { auths: orAuths });
  reset();
  r = (await L.start(ctxFor(freshDb(true, false)), { user: "x" })) as Any;
  check("L PK1: no OpenRouter key on the account → 428 with NO_LLM_KEY's words, nothing sent",
    !r.ok && r.status === 428 && r.error === NO_LLM_KEY && NO_LLM_KEY === "No OpenRouter key on this account — add one in Settings › Keys." && orCalls.length === 0, r);
  reset();
  const secret = process.env.ATLAS_KEY_SECRET;
  const dbS = freshDb(); // its rows encrypted while the secret is there
  delete process.env.ATLAS_KEY_SECRET;
  r = (await L.start(ctxFor(dbS), { user: "x" })) as Any;
  process.env.ATLAS_KEY_SECRET = secret;
  check("L PK1: a missing ATLAS_KEY_SECRET → 503 with the store's words (never read as \"no key\"), nothing sent",
    !r.ok && r.status === 503 && r.error === KEY_SECRET_MISSING && orCalls.length === 0, r);
  check("L llmWords: the no-key code → NO_LLM_KEY; the name and the host scrubbed",
    llmWords("no_openrouter_key") === NO_LLM_KEY &&
    llmWords("OpenRouter unreachable: timeout") === "The LLM could not be reached: timeout" &&
    !/openrouter/i.test(llmWords("failed at https://openrouter.ai/api/v1 via OpenRouter's router")));

  // ── minStartLeftMs + the estimate ──
  check("L minStartLeftMs: 45 s with a clip among the files (`video`, or a clip in parts — by kind or extension), 15 s otherwise (pictures, a sound, text)",
    msl({ user: "x", video: own("clip.mp4") }) === 45_000 && msl({ parts: [{ text: "x" }, { file: own("clip.mp4") }] }) === 45_000 &&
    msl({ parts: [{ file: own("a.bin"), kind: "video" }] }) === 45_000 && msl({ parts: [{ file: own("talk.mov") }] }) === 45_000 &&
    msl({ user: "x" }) === 15_000 && msl({ user: "x", images: [own("photo.jpg")] }) === 15_000 && msl({ user: "x", audio: own("tone.wav") }) === 15_000 &&
    msl({ parts: [{ file: own("photo.jpg") }, { file: own("tone.wav") }] }) === 15_000 && msl({ user: "x", video: null }) === 15_000);
  const est = (w: Obj) => L.estimate(w);
  check("L the estimate: the token rule on system + user (+ the parts' texts), the pictures, the clip (14 s); a reference → estimated, paid on the user's key (PK1)",
    est({ user: "x".repeat(400), max_tokens: 100 }).usd === estimateLlmUsd(DEFAULT_LLM, { promptChars: 400, maxTokens: 100 }).usd &&
    est({ system: "s".repeat(100), parts: [{ text: "x".repeat(300) }, { file: own("photo.jpg") }, { file: own("clip.mp4") }] }).usd === estimateLlmUsd(DEFAULT_LLM, { promptChars: 400, images: 1, videoSeconds: 14 }).usd &&
    est({ user: "x", images: [own("photo.jpg"), own("photo.jpg")], video: own("clip.mp4") }).usd === estimateLlmUsd(DEFAULT_LLM, { promptChars: 1, images: 2, videoSeconds: 14 }).usd &&
    est({ parts: "$steps.b.outputs.parts" }).estimated === true && est({ user: "$inputs.u" }).paidBy === "key" && / · your key$/.test(est({ user: "x" }).text) && same(est({ user: "x" }), est({ user: "x" })));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// H. character — buildWanJob, joined
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
{
  const H = node("character");
  const db = freshDb();
  const direct = await buildWanJob(admin(db), UID, { clip_url: own("clip.mp4"), character_id: CHAR });
  let r = (await H.start(ctxFor(db), { characters: [{ characterId: CHAR }], clip: own("clip.mp4") })) as Any;
  check("H one person = buildWanJob's job (the ★ pictures, the saved notes / extra / describe); characterId(s), refs, the saved settings",
    r.ok && same(r.outputs.job, direct.job) && r.outputs.characterId === CHAR && same(r.outputs.characterIds, [CHAR]) &&
    same(r.outputs.settings, { resolution: "720p", ratio: "9:16", describe: true }) &&
    same(r.outputs.refs.map((x: Any) => x.token), ["@Video1", "@Image1", "@Image2", "@Image3"]) && r.outputs.job.goal === "Elena's saved notes", r);
  r = (await H.start(ctxFor(db, { characterId: CHAR }), { clip: own("clip.mp4"), notes: "she dances", extra: "warm light", describe: false, backgroundId: BACKGROUND,
    props: [{ url: own("still.png"), label: "the red bag" }] })) as Any;
  check("H no `characters` → the run's character; notes / extra / describe / background / references applied",
    r.ok && r.outputs.characterId === CHAR && r.outputs.job.goal === "she dances" && r.outputs.job.user === "warm light" && r.outputs.job.describe === false &&
    r.outputs.job.background?.url?.endsWith("beach.png") && r.outputs.job.props?.[0]?.label === "the red bag", r);
  r = (await H.start(ctxFor(db), { characters: [{ characterId: CHAR, outfitId: null }, CHAR2], clip: own("clip.mp4") })) as Any;
  check("H two people joined in order (the targets are the analysis's to fill): Subject 1's texts, characterIds",
    r.ok && r.outputs.job.characters.length === 2 && r.outputs.job.characters[1].name === "Marco" && same(r.outputs.characterIds, [CHAR, CHAR2]) &&
    !r.outputs.job.characters.some((c: Any) => c.target), r);
  r = (await H.start(ctxFor(db), { characters: [{ characterId: CHAR_NOFACE }], clip: own("clip.mp4") })) as Any;
  const noface = await buildWanJob(admin(db), UID, { clip_url: own("clip.mp4"), character_id: CHAR_NOFACE });
  check("H a character without a face → buildWanJob's words (400)", !r.ok && r.status === 400 && r.error === noface.blockers.join(" "), r);
  r = (await H.start(ctxFor(db), { characters: [{ characterId: CHAR }], clip: `${S}/uploads/${OTHER}/clip.mp4` })) as Any;
  check("H another user's clip → refused in buildWanJob's words", !r.ok && /must be one of your own files/.test(r.error), r);
  r = (await H.start(ctxFor(db), { characters: [{ characterId: CHAR }] })) as Any;
  check("H no clip: the people alone (the clip may come later), no blocker", r.ok && !r.outputs.job.clip && r.outputs.job.characters.length === 1, r);
  const byId = (await H.start(ctxFor(db), { characters: [{ characterId: CHAR_Q, outfitId: OUTFIT_Q, refAssets: { face: E_FACE } }], clip: own("clip.mp4"), backgroundId: BACKGROUND })) as Any;
  const byUrl = (await H.start(ctxFor(db), { characters: [{ characterId: CHAR_Q, outfitId: CLOTHING, refAssets: { face: charPic(CHAR, "face.png") } }], clip: own("clip.mp4"),
    backgroundId: `${S}/wardrobe/${UID}/backgrounds/beach.png` })) as Any;
  check("H asset-backed values as URLs (a preset at run time) = the same job as by id (the wardrobe items found by their URL)",
    byId.ok && byUrl.ok && same(byUrl.outputs.job.characters[0].outfit, byId.outputs.job.characters[0].outfit) && same(byUrl.outputs.job.background, byId.outputs.job.background) &&
    byUrl.outputs.job.characters[0].face.url === charPic(CHAR, "face.png") && byId.outputs.job.characters[0].outfit?.url === CLOTHING, { byId: byId.outputs?.job, byUrl: byUrl.outputs?.job ?? byUrl });
  const loose = (await H.start(ctxFor(db), { characters: [{ characterId: CHAR, outfitId: own("still.png") }], clip: own("clip.mp4"), backgroundId: own("photo.jpg") })) as Any;
  check("H an outfit / background given as one of the user's own pictures (no wardrobe item) → that picture as it is",
    loose.ok && same(loose.outputs.job.characters[0].outfit, { url: own("still.png") }) && same(loose.outputs.job.background, { url: own("photo.jpg") }), loose);
  const notMine = (await H.start(ctxFor(db), { characters: [{ characterId: CHAR, outfitId: `${S}/uploads/${OTHER}/a.png` }], clip: own("clip.mp4") })) as Any;
  check("H an outfit URL that is not the user's → buildWanJob's words", !notMine.ok && /not in your wardrobe/.test(notMine.error), notMine);
  // OF1 (2026-11-05): the moved pictures — ctx.ownerIds = [the account, the former owner]: the former owner's clip, outfit and
  // reference are the account's (the character's rows stay the account's: getCharacterForUser reads with userId)
  const set = { ownerIds: [UID, OTHER] };
  const movedClip = (await H.start(ctxFor(db, set), { characters: [{ characterId: CHAR }], clip: `${S}/uploads/${OTHER}/clip.mp4` })) as Any;
  const movedOutfit = (await H.start(ctxFor(db, set), { characters: [{ characterId: CHAR, outfitId: `${S}/uploads/${OTHER}/a.png` }], clip: own("clip.mp4") })) as Any;
  const movedProp = (await H.start(ctxFor(db, set), { characters: [{ characterId: CHAR }], clip: own("clip.mp4"), props: [{ url: `${S}/wardrobe/${OTHER}/misc/bag.png`, label: "the red bag" }] })) as Any;
  check("H OF1 ctx.ownerIds: the former owner's clip goes in the job (no own-file blocker); its picture as an outfit → that picture (not \"not in your wardrobe\"); its Misc reference taken",
    movedClip.ok && movedClip.outputs.job.clip?.url === `${S}/uploads/${OTHER}/clip.mp4` &&
      movedOutfit.ok && same(movedOutfit.outputs.job.characters[0].outfit, { url: `${S}/uploads/${OTHER}/a.png` }) &&
      movedProp.ok && movedProp.outputs.job.props?.[0]?.url === `${S}/wardrobe/${OTHER}/misc/bag.png`, { movedClip, movedOutfit, movedProp });
  const outside = (await H.start(ctxFor(db, set), { characters: [{ characterId: CHAR }], clip: `${S}/uploads/${CHAR2}/clip.mp4` })) as Any;
  check("H OF1 … an id outside the set stays refused in buildWanJob's words", !outside.ok && /must be one of your own files/.test(outside.error), outside);
  r = (await H.start(ctxFor(db), { characters: [CHAR, CHAR2, CHAR, CHAR2] })) as Any;
  check("H four people → refused (3 at most)", !r.ok && /at most 3 people/.test(r.error));
  check("H reads only: nothing written", db.writes === 0);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// S. runpodStart = startSwapJob's prompt path
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const norm = (ins: Any) => ({ ...ins, id: "<id>", r2_prefix: String(ins.r2_prefix).replace(ins.id, "<id>") });
{
  const EXTRA = { via: VIA, workflow: { runId: "r", stepId: "s", key: "img", attempt: 1 } };
  const cases = [
    { name: "a", fix: FIX_A, core: { prompt: GOLDEN_PROMPT, seed: 23, batch: 1, steps: 80 }, values: { prompt: GOLDEN_PROMPT, seed: 23, batch: 1, steps: 80 }, meta: {} },
    { name: "b", fix: FIX_B, core: { prompt: GOLDEN_PROMPT, seed: 23, batch: 1, steps: 40, outfitId: OUTFIT_Q }, values: { prompt: GOLDEN_PROMPT, seed: 23, batch: 1, steps: 40, clothing: CLOTHING }, meta: { outfitId: OUTFIT_Q } },
  ];
  for (const c of cases) {
    reset();
    const db1 = freshDb();
    const idA = randomUUID();
    const a = await startSwapJob(admin(db1), UID, { id: idA, characterId: CHAR_Q, canvasUrl: CANVAS, ...c.core, extraParams: EXTRA });
    const subA = runpodCalls[0]?.body as Any;
    reset();
    const db2 = freshDb();
    const idB = randomUUID();
    const b = await startRunpodJob(admin(db2), UID, {
      id: idB, worker: "qwen21-bfs", values: { canvas: CANVAS, head: HEAD, body: BODY, expressions: EXPRESSIONS, ...c.values },
      characterId: CHAR_Q, refAssets: { face: Q_FACE, body: Q_BODY, expressions: Q_EXPR }, ...c.meta, extraParams: EXTRA,
    });
    const subB = runpodCalls[0]?.body as Any;
    const wfA = JSON.stringify(subA?.input?.workflow);
    const wfB = JSON.stringify(subB?.input?.workflow);
    check(`S ${c.name}: both start (startSwapJob, runpodStart)`, a.ok && b.ok, { a, b });
    check(`S ${c.name}: the SAME graph bytes as startSwapJob's, and = swap-golden's fixture`, !!wfA && wfA === wfB && deq(subB?.input?.workflow, c.fix));
    check(`S ${c.name}: the same r2_prefix shape and webhook (gen = the row)`,
      subA?.input?.r2_prefix === `characters/${UID}/${CHAR_Q}/swaps/${idA}` && subB?.input?.r2_prefix === `characters/${UID}/${CHAR_Q}/swaps/${idB}` &&
      subB?.webhook === `https://www.realstagram.ai/api/webhooks/runpod?token=golden-hook-token&gen=${idB}` && subA?.webhook?.replace(idA, idB) === subB?.webhook);
    const insA = genInserts(db1)[0];
    const insB = genInserts(db2)[0];
    check(`S ${c.name}: the SAME generations insert, byte for byte, minus the id (params.swap's keys and order too)`, same(norm(insA), norm(insB)), { insA: norm(insA), insB: norm(insB) });
    check(`S ${c.name}: the same stamp (provider_job_id "{endpoint}:{job}", processing)`,
      gens(db1)[0].status === "processing" && gens(db2)[0].status === "processing" && gens(db2)[0].provider_job_id === "goldenendpoint:job-1");
    check(`S ${c.name} (PK1 D): both submit to the ACCOUNT's endpoint with its own RunPod key; the row records it (params.providerKey)`,
      runpodCalls[0]?.url === `${RUNPOD}/goldenendpoint/run` && runpodCalls[0]?.auth === `Bearer ${RP_KEY}` &&
      same(insB.params.providerKey, { provider: "runpod", id: RP_KEY_ID, name: "Test key", last4: RP_KEY.slice(-4), endpoint: "goldenendpoint" }) &&
      same(insA.params.providerKey, insB.params.providerKey) && !JSON.stringify(insB).includes(RP_KEY), { url: runpodCalls[0]?.url, pk: insB?.params?.providerKey });
  }

  // the gpu NODE: the deterministic id, the stamp, the core's keys win, 409
  reset();
  const db = freshDb();
  const ctx = ctxFor(db, { extra: { creditCost: 7, swap: "not this" }, characterId: CHAR_Q });
  const w = { worker: "qwen21-bfs", canvas: CANVAS, head: HEAD, body: BODY, expressions: EXPRESSIONS, prompt: GOLDEN_PROMPT, seed: 23, batch: 1, steps: 80, task: "the notes" };
  const r = (await node("gpu").start(ctx, w)) as Any;
  const ins = genInserts(db)[0];
  check("S gpu node: the row is the step's deterministic id; params.workflow + via; the core's own keys win (creditCost 0, the real swap)",
    r.ok && r.generationId === ctx.generationId() && ins.id === ctx.generationId() && same(ins.params.workflow, ctx.workflowStamp) && same(ins.params.via, VIA) &&
    ins.params.creditCost === 0 && isObj(ins.params.swap) && ins.params.swap.task === "the notes" && ins.params.swap.characterName === "Vlada" && ins.character_id === CHAR_Q &&
    deq((runpodCalls[0].body as Any).input.workflow, FIX_A), { r, params: ins?.params });
  const again = (await node("gpu").start(ctx, w)) as Any;
  check("S gpu node: a second start of the same attempt → { ok: false, status: 409 }, nothing sent", !again.ok && again.status === 409 && runpodCalls.length === 1, again);

  const refusals: [string, Obj, RegExp | string][] = [
    ["the prompt empty", { ...w, prompt: "  " }, "The prompt is empty."],
    ["batch 4 (swapBatchRefusal's words)", { ...w, batch: 4 }, "Batch takes 1 to 3 images — ×4 runs past the worker's 900 s limit and fails."],
    ["the canvas not on our storage", { ...w, canvas: "https://evil.example/a.png" }, "The canvas picture is not in our storage."],
    ["6 extras", { ...w, extras: Array(6).fill(HEAD) }, "At most 5 extra pictures."],
    ["steps 3 (the graph's words)", { ...w, steps: 3 }, "Steps must be a whole number from 4 to 200."],
    ["an unknown worker", { ...w, worker: "flux-x" }, /^No GPU worker "flux-x" — the workers: qwen21-bfs, krea2\.$/] /* K2 (12-06) added krea2; repinned by MU1 */,
    ["another user's character", { ...w, characterId: "66666666-6666-4666-8666-666666666666" }, "character not found"],
    ["notes too long", { ...w, task: "x".repeat(2001) }, /swap takes at most 2,000/],
  ];
  for (const [name, fields, words] of refusals) {
    reset();
    const d = freshDb();
    const x = (await node("gpu").start(ctxFor(d), fields)) as Any;
    const ok = !x.ok && x.status === 400 && (typeof words === "string" ? x.error === words : words.test(x.error)) && d.writes === 0 && runpodCalls.length === 0;
    check(`S refused before anything is written: ${name}`, ok, x);
  }
  reset();
  const dn = freshDb();
  const noChar = (await node("gpu").start(ctxFor(dn), { ...w, characterId: null })) as Any;
  const nc = genInserts(dn)[0];
  check("S no character: generations/{user}/{id}, no character_id, no characterName — the swap row still",
    noChar.ok && nc.r2_prefix === `generations/${UID}/${nc.id}` && !("character_id" in nc) && !("characterName" in nc.params.swap) && nc.mode === "swap");
  reset();
  runpodAnswer = () => json(500, { error: "worker pool down" });
  const df = freshDb();
  const failed = (await node("gpu").start(ctxFor(df), w)) as Any;
  check("S a failed submit → the row failed with the words, 502, not transient (a row was made)",
    !failed.ok && failed.status === 502 && !failed.transient && gens(df)[0].status === "failed" && /RunPod \/run 500/.test(gens(df)[0].error), failed);
  reset();
  const ds = freshDb();
  ds.failUpdate = (_t, p) => p.status === "processing";
  const unstamped = (await node("gpu").start(ctxFor(ds), w)) as Any;
  check("S the submit went through but the stamp failed → 500 naming the job (not the host), the row left alone (running, billed)",
    !unstamped.ok && unstamped.status === 500 && /job goldenendpoint:job-1/.test(unstamped.error) && !/runpod/i.test(unstamped.error) && gens(ds)[0].status === "pending", unstamped);
  // E3 (phase-aw): the gpu node's paid start claims too — no slot → deferred, nothing written, nothing sent
  {
    reset();
    const dz = freshDb() as Any;
    dz.rpc = async (fn: string) => ({ data: fn === "claim_spend" ? { ok: false, reason: "in_flight", cap_usd: null, spent_usd: 0, cap_left_usd: null, in_flight: 1, max_in_flight: 1 } : { released: true }, error: null });
    const z = (await node("gpu").start(ctxFor(dz), w)) as Any;
    check("S gpu node (E3): the token's slot full → deferred with the guard's words; no row, nothing sent",
      !z.ok && z.deferred === true && /1 job is in flight and this token allows 1 at a time/.test(z.error) && genInserts(dz).length === 0 && runpodCalls.length === 0, z);
  }
  // PK1 D: no RunPod key (or one without an endpoint id for the worker) → 428 with NO_GPU_KEY's words, nothing written or sent
  reset();
  const dc = freshDb(true, true, false);
  const noGpu = (await node("gpu").start(ctxFor(dc), w)) as Any;
  check("S gpu node (PK1): no RunPod key → 428, NO_GPU_KEY's words, nothing written, nothing sent",
    !noGpu.ok && noGpu.status === 428 && noGpu.error === NO_GPU_KEY && NO_GPU_KEY === "No RunPod key on this account — add one in Settings › Keys." && dc.writes === 0 && runpodCalls.length === 0, noGpu);
  const de = freshDb(true, true, false);
  de.tables.provider_keys.push(keyRow(UID, RP_KEY_ID, RP_KEY, "runpod", {}));
  const noEp = (await node("gpu").start(ctxFor(de), w)) as Any;
  check("S gpu node (PK1): a RunPod key without an endpoint id for the worker → the same 428, nothing written", !noEp.ok && noEp.status === 428 && de.writes === 0 && runpodCalls.length === 0, noEp);
  const dsw = freshDb(true, true, false);
  const sw = await startSwapJob(admin(dsw), UID, { characterId: CHAR_Q, canvasUrl: CANVAS, prompt: GOLDEN_PROMPT });
  check("S startSwapJob (PK1): no RunPod key → 428 no_runpod_key, nothing written", !sw.ok && sw.status === 428 && sw.error === "no_runpod_key" && dsw.writes === 0, sw);

  // onSettle
  const done: SettledRow = { id: "x", status: "completed", mode: "swap", error: null,
    image_urls: ["g0", "g1", "r0", "r1"],
    params: { swap: { batch: 2, seed: 99 }, swapOutputs: [{ node: "683", prefix: "output", url: "g0" }, { node: "683", prefix: "output", url: "g1" }, { node: "461", prefix: "raw", url: "r0" }, { node: "461", prefix: "raw", url: "r1" }] } };
  const s1 = await node("gpu").onSettle!([done], ctx);
  const v1 = await node("gpu").onSettle!([{ ...done, params: { swap: { batch: 2, seed: 5 } } }], ctx);
  const sf = await node("gpu").onSettle!([{ ...done, status: "failed", error: "worker died" }], ctx);
  const sp = await node("gpu").onSettle!([{ ...done, status: "processing" }], ctx);
  check("S onSettle: graded / raw by the worker's prefixes, image, seed; a v1 row by its batch; failed → its words; in flight → pending",
    same(s1, { ok: true, outputs: { graded: ["g0", "g1"], raw: ["r0", "r1"], image: "g0", seed: 99 } }) &&
    same((v1 as Any).outputs.graded, ["g0", "g1"]) && same((v1 as Any).outputs.raw, ["r0", "r1"]) &&
    same(sf, { ok: false, error: "worker died" }) && same(sp, { pending: true }), { s1, v1 });
  check("S swapOutputsOf: no outputs, batch 1 → the first graded", same(swapOutputsOf({ params: { swap: {} }, image_urls: ["a", "b"] }), { graded: ["a"], raw: ["b"], seed: null }));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// K. the paid nodes on the harness
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const stampOk = (ins: Any, ctx: { workflowStamp: Obj }) => same(ins?.params?.workflow, ctx.workflowStamp) && same(ins?.params?.via, VIA);
{
  // ── model: any model of the catalog through startModelRun ──
  reset();
  const db = freshDb();
  const ctx = ctxFor(db, { extra: { creditCost: 2, run: "nope" } });
  const M = "google/nano-banana-2/text-to-image-developer";
  const r = (await node("model").start(ctx, { model: M, prompt: "a cat on a sofa", note: "for the test", aspect_ratio: null })) as Any;
  const ins = genInserts(db)[0];
  const gen = atlasCalls.find((c) => c.url.endsWith("/generateImage"));
  check("K model: startModelRun on the step's id; params.workflow + via; the core's keys win; the model's own fields sent (a null left out)",
    r.ok && ins?.id === ctx.generationId() && stampOk(ins, ctx) && ins.params.creditCost === 0 && ins.params.run?.model === M && ins.params.run?.note === "for the test" &&
    gen?.body?.prompt === "a cat on a sofa" && !("aspect_ratio" in (gen?.body ?? {})) && gen?.body?.model === M, { r, run: ins?.params?.run, body: gen?.body });
  reset();
  const again = (await node("model").start(ctx, { model: M, prompt: "a cat on a sofa" })) as Any;
  check("K model: a second start → { ok: false, status: 409 } (\"that run was already sent\")", !again.ok && again.status === 409 && atlasCalls.length === 0, again);
  const unknownModel = (await node("model").start(ctxFor(freshDb()), { model: "someone/none", prompt: "x" })) as Any;
  const missing = (await node("model").start(ctxFor(freshDb()), { model: M })) as Any;
  check("K model: the run core's words — no such model (404), a required input missing (400, every error)",
    !unknownModel.ok && unknownModel.status === 404 && !missing.ok && missing.status === 400 && /prompt/.test(missing.error), { unknownModel, missing });
  const outs = [{ url: `${S}/generations/${UID}/x/output_0.png`, contentType: "image/png", bytes: 10, nsfw: false }, { url: `${S}/generations/${UID}/x/output_1.png`, contentType: "image/png", bytes: 10, nsfw: false }];
  const set = await node("model").onSettle!([{ id: ins.id, status: "completed", params: { ...ins.params, run: { ...ins.params.run, outputs: outs } }, image_urls: [outs[0].url], error: null }], ctx);
  check("K model onSettle: urls (every mirrored output), url, usd (params.atlasUsd), and by the model's kind (image / images — the open output)",
    same(set, { ok: true, outputs: { urls: outs.map((o) => o.url), url: outs[0].url, usd: ins.params.atlasUsd, generationId: ins.id, image: outs[0].url, images: outs.map((o) => o.url) } }), set);
  // PV1 (2026-10-30): the estimate names the key it runs on ("· your Atlas Cloud key") — nothing else of the provider (the
  // tier's words stay scrubbed: noProvider); the engine's routes clean it for the agent ("· your key")
  const upEst = node("model").estimate({ model: "realstagram/image-upscaler" }).text;
  check("K model: the agent's spelling of a provider model maps back (catalogModelId); the estimate names only the key it runs on (PV1: \"· your Atlas Cloud key\")",
    / · your Atlas Cloud key$/.test(upEst) && !/atlas/i.test(upEst.replace(/ · your Atlas Cloud key$/, "")) && (await import("@/lib/noProvider")).clean(upEst).endsWith(" · your key"), upEst);
  // RB2: the provider's content filter — at the settle (the row failed in its words) → declined; any other failure → not
  const DECL = "Content violates platform security policy and has been blocked";
  const declined = await node("model").onSettle!([{ id: ins.id, status: "failed", params: ins.params, image_urls: null, error: DECL }], ctx);
  const otherFail = await node("model").onSettle!([{ id: ins.id, status: "failed", params: ins.params, image_urls: null, error: "The model could not render it." }], ctx);
  check("K model onSettle (RB2): a row the provider's filter failed → { ok: false, declined: true } (retry on: \"declined\" sends it again); another failure → not declined",
    same(declined, { ok: false, error: DECL, declined: true }) && same(otherFail, { ok: false, error: "The model could not render it." }), { declined, otherFail });
}
{
  // ── model (MF, 2026-10-07): the start floor follows the files the step sends — 45 s + 10 s per own-storage file, ≤ 110 s ──
  {
    const { modelStartMinLeftMs, modelFileCount, MODEL_START_FLOOR } = await import("@/lib/workflows/nodes/model");
    const MM = "google/nano-banana-2/text-to-image-developer";
    const pic = (i: number) => `${S}/uploads/u/pic-${i}.png`;
    const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    check("MF model floor: no file → the paid rule's 45 s", eq([modelFileCount({ model: MM, prompt: "x", aspect_ratio: "1:1" }), modelStartMinLeftMs({ model: MM, prompt: "x" })], [0, 45_000]));
    check("MF model floor: the Wan step's clip + two pictures (a list spread) → 75 s", eq([modelFileCount({ model: MM, prompt: "x", refers: [pic(1), pic(2), `${S}/uploads/u/clip.mp4`] }), modelStartMinLeftMs({ model: MM, refers: [pic(1), pic(2), `${S}/uploads/u/clip.mp4`] })], [3, 75_000]));
    check("MF model floor: a video_url field + a nested inputs object count; budget / note / a foreign URL / a plain word do not",
      modelFileCount({ model: MM, video_url: `${S}/uploads/u/c.mp4`, inputs: { image: pic(3) }, budget: { inputSeconds: 60 }, note: `${S}/uploads/u/not-a-file.png`, prompt: "https://example.com/x.png", extra: "word" }) === 2);
    check("MF model floor: eleven files (the Wan cap) → the 110 s cap, under the tick's 120 s head share", modelStartMinLeftMs({ model: MM, refers: Array.from({ length: 11 }, (_, i) => pic(i)) }) === 110_000 && MODEL_START_FLOOR.capMs < 120_000);
    check("MF model floor: the node declares it (NodeDef.minStartLeftMs) and the registry's startMinLeftMs reads it", typeof node("model").minStartLeftMs === "function" && (node("model").minStartLeftMs as (i: Record<string, unknown>) => number)({ refers: [pic(1)] }) === 55_000);
  }

  // ── model (RB2): the row's character, every person's, the LLM's cost — on the step's first row only ──
  reset();
  const db = freshDb();
  const ctx = ctxFor(db);
  const M = "google/nano-banana-2/text-to-image-developer";
  const r = (await node("model").start(ctx, { model: M, prompt: "a cat", characterId: CHAR, characterIds: [CHAR, null], analysisUsd: 0.004 })) as Any;
  const ins = genInserts(db)[0];
  check("K model (RB2): characterId → the row's character_id column; characterIds → params.characterIds; analysisUsd → params.analysisUsd (the run core's own keys)",
    r.ok && ins?.character_id === CHAR && same(ins?.params?.characterIds, [CHAR, null]) && ins?.params?.analysisUsd === 0.004 && ins?.params?.run?.characterId === CHAR,
    { r, ins: { character_id: ins?.character_id, characterIds: ins?.params?.characterIds, analysisUsd: ins?.params?.analysisUsd } });
  // attempt 2 of the same step (a declined row sent again): the first attempt's row exists → the cost is not carried twice
  const ctx2 = ctxFor(db, { runId: ctx.runId, stepId: ctx.stepId, attempt: 2, generationId: (i = 0) => uuidFrom("wf-gen", ctx.stepId, 2, i) });
  const r2 = (await node("model").start(ctx2, { model: M, prompt: "a cat", characterId: CHAR, analysisUsd: 0.004 })) as Any;
  const ins2 = genInserts(db).find((g: Any) => g.id === ctx2.generationId());
  check("K model (RB2): a second attempt whose first made a row → no analysisUsd on the new row (the LLM's cost counted once)",
    r2.ok && !!ins2 && !("analysisUsd" in ins2.params) && ins2.character_id === CHAR, { r2, params: ins2?.params && Object.keys(ins2.params) });
  // a second attempt whose first made NO row (a transient failure before the insert) → it carries the cost
  const db3 = freshDb();
  const c3 = ctxFor(db3, { attempt: 2 });
  const r3 = (await node("model").start(c3, { model: M, prompt: "a cat", analysisUsd: 0.004 })) as Any;
  check("K model (RB2): a second attempt whose first made no row → analysisUsd on this row", r3.ok && genInserts(db3)[0]?.params?.analysisUsd === 0.004, r3);
  // the provider's filter at the SUBMIT (a 4xx in its words, after the row was made) → declined
  reset();
  atlasGenAnswer = () => json(400, { code: 400, msg: "Content violates platform security policy and has been blocked" });
  const db4 = freshDb();
  const r4 = (await node("model").start(ctxFor(db4), { model: M, prompt: "a cat" })) as Any;
  check("K model (RB2): the submit refused in the filter's words → { ok: false, declined: true } (its row failed with the words); no transient",
    !r4.ok && r4.declined === true && !r4.transient && genInserts(db4).length === 1 && /violates platform security policy/.test(r4.error) && !/atlas/i.test(r4.error), r4);
  reset();
  atlasGenAnswer = () => json(400, { code: 400, msg: "prompt is too long" });
  const r5 = (await node("model").start(ctxFor(freshDb()), { model: M, prompt: "a cat" })) as Any;
  check("K model (RB2): another refused submit → not declined", !r5.ok && !r5.declined, r5);
  reset();
  // E1 (2026-10-12): the run core ran out of time before sending a file — its row failed, never submitted → transient
  // (a `retry: { on: "transient" }` step is sent again; the runner checks the row really is unsent)
  {
    const { RUN_WORDS } = await import("@/lib/models/run");
    const db6 = freshDb();
    const r6 = (await node("model").start(ctxFor(db6, { deadlineMs: Date.now() + 35_000 }), { model: "google/nano-banana-2/edit-developer", prompt: "a cat", images: [own("photo.jpg")] })) as Any;
    const row6 = db6.tables.generations?.[0];
    check("K model (E1): \"Ran out of time sending the files\" (the row failed before the provider got anything) → transient; nothing uploaded, nothing submitted",
      !r6.ok && r6.transient === true && r6.error === RUN_WORDS.late && row6?.status === "failed" && !row6?.provider_job_id &&
        !atlasCalls.some((c) => c.url.endsWith("/uploadMedia") || !!c.body), { r6, row: row6 && { status: row6.status, provider_job_id: row6.provider_job_id }, calls: atlasCalls.map((c) => c.url) });
  }
  // OF1 (2026-11-05): the model node hands the run core ctx.ownerIds — a picture under the former owner's id passes the core's
  // validate AND its re-check, the row stays the account's; without the set it is refused in the core's words, nothing sent
  {
    const EDIT = "google/nano-banana-2/edit-developer";
    const moved = `${S}/uploads/${OTHER}/photo.jpg`;
    files.set(moved, { bytes: PHOTO, type: "image/jpeg" });
    reset();
    const dbNo = freshDb();
    const no = (await node("model").start(ctxFor(dbNo), { model: EDIT, prompt: "a cat", images: [moved] })) as Any;
    const noCalls = atlasCalls.length;
    reset();
    const dbSet = freshDb();
    const yes = (await node("model").start(ctxFor(dbSet, { ownerIds: [UID, OTHER] }), { model: EDIT, prompt: "a cat", images: [moved] })) as Any;
    const row = dbSet.tables.generations?.[0];
    check("K model OF1: ctx.ownerIds reaches the run core — the former owner's picture is sent (the row the account's); without the set → 400 in the core's words, nothing sent",
      !no.ok && no.status === 400 && /own files/.test(no.error) && noCalls === 0 && !(dbNo.tables.generations ?? []).length &&
        yes.ok && row?.user_id === UID && atlasCalls.some((c) => c.url.endsWith("/uploadMedia")) && atlasCalls.some((c) => !!c.body), { no, yes, calls: atlasCalls.map((c) => c.url) });
    files.delete(moved);
  }
  // E3 (2026-10-12, phase-aw): a workflow step of a run a TOKEN made claims one job slot + its estimate atomically
  // (claim_spend) when it starts — no slot → the node defers (the step waits, nothing written); the cap → it fails in the
  // guard's words; ok → the row carries params.via.claim and the claim is closed after the insert
  {
    const M = "google/nano-banana-2/text-to-image-developer";
    const withRpc = (answer: (fn: string, args: Any) => Any) => {
      const d = freshDb() as Any;
      d.rpcCalls = [] as { fn: string; args: Any }[];
      d.rpc = async (fn: string, args: Any) => {
        d.rpcCalls.push({ fn, args });
        return { data: answer(fn, args), error: null };
      };
      return d as FakeDb & { rpcCalls: { fn: string; args: Any }[] };
    };
    const SLOT_FULL = { ok: false, reason: "in_flight", cap_usd: null, spent_usd: 0, cap_left_usd: null, in_flight: 2, max_in_flight: 2 };
    reset();
    const d1 = withRpc((fn) => (fn === "claim_spend" ? SLOT_FULL : { released: true }));
    const r1 = (await node("model").start(ctxFor(d1), { model: M, prompt: "a cat" })) as Any;
    check("K model (E3): the token's slots are full → deferred (the step waits), the guard's words, nothing written, nothing sent",
      !r1.ok && r1.deferred === true && r1.status === 429 && /2 jobs are in flight and this token allows 2 at a time/.test(r1.error) && genInserts(d1).length === 0 && !atlasCalls.some((c) => !!c.body) &&
        d1.rpcCalls[0]?.fn === "claim_spend" && d1.rpcCalls[0].args.p_token === VIA.token && d1.rpcCalls[0].args.p_in_flight_delta === 1, { r1, rpc: d1.rpcCalls });
    reset();
    const d2 = withRpc((fn) => (fn === "claim_spend" ? { ok: false, reason: "cap", cap_usd: 1, spent_usd: 0.99, cap_left_usd: 0.01, in_flight: 0, max_in_flight: null } : { released: true }));
    const r2 = (await node("model").start(ctxFor(d2), { model: M, prompt: "a cat" })) as Any;
    check("K model (E3): the cap → failed in the guard's words (not deferred, not transient), nothing written",
      !r2.ok && r2.deferred !== true && !r2.transient && r2.status === 402 && /^Today's cap for this token is \$1\.00/.test(r2.error) && genInserts(d2).length === 0, r2);
    reset();
    const CLAIM = "c1a1c1a1-0000-4000-8000-000000000001";
    const d3 = withRpc((fn) => (fn === "claim_spend" ? { ok: true, reason: null, claim_id: CLAIM, cap_usd: null, spent_usd: 0.04, cap_left_usd: null, in_flight: 1, max_in_flight: 3 } : { released: true }));
    const r3 = (await node("model").start(ctxFor(d3), { model: M, prompt: "a cat" })) as Any;
    const ins3 = genInserts(d3)[0];
    check("K model (E3): a slot free → the row carries via.claim (the row covers the claim), the claim closed after the insert",
      r3.ok && ins3?.params?.via?.claim === CLAIM && ins3.params.via.token === VIA.token && d3.rpcCalls.map((c) => c.fn).join() === "claim_spend,release_spend" &&
        d3.rpcCalls[1].args.p_claim === CLAIM, { r3, via: ins3?.params?.via, rpc: d3.rpcCalls.map((c) => c.fn) });
    reset();
    const d4 = withRpc(() => SLOT_FULL);
    const ctx4 = ctxFor(d4);
    const r4 = (await node("model").start({ ...ctx4, extraParams: { workflow: ctx4.workflowStamp } as NodeCtx["extraParams"] }, { model: M, prompt: "a cat" })) as Any;
    check("K model (E3): a run no token made (the app's) → no claim, started as before", r4.ok && d4.rpcCalls.length === 0 && genInserts(d4).length === 1, { r4, rpc: d4.rpcCalls });
  }
  {
    const { modelFileCount } = await import("@/lib/workflows/nodes/model");
    const pic = (i: number) => `${S}/uploads/u/pic-${i}.png`;
    check("MF model floor (E1): the Wan step's refers as [{ url, type }] counts its files (the system Video's shape — the first count missed them)",
      modelFileCount({ refers: [{ url: pic(1), type: "image" }, { url: pic(2), type: "image" }, { url: `${S}/uploads/u/clip.mp4`, type: "video" }] }) === 3 &&
        modelFileCount({ inputs: { refers: [{ url: pic(1), type: "image" }] } }) === 1);
  }
  reset();
}
{
  // ── character (RB2): Subject 1's picture ids — picked, else the ★ default ──
  reset();
  const db = freshDb();
  const r = (await node("character").start(ctxFor(db), { characters: [{ characterId: CHAR }] })) as Any;
  const ids = (role: string) => db.tables.character_assets.filter((a: Any) => a.character_id === CHAR && a.role === role);
  const def = (role: string) => (ids(role).find((a: Any) => a.is_default) ?? ids(role)[0])?.id;
  check("K character (RB2): refAssets = Subject 1's picture ids per role (the ★ defaults when nothing is picked) — startSwapJob's params.swap.refAssets",
    r.ok && same(r.outputs.refAssets, { face: def("face"), body: def("body"), expressions: def("expressions") }), r.outputs?.refAssets);
  {
    const refs = r.outputs?.references ?? {};
    const c0 = r.outputs?.job?.characters?.[0] ?? {};
    const urlOf = (p: Any) => (typeof p === "string" ? p : p?.url);
    check("K character (E1): references = Subject 1's pictures as a job records them — { assetId (the ★ default's), url } per role, the outfit when one is worn",
      ["face", "body", "expressions"].every((role) => refs[role]?.assetId === def(role) && refs[role]?.url === urlOf(c0[role])) &&
        (c0.outfit ? refs.outfit?.url === urlOf(c0.outfit) : !("outfit" in refs)) && !("props" in refs), refs);
  }
  const byUrl = (await node("character").start(ctxFor(db), { characters: [{ characterId: CHAR, refAssets: { body: ids("body")[0]?.url } }] })) as Any;
  check("K character (RB2): a version picked by its URL → its id", byUrl.ok && byUrl.outputs.refAssets.body === ids("body")[0]?.id, byUrl.outputs?.refAssets);
  const ok3 = (await node("character").start(ctxFor(db), { characters: [{ characterId: CHAR }], need: ["face", "body", "expressions"] })) as Any;
  const noBody = freshDb();
  noBody.tables.character_assets = noBody.tables.character_assets.filter((a: Any) => !(a.character_id === CHAR && a.role === "body"));
  const lack = (await node("character").start(ctxFor(noBody), { characters: [{ characterId: CHAR }], need: ["face", "body", "expressions"] })) as Any;
  const noNeed = (await node("character").start(ctxFor(noBody), { characters: [{ characterId: CHAR }] })) as Any;
  check("K character (RB2): `need` — every needed picture there → ok; one missing → refused in the swap's words (\"… has no body picture yet — this needs the face, body and expressions pictures.\"); without `need` the job goes on",
    ok3.ok && !lack.ok && lack.status === 400 && /^\S.* has no body picture yet — this needs the face, body and expressions pictures\.$/.test(lack.error) && noNeed.ok, { lack, noNeed: noNeed.ok });
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// AD. adaptive shapes (slice AD, 2026-10-08)
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
{
  const { llmShapeFor, modelShapeFor, gpuShapeFor } = await import("@/lib/workflows/nodes/index");
  const { hearsAudio, audioTooLong, LLM_MAX_AUDIO_SECONDS } = await import("@/lib/workflows/nodes/llm");
  const { getCatalogEntry } = await import("@/lib/models/catalog");
  const { getLlmModel } = await import("@/lib/workflows/llmCatalog");
  const ROUTES = await import("@/app/api/workflows/_lib/handlers");
  const names = (xs: { name: string }[]) => xs.map((f) => f.name);
  const keys = (xs: { key: string }[]) => xs.map((o) => o.key);
  const PROVIDER = /atlas|openrouter|runpod/i;

  // ── which kinds adapt ──
  check("AD llm, model and gpu declare shape + shapeBy (model · model · worker — RAW: the llm's one selector is its model); template, measure, character do not",
    typeof registry.llm.shape === "function" && same(registry.llm.shapeBy, ["model"]) && typeof registry.model.shape === "function" &&
    same(registry.model.shapeBy, ["model"]) && typeof registry.gpu.shape === "function" && same(registry.gpu.shapeBy, ["worker"]) &&
    ["template", "measure", "character"].every((k) => registry[k].shape === undefined && registry[k].shapeBy === undefined));
  check("AD the llm's base keeps every port (images / video / audio / response_format, each depending on the model; parts on every model) and stays open (\"*\")",
    ["images", "video", "audio", "response_format"].every((n) => registry.llm.inputs.find((f) => f.name === n)?.dependsOn?.[0] === "model") &&
    registry.llm.inputs.find((f) => f.name === "parts")?.dependsOn === undefined && registry.llm.inputs.find((f) => f.name === "parts")?.kind === "json" &&
    registry.llm.inputs.find((f) => f.name === "audio")?.accept === "audio" && registry.llm.inputs.some((f) => f.name === ANY_FIELD));

  // ── llm ──
  const GEM = "google/gemini-3.8-flash";
  const gem = llmShapeFor({ model: GEM, user: "Say hi" });
  check("AD llm · Gemini 3.8 Flash (reads pictures, watches video, hears audio, takes a schema): every port in the contract's order, the model named, the outputs with request / response",
    same(names(gem.inputs), ["model", "system", "user", "images", "video", "audio", "parts", "maxSeconds", "temperature", "max_tokens", "seed", "reasoning", "response_format", "usdOnRow", "vars"]) &&
    same(gem.model, { id: GEM, name: "Gemini 3.8 Flash", vendor: "Google", provider: "openrouter" }) && !gem.problems && !gem.refused &&
    same(keys(gem.outputs), ["text", "json", "usd", "model", "tokens", "request", "response"]) && gem.outputs.find((o) => o.key === "request")?.type === "json", names(gem.inputs));
  const sel = gem.inputs.find((f) => f.name === "model")!;
  check("AD llm: the selector carries the curated list as its options (value = id, label = the model's name); user required (no parts); no dependsOn left in a shape",
    same(sel.options?.map((o) => o.value), listLlmModels().map((m) => m.id)) && sel.options?.[0].label === "Gemini 3.8 Flash" &&
    gem.inputs.find((f) => f.name === "user")?.required === true && gem.inputs.every((f) => !f.dependsOn), sel.options);
  const withParts = llmShapeFor({ model: GEM, parts: "$steps.build.outputs.parts" });
  check("AD llm: a step with `parts` (a reference too) → `user` not required; parts is the step's json port",
    withParts.inputs.find((f) => f.name === "user")?.required === false && withParts.inputs.find((f) => f.name === "parts")?.kind === "json" && !withParts.refused, withParts.refused);
  const SON = "anthropic/claude-sonnet-5.5";
  const son = llmShapeFor({ model: SON, user: "x", audio: "$inputs.voice", video: "$inputs.clip" });
  check("AD llm · Claude Sonnet 5.5 (pictures only): images yes, NO video, NO audio port, parts yes — and the step's audio / video refused in words",
    names(son.inputs).includes("images") && !names(son.inputs).includes("video") && !names(son.inputs).includes("audio") && names(son.inputs).includes("response_format") && names(son.inputs).includes("parts") &&
    son.refused?.audio === "Claude Sonnet 5.5 does not take `audio` (it does not hear audio) — pick a model that does." &&
    son.refused?.video === "Claude Sonnet 5.5 does not take `video` (it does not watch video) — pick a model that does.", son.refused);
  const textOnly = listLlmModels({ all: true }).find((m) => !m.vision && !m.video && !hearsAudio(m) && m.structuredOutputs)!;
  const txt = llmShapeFor({ model: textOnly.id, user: "x", images: ["$inputs.a"] });
  check(`AD llm · a text-only model (${textOnly?.id}): no images, no video, no audio port; parts still; the pictures refused`,
    !!textOnly && !["images", "video", "audio"].some((n) => names(txt.inputs).includes(n)) && names(txt.inputs).includes("parts") && /does not take `images` \(it does not read pictures\)/.test(txt.refused?.images ?? ""), txt);
  const plainText = { ...getLlmModel(textOnly.id)!, id: "acme/words-1", name: "Words 1", vendor: "Acme", vision: false, video: false, structuredOutputs: false, modalities: { input: ["text"], output: ["text"] } };
  const pt = llmShapeFor({ model: "acme/words-1", user: "x", response_format: { type: "json_schema" }, video: "$inputs.v" }, (id) => (id === "acme/words-1" ? plainText : null));
  check("AD llm · a text-only model without structured outputs (stubbed catalog): no images / video / audio / response_format port; parts yes; response_format and video refused in words",
    !["images", "video", "audio", "response_format"].some((n) => names(pt.inputs).includes(n)) && names(pt.inputs).includes("parts") &&
    pt.refused?.response_format === "Words 1 does not take `response_format` (it cannot answer to a JSON schema) — pick a model that does." && /^Words 1 does not take `video`/.test(pt.refused?.video ?? ""), pt);
  const hearsAll = listLlmModels({ all: true }).filter((m) => hearsAudio(m));
  check("AD llm: the catalog's audio flag is the live input modality (Gemini 3.8 Flash hears; Claude Sonnet 5.5 does not); ≥ 1 model hears",
    hearsAll.length > 0 && hearsAudio(getLlmModel(GEM)!) && !hearsAudio(getLlmModel(SON)!), hearsAll.length);
  const ears = { ...plainText, id: "acme/ears-1", name: "Ears 1", modalities: { input: ["text", "audio"], output: ["text"] } };
  const ear = llmShapeFor({ model: "acme/ears-1", user: "x", response_format: { type: "json_schema" } }, (id) => (id === "acme/ears-1" ? ears : null));
  check("AD llm on a stubbed catalog: a model that only hears → audio is its one media port; no response_format port (it takes no schema) — refused in words",
    names(ear.inputs).includes("audio") && !names(ear.inputs).includes("images") && !names(ear.inputs).includes("video") && !names(ear.inputs).includes("response_format") &&
    /^Ears 1 does not take `response_format` \(it cannot answer to a JSON schema\)/.test(ear.refused?.response_format ?? "") && ear.model?.name === "Ears 1", ear);
  const tpl = llmShapeFor({ model: GEM, system: "You are {{who}}.", user: "Say {{word}} in {{ vars.lang }} — {{lang}} {{ word.0 }}", vars: { lang: "fr" }, who: "x", word: "hi", stray: 1 });
  const port = (n: string) => tpl.inputs.find((f) => f.name === n);
  check("AD llm: one value port per {{key}} of a literal user / system text (required unless vars has it), labelled {{key}}; a key no text names is refused",
    port("who")?.required === true && port("word")?.required === true && port("lang")?.required === false && port("who")?.label === "{{who}}" && port("who")?.kind === "json" &&
    !port("stray") && /`stray` is not a port of llm · Gemini 3\.8 Flash, and \{\{stray\}\} is not in its user or system text/.test(tpl.refused?.stray ?? ""), { inputs: names(tpl.inputs), refused: tpl.refused });
  const partsTpl = llmShapeFor({ model: GEM, parts: [{ text: "{{who}}" }], who: "x" });
  check("AD llm: a {{key}} inside parts is NOT a blank (parts are sent as written) — the key is refused", !partsTpl.inputs.some((f) => f.name === "who") && !!partsTpl.refused?.who, partsTpl.refused);
  const refUser = llmShapeFor({ model: SON, user: "$inputs.p", angle: "$inputs.a", audio: "$inputs.v" });
  check("AD llm: a user text that is a reference → every other key a value port (not required) — the model's ports excepted (audio still refused)",
    refUser.inputs.find((f) => f.name === "angle")?.required === false && !!refUser.refused?.audio && !refUser.refused?.angle, refUser.refused);
  const viaVarsRef = llmShapeFor({ model: GEM, user: "{{a}}", vars: "$steps.x.outputs.json" });
  check("AD llm: vars a reference → the {{key}} ports are not required", viaVarsRef.inputs.find((f) => f.name === "a")?.required === false);
  const old = llmShapeFor({ model: GEM, recipe: "wan.analysis", job: "$steps.who.outputs.job", prompt: "x", schema: { type: "object" }, output: "json" });
  check("AD llm (RAW): the gone fields are refused — recipe and its job as stray keys, prompt / schema / output with what replaced them; user then required",
    /^`recipe` is not a port of llm · Gemini 3\.8 Flash/.test(old.refused?.recipe ?? "") && /^`job` is not a port/.test(old.refused?.job ?? "") &&
    /^`prompt` is now `user`/.test(old.refused?.prompt ?? "") && /^`schema` is now `response_format`/.test(old.refused?.schema ?? "") && /^`output` is gone/.test(old.refused?.output ?? "") &&
    old.inputs.find((f) => f.name === "user")?.required === true && !names(old.inputs).includes("recipe"), old.refused);
  const blankPrompt = llmShapeFor({ model: GEM, user: "Improve: {{prompt}}", prompt: "$inputs.p" });
  check("AD llm: `prompt` as a {{blank}} of the user text is a value port, not the gone field", blankPrompt.inputs.find((f) => f.name === "prompt")?.label === "{{prompt}}" && !blankPrompt.refused, blankPrompt.refused);
  const noModel = llmShapeFor({ model: "nobody/nothing-1", user: "x" });
  check("AD llm problems: an unknown model → the selector only, the problem at `model`, model null, no outputs",
    noModel.problemAt === "model" && /^No LLM "nobody\/nothing-1" in the catalog/.test(noModel.problems?.[0] ?? "") && noModel.model === null && same(noModel.outputs, []) &&
    same(names(noModel.inputs), ["model"]), noModel);
  check("AD llm: no model = the default's ports (DEFAULT_LLM)", llmShapeFor({ user: "x" }).model?.id === DEFAULT_LLM && llmShapeFor({ model: "", user: "x" }).model?.id === DEFAULT_LLM);

  // ── model (getModel stubbed) ──
  const WAN = "alibaba/wan-3.0-prime/reference-to-video";
  const NANO = "google/nano-banana-2/edit-developer";
  const TTS = "elevenlabs/v3/text-to-speech";
  const fs = (name: string, kind: Any, more: Obj = {}): Any => ({ name, label: name, description: `The ${name}.`, kind, required: false, ...more });
  const stubModel = (id: string, fields: Any[], more: Obj = {}): Any => ({ ...getCatalogEntry(id)!, endpoint: "generateVideo", resultPath: "prediction", fields, exampleInputs: null, ...more });
  const loads: string[] = [];
  const stub = async (id: string): Promise<Any> => {
    loads.push(id);
    if (id === WAN) {
      return stubModel(WAN, [
        fs("model", "text", { required: true, hidden: true, forced: WAN }),
        fs("prompt", "textarea", { required: true, maxLength: 5000 }),
        fs("refers", "uploads", { accept: "any", maxItems: 9, itemObject: { urlKey: "url", typeKey: "type" } }),
        fs("resolution", "select", { default: "720p", options: [{ value: "480p", label: "480P" }, { value: "720p", label: "720P" }] }),
        fs("seed", "integer", { min: -1 }),
        fs("note", "text"),
        fs("enable_sync_mode", "boolean", { hidden: true, forced: false }),
      ]);
    }
    if (id === NANO) return stubModel(NANO, [fs("prompt", "textarea", { required: true }), fs("images", "uploads", { accept: "image", required: true })]);
    if (id === TTS) return stubModel(TTS, [fs("text", "textarea", { required: true })]);
    if (id === "google/nano-banana-2/text-to-image-developer") return stubModel(id, [fs("prompt", "textarea")], { unsupported: "it answers on a path we do not read" });
    return null;
  };
  const ws = await modelShapeFor({ model: WAN, prompt: "$steps.c.outputs.prompt", foo: 1 }, stub);
  check("AD model · Wan 3.0 (stubbed getModel): model + the schema's fields as they are (the hidden id / sync switch left out, a schema field named like the step's own dropped) + the step's own ports + `inputs` (hidden)",
    same(names(ws.inputs), ["model", "prompt", "refers", "resolution", "seed", "note", "characterId", "characterIds", "analysisUsd", "budget", "inputs"]) &&
    ws.inputs.find((f) => f.name === "inputs")?.hidden === true && same(ws.inputs[2], fs("refers", "uploads", { accept: "any", maxItems: 9, itemObject: { urlKey: "url", typeKey: "type" } })) &&
    ws.inputs[3].default === "720p" && ws.inputs[1].required === true && ws.inputs[5].description !== "The note." && same(loads, [WAN]), names(ws.inputs));
  check("AD model · a video model's outputs: video, videos, poster (its still), urls, url, usd, generationId; the model named; a field it lacks refused in words",
    same(keys(ws.outputs), ["video", "videos", "poster", "urls", "url", "usd", "generationId"]) && ws.outputs[2].type === "image" &&
    same(ws.model, { id: WAN, name: getCatalogEntry(WAN)!.name, vendor: getCatalogEntry(WAN)!.vendor, provider: "atlas" }) &&
    /^`alibaba\/wan-3\.0-prime\/reference-to-video` has no field `foo` — its fields: prompt, refers, resolution, seed/.test(ws.refused?.foo ?? ""), { outs: keys(ws.outputs), refused: ws.refused });
  check("AD model: the selector lists the curated models as options — in the agent's spelling (the provider's own as realstagram/…)",
    (ws.inputs[0].options?.length ?? 0) > 0 && ws.inputs[0].required === true && ws.inputs[0].widget === "model-pick" &&
    !PROVIDER.test(JSON.stringify(ws.inputs[0].options)) && ws.inputs[0].options!.some((o) => String(o.value).startsWith("realstagram/")), ws.inputs[0].options?.filter((o) => PROVIDER.test(JSON.stringify(o))));
  const img = await modelShapeFor({ model: NANO }, stub);
  const aud = await modelShapeFor({ model: TTS }, stub);
  check("AD model · outputs by kind: an image model → image, images (no poster); an audio model → audio, audios",
    same(keys(img.outputs), ["image", "images", "urls", "url", "usd", "generationId"]) && same(keys(aud.outputs), ["audio", "audios", "urls", "url", "usd", "generationId"]) &&
    names(aud.inputs).includes("text") && aud.inputs.find((f) => f.name === "text")?.required === true, { img: keys(img.outputs), aud: keys(aud.outputs) });
  const bag = await modelShapeFor({ model: WAN, inputs: { prompt: "x" } }, stub);
  const bagRef = await modelShapeFor({ model: WAN, inputs: "$steps.p.outputs.json" }, stub);
  check("AD model: a required field given inside `inputs` (or `inputs` a reference) is no longer required",
    bag.inputs.find((f) => f.name === "prompt")?.required === false && bagRef.inputs.find((f) => f.name === "prompt")?.required === false);
  const none = await modelShapeFor({}, stub);
  const unknownM = await modelShapeFor({ model: "nobody/model-x" }, stub);
  const unsup = await modelShapeFor({ model: "google/nano-banana-2/text-to-image-developer" }, stub);
  check("AD model problems: no model / an unknown one / one we cannot run → the selector only + the problem at `model`",
    same(names(none.inputs), ["model"]) && /Pick a model/.test(none.problems?.[0] ?? "") && same(names(unknownM.inputs), ["model"]) && /^No model `nobody\/model-x` in the catalog/.test(unknownM.problems?.[0] ?? "") &&
    unknownM.problemAt === "model" && /cannot be run here: it answers on a path we do not read/.test(unsup.problems?.[0] ?? ""), { none, unknownM: unknownM.problems, unsup: unsup.problems });
  const unread = await modelShapeFor({ model: "bytedance/seedance-2.0-mini/image-to-video" }, async () => null);
  const thrown = await modelShapeFor({ model: WAN }, async () => {
    throw new Error("down");
  });
  check("AD model: a schema that cannot be read right now → the base (open \"*\"), the kind's outputs + \"*\", and a note — not a problem",
    !unread.problems && names(unread.inputs).includes(ANY_FIELD) && keys(unread.outputs).includes("video") && keys(unread.outputs).includes(ANY_FIELD) && /could not be read right now/.test(unread.note ?? "") &&
    !thrown.problems && /could not be read/.test(thrown.note ?? ""), { unread, thrown: thrown.note });
  const agentSpelled = await modelShapeFor({ model: "realstagram/image-upscaler" }, async (id) => stubModel(id, [fs("image", "upload", { accept: "image", required: true })]));
  check("AD model: the agent's realstagram/… spelling is the catalog's own id; the words never name the provider",
    !agentSpelled.problems && names(agentSpelled.inputs).includes("image") && !PROVIDER.test(JSON.stringify({ r: agentSpelled.refused, p: agentSpelled.problems, n: unknownM.problems })), agentSpelled.problems);

  // ── gpu ──
  const gs = gpuShapeFor({});
  const gq = gpuShapeFor({ worker: "qwen21-bfs", canvas: "$inputs.photo", sharpness: 3 });
  const gn = gpuShapeFor({ worker: "flux-9000" });
  check("AD gpu: worker (absent = qwen21-bfs) + the worker's inputs from runpod.json (EX1: AR1's solo / full gone) + the node's own fields; the worker's outputs; a key it lacks refused",
    same(names(gs.inputs), ["worker", "canvas", "head", "body", "expressions", "clothing", "extras", "prompt", "seed", "batch", "steps", "lutStrength", "megapixels", "characterId", "refAssets", "outfitId", "task", "promptMeta"]) &&
    same(gs.inputs.slice(1, 13), RUNPOD_WORKERS["qwen21-bfs"].inputs) && same(keys(gs.outputs), ["graded", "raw", "image", "seed"]) && same(gs.model, { id: "qwen21-bfs", name: "Qwen 2.1 swap", provider: "runpod" }) &&
    /`sharpness` is not a field of the Qwen 2\.1 swap worker/.test(gq.refused?.sharpness ?? "") && same(names(gn.inputs), ["worker"]) && gn.problemAt === "worker" && /No GPU worker "flux-9000"/.test(gn.problems?.[0] ?? ""), { gs: names(gs.inputs), gn });

  // ── the validator on the REAL registry (resolveShapes; the model's schema through getModel → the saved fixture) ──
  const audioDef = (model: string): Any => ({
    name: "Transcribe", version: 1,
    inputs: [{ key: "voice", type: "audio", required: true }],
    steps: [{ key: "hear", kind: "llm", with: { model, user: "Write down what is said.", audio: "$inputs.voice" } }],
    outputs: [{ key: "text", from: "$steps.hear.outputs.text" }],
  });
  const vSon = await validateDefinition(audioDef(SON), registry, { resolveShapes: true });
  check("AD validate (resolveShapes): `audio` on Claude Sonnet 5.5 → the error at steps[0].with.audio: \"Claude Sonnet 5.5 does not take `audio` …\"",
    !vSon.ok && vSon.errors.length === 1 && vSon.errors[0].path === "steps[0].with.audio" && /^Claude Sonnet 5\.5 does not take `audio`/.test(vSon.errors[0].message), vSon);
  const vGem = await validateDefinition(audioDef(GEM), registry, { resolveShapes: true });
  const vStatic = validateDefinition(audioDef(SON), registry);
  check("AD validate: the same step on Gemini 3.8 Flash (hears audio) → valid; and statically (no resolveShapes) the base takes it, as before",
    vGem.ok && !vGem.notes && !(vStatic instanceof Promise) && vStatic.ok, { vGem, vStatic });
  const vRef = await validateDefinition({ ...audioDef(SON), inputs: [{ key: "voice", type: "audio" }, { key: "m", type: "text" }], steps: [{ key: "hear", kind: "llm", with: { model: "$inputs.m", user: "x", audio: "$inputs.voice" } }] }, registry, { resolveShapes: true });
  check("AD validate: the model a reference → the base + a note at steps[0].with.model", vRef.ok && vRef.notes?.[0].path === "steps[0].with.model", vRef);
  const modelDef: Any = {
    name: "Clip", version: 1, inputs: [{ key: "p", type: "text" }],
    steps: [{ key: "v", kind: "model", with: { model: WAN, prompt: "$inputs.p", foo: 1, resolution: "720p" } }, { key: "w", kind: "template", with: { renderer: "text", text: "$steps.v.outputs.image" } }],
    outputs: [{ key: "video", from: "$steps.v.outputs.video" }, { key: "poster", from: "$steps.v.outputs.poster" }],
  };
  const vModel = await validateDefinition(modelDef, registry, { resolveShapes: true });
  check("AD validate: a model step against the model's own schema — a field it lacks (`foo`) and an output a video model does not make (`image`); video + poster read fine",
    !vModel.ok && same(vModel.errors.map((e) => e.path).sort(), ["steps[0].with.foo", "steps[1].with.text"]) &&
    /`alibaba\/wan-3\.0-prime\/reference-to-video` has no field `foo`/.test(vModel.errors.find((e) => e.path === "steps[0].with.foo")?.message ?? "") &&
    /has no output "image"/.test(vModel.errors.find((e) => e.path === "steps[1].with.text")?.message ?? ""), vModel);
  check("AD validate: the same definition statically → valid (the base is open)", (validateDefinition(modelDef, registry) as Any).ok);
  // builtins.ts validates the four against the registry when it loads; while the RAW system workflows are being written
  // (slice S3, the same wave) a version-2 built-in that still names a gone field fails to load — that one case is a SKIP
  // naming the reason (scripts/workflows-builtins-golden.mts is the built-ins' own gate), anything else a failure
  let BUILTINS: Record<string, unknown> | null = null;
  let builtinsWhy = "";
  try {
    ({ BUILTINS } = await import("@/lib/workflows/builtins"));
  } catch (e) {
    builtinsWhy = e instanceof Error ? e.message : String(e);
  }
  if (BUILTINS) {
    const shaped = await Promise.all(Object.entries(BUILTINS).map(async ([slug, def]) => [slug, await validateDefinition(def, registry, { resolveShapes: true })] as const));
    // SD1 (2026-10-15): five — + Video · Seedance 2.5; AR2 (2026-10-24): six — + Image · Edit, whose model step's model is its
    // `model` input: checked against the node's base, ONE note at that field (its exact ports are known when the run reaches it)
    const notesOf = (v: Any) => (v.notes ?? []).map((n: Any) => n.path);
    check("AD the six built-ins validate on their EXACT ports (resolveShapes; their models' schemas = the saved fixtures) — no errors; no notes but Image · Edit's one (its model is an input)",
      shaped.length === 6 && shaped.every(([slug, v]) => v.ok && (slug === "image-edit" ? same(notesOf(v), ["steps[4].with.model"]) : !v.notes)),
      shaped.filter(([slug, v]) => !v.ok || (slug === "image-edit" ? !same(notesOf(v), ["steps[4].with.model"]) : v.notes)).map(([slug, v]) => ({ slug, notes: (v as Any).notes, errors: (v as Any).errors })));
  } else if (/^The built-in workflow "builtin:/.test(builtinsWhy)) {
    skip("AD the four built-ins validate on their EXACT ports", `builtins.ts does not load yet (S3 rewrites the system workflows): ${builtinsWhy.slice(0, 240)}`);
  } else check("AD the built-ins module loads", false, builtinsWhy);

  // ── the listings with the real registry ──
  const routeWan = await ROUTES.nodesListing(registry, { model: WAN });
  const rw = routeWan[0] as Any;
  const fld = (n: string) => rw.inputs.find((f: Any) => f.name === n);
  check("AD the routes' listing (the canvas) with model=<a provider model>: its schema's fields to draw — kind, accept, options, default, label — and the outputs by kind",
    same(routeWan.map((n: Any) => n.kind), ["model", "llm"]) && rw.model.name === getCatalogEntry(WAN)!.name && fld("prompt")?.kind === "textarea" && fld("prompt")?.required === true &&
    fld("refers")?.kind === "uploads" && typeof fld("refers")?.accept === "string" && fld("resolution")?.kind === "select" && (fld("resolution")?.options?.length ?? 0) > 1 &&
    fld("resolution")?.default !== undefined && typeof fld("resolution")?.label === "string" && !fld("model")?.hidden && !rw.inputs.some((f: Any) => f.hidden) &&
    same(rw.outputs.map((o: Any) => o.key), ["video", "videos", "poster", "urls", "url", "usd", "generationId"]) &&
    // PV1: the provider named as data only — the shaped model's `provider` (its id, never cleaned); nothing else names it
    rw.model.provider === "atlas" && !PROVIDER.test(JSON.stringify(routeWan.map((n: Any) => ({ ...n, model: n.model ? { ...n.model, provider: undefined } : n.model })))),
    { kinds: routeWan.map((n: Any) => n.kind), inputs: rw.inputs?.map((f: Any) => [f.name, f.kind, f.accept, f.default]) });
  const routeGpu = await ROUTES.nodesListing(registry, { worker: "qwen21-bfs" });
  check("AD the routes' listing with worker=qwen21-bfs: the gpu kind alone, the worker's fields (EX1: 18 — AR1's solo / full gone)", routeGpu.length === 1 && (routeGpu[0] as Any).kind === "gpu" && (routeGpu[0] as Any).inputs.length === 18);
  const routeBase = await ROUTES.nodesListing(registry);
  const mine = routeBase.filter((n: Any) => !OTHER_KINDS.includes(n.kind)) as Any[];
  check("AD the routes' listing without a selector: every kind's base, the adaptive three flagged with the sentence (S1's script aside)",
    same(mine.map((n) => n.kind), KINDS) && mine.filter((n) => n.adaptive).map((n) => n.kind).join() === "llm,model,gpu" &&
    /model=<id>/.test(mine.find((n) => n.kind === "llm")?.ports) && /worker=<id>/.test(mine.find((n) => n.kind === "gpu")?.ports), routeBase.map((n: Any) => [n.kind, n.adaptive]));

  // ── the audio call path (the chat stub; real ffmpeg) ──
  ff(["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=16000", "-t", "1", "-c:a", "pcm_s16le", join(tmp, "tone.wav")]);
  ff(["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=16000", "-t", "1", "-c:a", "aac", join(tmp, "tone.m4a")]);
  ff(["-f", "lavfi", "-i", "anullsrc=r=8000:cl=mono", "-t", String(LLM_MAX_AUDIO_SECONDS + 1), "-c:a", "libmp3lame", "-b:a", "8k", join(tmp, "long.mp3")]);
  ff(["-f", "lavfi", "-i", "testsrc=size=32x32:rate=5", "-f", "lavfi", "-i", "sine=frequency=330:sample_rate=16000", "-t", "1", "-c:v", "mpeg4", "-c:a", "aac", "-shortest", join(tmp, "talk.mp4")]);
  const WAV = readFileSync(join(tmp, "tone.wav"));
  files.set(own("tone.wav"), { bytes: WAV, type: "audio/wav" });
  files.set(own("tone.m4a"), { bytes: readFileSync(join(tmp, "tone.m4a")), type: "audio/mp4" });
  files.set(own("long.mp3"), { bytes: readFileSync(join(tmp, "long.mp3")), type: "audio/mpeg" });
  files.set(own("talk.mp4"), { bytes: readFileSync(join(tmp, "talk.mp4")), type: "video/mp4" });
  files.set(own("notes.txt"), { bytes: Buffer.from("not a sound at all"), type: "text/plain" });
  const L = node("llm");
  reset();
  orAnswer = orText("A tone.");
  let r = (await L.start(ctxFor(freshDb()), { user: "What do you hear?", audio: own("tone.wav") })) as Any;
  let parts = orCalls.length ? userParts(orCalls[0]) : [];
  check("AD audio: a WAV goes AS IT IS — [the prompt, an input_audio part { data: the file's base64, format wav }] on the default model (it hears audio)",
    r.ok && parts.length === 2 && parts[0].text === "What do you hear?" && parts[1].type === "input_audio" && parts[1].input_audio.format === "wav" &&
    parts[1].input_audio.data === WAV.toString("base64") && (orCalls[0] as Any).model === DEFAULT_LLM && r.outputs.text === "A tone.", parts.map((p: Any) => p.type));
  for (const [name, file] of [["an M4A", "tone.m4a"], ["a clip's sound (MP4)", "talk.mp4"]] as const) {
    reset();
    orAnswer = orText("ok");
    r = (await L.start(ctxFor(freshDb()), { user: "x", audio: own(file) })) as Any;
    parts = orCalls.length ? userParts(orCalls[0]) : [];
    const data = parts[1]?.input_audio?.data ?? "";
    const head = Buffer.from(data, "base64").subarray(0, 3);
    check(`AD audio: ${name} → re-encoded to an mp3 for the call (format mp3, the bytes an MP3)`,
      r.ok && parts[1]?.type === "input_audio" && parts[1].input_audio.format === "mp3" && (head.toString("latin1") === "ID3" || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)), { ok: r.ok, err: r.error, fmt: parts[1]?.input_audio?.format });
  }
  reset();
  orAnswer = orText("pictures, a clip and a sound");
  r = (await L.start(ctxFor(freshDb()), { user: "All of it", images: [own("photo.jpg")], video: own("clip.mp4"), audio: own("tone.wav") })) as Any;
  parts = orCalls.length ? userParts(orCalls[0]) : [];
  check("AD audio: with pictures and a clip → [text, image, video, audio] in that order", r.ok && same(parts.map((p: Any) => p.type), ["text", "image_url", "video_url", "input_audio"]), parts.map((p: Any) => p.type));
  const refusedAudio = async (name: string, w: Obj, re: RegExp, fetchedOk = false) => {
    reset();
    orAnswer = orText("should not be called");
    const x = (await L.start(ctxFor(freshDb()), w)) as Any;
    check(`AD audio refused, nothing sent: ${name}`, !x.ok && x.status === 400 && re.test(x.error ?? "") && orCalls.length === 0 && (fetchedOk || storageGets.length === 0), x);
  };
  await refusedAudio("a model that does not hear (Claude Sonnet 5.5) — before any fetch", { user: "x", model: SON, audio: own("tone.wav") }, /^Claude Sonnet 5\.5 does not hear audio — pick a model that does\.$/);
  await refusedAudio("another user's file — before any fetch", { user: "x", audio: `${S}/uploads/${OTHER}/a.wav` }, /own files/);
  // OF1 (2026-11-05): with ctx.ownerIds the former owner's files pass the own-file check (the fake storage then 404s the ones it does
  // not hold — any words but the own-file ones); the clip it holds goes through to the call
  {
    const set = { ownerIds: [UID, OTHER] };
    reset();
    orAnswer = orText("should not be called");
    const img = (await L.start(ctxFor(freshDb(), set), { user: "x", images: [`${S}/uploads/${OTHER}/a.png`] })) as Any;
    reset();
    orAnswer = orText("should not be called");
    const snd = (await L.start(ctxFor(freshDb(), set), { user: "x", audio: `${S}/uploads/${OTHER}/a.wav` })) as Any;
    reset();
    orAnswer = orText("she turns");
    const part = (await L.start(ctxFor(freshDb(), set), { parts: [{ text: "x" }, { file: `${S}/uploads/${OTHER}/clip.mp4` }] })) as Any;
    check("L OF1 ctx.ownerIds [me, former owner]: a picture / a sound / a part under the former owner's id pass the own-file check (no own-file words); the clip it holds reaches the call",
      !img.ok && !/own files/.test(img.error ?? "") && !snd.ok && !/own files/.test(snd.error ?? "") && part.ok && orCalls.length === 1, { img, snd, part });
  }
  await refusedAudio("not a URL", { user: "x", audio: 5 }, /sound file's URL/);
  await refusedAudio(`over ${LLM_MAX_AUDIO_SECONDS / 60} minutes → the words`, { user: "x", audio: own("long.mp3") }, new RegExp(`^The audio is 601(\\.\\d)? s long; a step takes at most 10 minutes \\(600 s\\)\\.$`), true);
  await refusedAudio("a clip with no sound track", { user: "x", audio: own("clip.mp4") }, /does the file have a sound track/, true);
  await refusedAudio("not a sound file", { user: "x", audio: own("notes.txt") }, /must be a sound file/, true);
  check("AD audio: the words for a long sound", audioTooLong(612.34) === "The audio is 612.3 s long; a step takes at most 10 minutes (600 s).");
  check("AD audio: a step with a sound needs 15 s left to start (RAW's rule: only a clip asks for 45 s)", llmMinStartLeftMs({ user: "x", audio: own("tone.wav") }) === 15_000 && llmMinStartLeftMs({ user: "x" }) === 15_000);
  const e0 = L.estimate({ user: "x" });
  const e1 = L.estimate({ user: "x", audio: own("tone.wav") });
  check("AD audio: the estimate counts a sound (≈ 2 min of audio tokens), still pure", e1.usd > e0.usd && same(e1, L.estimate({ user: "x", audio: own("tone.wav") })), { e0, e1 });

  // ── the model node's poster ──
  const vurl = `${S}/characters/${UID}/${CHAR}/videos/g1/output_0.mp4`;
  const runP = (kind: string, url: string): Any => ({ model: WAN, name: "Wan", kind, task: "", endpoint: "generateVideo", resultPath: "prediction", inputs: {}, estimate: { usd: 0.5, row: "", unit: "/s", units: 5, estimated: false, text: "" }, note: null, characterId: null, vertical: [], outputs: [{ url, contentType: "video/mp4", bytes: 1, nsfw: false }] });
  const sv = (await node("model").onSettle!([{ id: "g1", status: "completed", params: { run: runP("video", vurl), atlasUsd: 0.5 }, image_urls: [vurl], error: null }], ctxFor(freshDb()))) as Any;
  const iurl = `${S}/characters/${UID}/${CHAR}/images/g2/output_0.png`;
  const si = (await node("model").onSettle!([{ id: "g2", status: "completed", params: { run: runP("image", iurl), atlasUsd: 0.03 }, image_urls: [iurl], error: null }], ctxFor(freshDb()))) as Any;
  check("AD model onSettle: a video → `poster` = the still beside it (<video>.poster.jpg); a picture → no poster key",
    sv.ok && sv.outputs.poster === `${vurl}.poster.jpg` && sv.outputs.video === vurl && si.ok && !("poster" in si.outputs) && si.outputs.image === iurl, { sv, si });

  // ── the character node's own pictures as ports (Daniel, 2026-10-08: face / body / expressions only) ──
  const cn = node("character");
  const outT = Object.fromEntries(cn.outputs.map((o) => [o.key, o.type]));
  check("AD character: outputs image1 / image2 / image3 + face / body / expressions (type image) beside job / refs / settings / characterId — no outfit / background / image4",
    ["image1", "image2", "image3", "face", "body", "expressions"].every((k) => outT[k] === "image") && ["job", "refs", "settings", "characterId", "characterIds", "refAssets"].every((k) => k in outT) &&
    !["image4", "outfit", "background"].some((k) => k in outT), outT);
  const cdb = freshDb();
  const urlOf = (c: string, role: string) => {
    const xs = cdb.tables.character_assets.filter((a: Any) => a.character_id === c && a.role === role);
    return (xs.find((a: Any) => a.is_default) ?? xs[0])?.url ?? null;
  };
  const ce = (await cn.start(ctxFor(cdb), { characters: [{ characterId: CHAR }] })) as Any;
  check("AD character: the ports filled from the character's pictures in role order (the ★ defaults), the role names the same URLs, on our storage",
    ce.ok && ce.outputs.image1 === urlOf(CHAR, "face") && ce.outputs.image2 === urlOf(CHAR, "body") && ce.outputs.image3 === urlOf(CHAR, "expressions") &&
    ce.outputs.face === ce.outputs.image1 && ce.outputs.body === ce.outputs.image2 && ce.outputs.expressions === ce.outputs.image3 &&
    [1, 2, 3].every((n) => String(ce.outputs[`image${n}`]).startsWith(`${S}/characters/${UID}/`)) && !!ce.outputs.job, ce.outputs && { i1: ce.outputs.image1, i2: ce.outputs.image2, i3: ce.outputs.image3 });
  const cm = (await cn.start(ctxFor(cdb), { characters: [{ characterId: CHAR2 }] })) as Any;
  check("AD character: a character with a face only → image1 its face, image2 / image3 null", cm.ok && cm.outputs.image1 === urlOf(CHAR2, "face") && cm.outputs.image2 === null && cm.outputs.image3 === null && cm.outputs.body === null, cm.outputs && { i1: cm.outputs.image1, i2: cm.outputs.image2 });
  const wired = (images: unknown[]): Any => ({
    name: "Paris", version: 1,
    inputs: [{ key: "character", type: "character", required: true }, { key: "clip", type: "video" }],
    steps: [
      { key: "who", kind: "character", with: { characters: [{ characterId: "$inputs.character" }] } },
      { key: "edit", kind: "model", with: { model: NANO, prompt: "Put her in Paris.", images } },
      { key: "ref", kind: "model", with: { model: WAN, prompt: "She waves.", refers: [{ url: "$steps.who.outputs.face", type: "image" }] } },
    ],
    outputs: [{ key: "picture", from: "$steps.edit.outputs.image" }, { key: "video", from: "$steps.ref.outputs.video" }],
  });
  const vw = await validateDefinition(wired(["$steps.who.outputs.image1", "$steps.who.outputs.image2"]), registry, { resolveShapes: true });
  check("AD a definition wiring $steps.who.outputs.image1 / image2 into a model's picture list (and face into Wan's refers) validates — on the exact ports and statically",
    vw.ok && !vw.notes && (validateDefinition(wired(["$steps.who.outputs.image1"]), registry) as Any).ok, vw);
  const vc = await validateDefinition(wired(["$steps.who.outputs.image1", "$inputs.clip"]), registry, { resolveShapes: true });
  check("AD … a clip in that picture list → the error at its entry", !vc.ok && vc.errors.length === 1 && vc.errors[0].path === "steps[1].with.images[1]" && /\$inputs\.clip is a video; "images" of model · .* takes a list of images/.test(vc.errors[0].message), vc);
}

// ── E3 (2026-10-12): validation rule 13 — the picture pre-flight before a paid step (docs/HAIRLINE_2026-10.md §5.5 (10)) ──
{
  const { setPictureProbe } = await import("@/lib/picturePreflight");
  const probed: string[] = [];
  setPictureProbe(async (u) => {
    probed.push(u);
    if (/broken/.test(u)) throw new Error("HTTP 503");
    return /tiny/.test(u) ? { format: "jpeg", width: 200, height: 200 } : /\.heic$/.test(u) ? { format: "heic", width: null, height: null } : { format: "jpeg", width: 1080, height: 1350 };
  });
  const NB = "google/nano-banana-2/edit-developer";
  const def = (extra: Any[] = []): Any => ({
    name: "Edit", version: 1, inputs: [{ key: "photo", type: "image", required: true }],
    steps: [{ key: "edit", kind: "model", with: { model: NB, prompt: "Put her in Paris.", images: ["$inputs.photo"] } }, ...extra],
    outputs: [{ key: "picture", from: "$steps.edit.outputs.image" }],
  });
  const v = (photo: string, o: Any = {}) => validateDefinition(def(o.extra), registry, { resolveShapes: true, userId: UID, sampleInputs: { photo }, ...o.opts });
  const good = await v(own("big.jpg"));
  check("E3 rule 13: a JPEG 1080 × 1350 going to a paid step → valid; the picture was read", good.ok && probed.includes(own("big.jpg")), good);
  const tiny = await v(own("tiny.jpg"));
  check("E3 rule 13: 200 × 200 → an error ON the paid step's field, in the sentence (never upscaled), before anything runs",
    !tiny.ok && tiny.errors.length === 1 && tiny.errors[0].path === "steps[0].with.images" &&
      tiny.errors[0].message === "This picture is 200 × 200 px; a picture must be at least 240 × 240 px. It is never upscaled for you — use a larger one. (tiny.jpg)", tiny);
  const heic = await v(own("x.heic"));
  check("E3 rule 13: a HEIC → the format sentence", !heic.ok && /This picture is HEIC; the models take JPEG, PNG or WebP/.test(heic.errors[0]?.message ?? ""), heic);
  const broken = await v(own("broken.jpg"));
  check("E3 rule 13: a picture that cannot be read → valid with a note at the field (not a guess)", broken.ok && broken.notes?.some((n) => n.path === "steps[0].with.images" && /could not be read \(HTTP 503\)/.test(n.message)) === true, broken);
  probed.length = 0;
  const noUser = await validateDefinition(def(), registry, { resolveShapes: true, sampleInputs: { photo: own("tiny.jpg") } });
  check("E3 rule 13: without a user (no own-storage rule) nothing is read", probed.length === 0 && (noUser as Any).ok !== undefined, noUser);
  probed.length = 0;
  const free = await validateDefinition({ name: "Look", version: 1, inputs: [{ key: "photo", type: "image", required: true }],
    steps: [{ key: "look", kind: "llm", with: { user: "What is in it?", images: ["$inputs.photo"] } }], outputs: [{ key: "t", from: "$steps.look.outputs.text" }] }, registry,
    { resolveShapes: true, userId: UID, sampleInputs: { photo: own("tiny.jpg") } });
  check("E3 rule 13: a FREE step (an llm reading the picture) is not pre-flighted", free.ok && probed.length === 0, free);
  setPictureProbe(null);
}

check("QP1: the run core asked the free quote (no answer here: the list's figures stand)", quoteAsks > 0, quoteAsks);
check("no fetch went anywhere unstubbed", unknown.length === 0, unknown);
rmSync(tmp, { recursive: true, force: true });
console.log(`\n${pass}/${pass + fails.length} passed${skips.length ? ` · ${skips.length} skipped (another slice's work in progress):\n  ${skips.join("\n  ")}` : ""}${fails.length ? `\n${fails.length} FAILED:\n  ${fails.join("\n  ")}` : ""}`);
process.exit(fails.length ? 1 : 0);
