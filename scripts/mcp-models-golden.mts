// MCP models golden (docs/MODELS.md §3 C, opus5-changes/2026-10-07-models/c-mcp) — offline, free, NO network: every
// fetch throws (nothing here may call out), the database is an in-memory fake (it reads the JSON paths the selects
// name), the catalog / validate / run cores are fakes injected at registerModels' deps, the guard is a fake that logs.
//   A  the pure parts: noProvider / agentModelId / catalogModelId / agentJobRef, priceView, entryView, fieldView,
//      exampleView, readmeView, estimateRule, shortData / echoInputs
//   B  tools/list: exactly the three, every field described, the annotations, NO provider name anywhere in it
//   C  list_models: the curated default, all, each kind, vertical any / ecommerce, query, prices_as_of, the long-list rule
//   D  model_info: hidden fields omitted, the tiers, the example (placeholders), the readme (scrubbed), unknown, unsupported
//   E  run_model: unknown model, bad inputs (no fetch, no write, no guard), unsupported, a foreign character, dry_run
//      (nothing written, the key's NAME read — never the key), no key, the guard's refusals (nothing after them), the
//      order slot → spend → stamp → start, the stamp and the claim id handed to the core, the skipped twin, the core's
//      409 → skipped, allow_repeat, the core's refusals in words, an input-length model measured before the estimate
//   F  read.ts: list_jobs {mode: "model"}, get_job on a run row (kind, run, every output, the agent's id, the ref),
//      wait_for_job's hint on a running run
//   G  atlas.ts weekSpendByKey counts a run row; guard.ts rowSpendUsd on a run row completed / failed / running
//   H  presign_upload takes audio/* (≤ 50 MB, uploads only) — a run_model voice track need not be a data: URI
//   P  PV1 (2026-10-30): list_models { provider } (the default as before + provider "atlas"; openrouter: the curated
//      language models, all: 375, query; runpod: the worker; any), model_info on a language model (its inputs, run_with =
//      run_workflow + the one-step definition) / a bare id / the worker / an unknown llm: id, run_model refusing a language
//      model and the worker in words, before anything
//   Z  no answer of this golden names the provider (every model-tool answer whole; a run row's own fields) — PV1: but as
//      data (a `provider` field, the provider enum)
//   npx tsx scripts/mcp-models-golden.mts        exit 0 = all passed; otherwise the failures, exit 1

// throwaway config, set before anything reads it — nothing here is a real key
process.env.ATLAS_KEY_SECRET = "mcp-models-golden-throwaway-secret";
process.env.OPENROUTER_API_KEY = "golden-openrouter-not-a-key";
delete process.env.ATLAS_WEBHOOK_BASE_URL;
delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
// presign_upload signs locally (section H): throwaway R2 settings, set before the lazy r2Client is made; no request is sent
process.env.R2_ENDPOINT = "https://golden-account.r2.cloudflarestorage.com";
process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "golden-access-key";
process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "golden-secret-key";
delete process.env.R2_BUCKET;

let fetched: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  fetched.push(url);
  throw new Error(`golden: no network (${url})`);
}) as typeof fetch;

const models = await import("@/lib/mcp/tools/models");
const read = await import("@/lib/mcp/tools/read");
const act = await import("@/lib/mcp/tools/act");
const { weekSpendByKey } = await import("@/lib/mcp/tools/atlas");
const { rowSpendUsd } = await import("@/lib/mcp/guard");
const { McpRefusal } = await import("@/lib/mcp/types");
const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const { createHash } = await import("node:crypto");
const { presignUpload, PRESIGN_MAX_AUDIO_BYTES } = await import("@/lib/mcp/presign");
import { z } from "zod";
import type { CatalogEntry, CatalogModel, FieldSpec, ModelEstimate, PriceRow } from "@/lib/models/types";

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  if (ok) pass++;
  else fails.push(`${name}${d ? ` — ${d.slice(0, 600)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && d ? ` — ${d.slice(0, 600)}` : ""}`);
}
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : isObj(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canon(x)])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const log: string[] = [];
const at = (s: string) => log.findIndex((l) => l === s || l.startsWith(s));
/** the provider's name in any spelling */
const PROVIDER = /atlas/i;

// ── the fake database (supabase-js's builder, the parts these paths use; selects read "alias:col->a->>b") ──────
type Row = Obj;
function pick(row: Row, expr: string): unknown {
  const m = /^(\w+)((?:->>?\w+)*)$/.exec(expr.trim());
  if (!m) return row[expr.trim()];
  let v: unknown = row[m[1]];
  const steps = [...m[2].matchAll(/->(>?)(\w+)/g)];
  steps.forEach((s, i) => {
    v = isObj(v) ? v[s[2]] : undefined;
    if (i === steps.length - 1 && s[1] === ">" && v !== undefined && v !== null) v = typeof v === "object" ? JSON.stringify(v) : String(v);
  });
  return v === undefined ? null : v;
}
function project(row: Row, cols: string | undefined): Row {
  if (!cols || cols.trim() === "*") return row;
  const out: Row = {};
  for (const part of cols.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = /^(?:(\w+):)?(.+)$/.exec(part)!;
    const expr = m[2];
    out[m[1] ?? expr.replace(/->.*/, "")] = pick(row, expr);
  }
  return out;
}
class FakeDb {
  tables: Record<string, Row[]> = { generations: [], characters: [], provider_keys: [] };
  writes: { table: string; op: string }[] = [];
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private filters: ((r: Row) => boolean)[] = [];
  private payload: Row = {};
  private want: "many" | "single" | "maybe" = "many";
  private ord: { col: string; asc: boolean }[] = [];
  private lim = Infinity;
  private from0 = 0;
  private cols: string | undefined;
  constructor(private db: FakeDb, private table: string) {}
  select(cols?: string) { this.cols = cols; log.push(`read:${this.table}`); return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => pick(r, c) === v); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(pick(r, c))); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => (pick(r, c) ?? null) === v); return this; }
  gte(c: string, v: unknown) { this.filters.push((r) => String(pick(r, c)) >= String(v)); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.ord.push({ col, asc: o?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  range(a: number, b: number) { this.from0 = a; this.lim = b - a + 1; return this; }
  single() { this.want = "single"; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  insert(row: Row) { this.op = "insert"; this.payload = row; return this; }
  update(patch: Row) { this.op = "update"; this.payload = patch; return this; }
  delete() { this.op = "delete"; return this; }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return new Promise<{ data: unknown; error: unknown }>((res) => setImmediate(() => res(this.run()))).then(ok, no);
  }
  private run(): { data: unknown; error: unknown } {
    const t = (this.db.tables[this.table] ??= []);
    const clone = (r: Row) => JSON.parse(JSON.stringify(r)) as Row;
    if (this.op !== "select") {
      this.db.writes.push({ table: this.table, op: this.op });
      log.push(`write:${this.table}:${this.op}`);
      if (this.op === "insert") t.push(clone(this.payload));
      return { data: null, error: null };
    }
    let out = t.filter((r) => this.filters.every((f) => f(r))).map(clone);
    for (const { col, asc } of [...this.ord].reverse()) {
      out.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
    }
    out = out.slice(this.from0, this.from0 + this.lim).map((r) => project(r, this.cols));
    if (this.want === "many") return { data: out, error: null };
    if (this.want === "single" && out.length !== 1) return { data: null, error: { message: `${out.length} rows` } };
    return { data: out[0] ?? null, error: null };
  }
}

// ── the fixture: fake models ──────────────────────────────────────────────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ELENA = "c0000000-0000-4000-8000-000000000001";
const THEIRS = "c0000000-0000-4000-8000-000000000009";
const KEY_ID = "44444444-4444-4444-8444-444444444444";
const PIC = `${S}/uploads/${UID}/pics/face.jpg`;
const CLIP = `${S}/uploads/${UID}/clips/talk.mp4`;
const SYNCED = "2026-10-06T09:00:00.000Z";

const row = (label: string, unit: string, usd: number, q: Obj | null, estimated = false): PriceRow =>
  ({ label, unit, usd, officialUsd: usd, discountText: "0%", estimated, quoteDefaults: q });
const F = (f: Partial<FieldSpec> & Pick<FieldSpec, "name" | "kind">): FieldSpec =>
  ({ label: f.name, description: `The ${f.name}.`, required: false, ...f });
const HIDDEN_FIELDS = (id: string): FieldSpec[] => [
  F({ name: "model", kind: "text", hidden: true, forced: id, description: "The model id." }),
  F({ name: "enable_sync_mode", kind: "boolean", hidden: true, forced: false }),
];
function entry(id: string, over: Partial<CatalogEntry>): CatalogEntry {
  return {
    provider: "atlas", id, name: id, profile: "", kind: "video", task: "image-to-video", family: "", vendor: "acme", tags: [], developer: false,
    price: { category: "output_duration", label: "Billed by output duration", lowestText: "", discount: 1, rows: [] },
    schemaUrl: "", exampleUrl: null, readmeUrl: null, coverUrl: null, ...over,
  };
}
const VID = "acme/vid-1/image-to-video";
const TOOL = "atlascloud/image-upscaler";
const VOICE = "acme/voice-1/text-to-speech";
const LIP = "acme/lipsync-1";
const ODD = "acme/odd-1";
const IMG = "acme/img-1/text-to-image";
const E_VID = entry(VID, {
  name: "Vid 1 Image-to-Video",
  profile: "Animate a picture into a clip, with native audio. Available on Atlas Cloud.",
  family: "Vid 1 API is Now Live on Atlas Cloud!",
  tags: ["IMAGE-TO-VIDEO", "HOT"],
  price: { category: "output_duration", label: "Billed by output duration", lowestText: "480P as low as $0.0612 /s", discount: 0.9,
    rows: [row("480P", "/s", 0.0612, { resolution: "480p" }), row("720P", "/s", 0.1224, { resolution: "720p" })] },
  curated: { vertical: ["influencer"] },
});
const E_TOOL = entry(TOOL, {
  name: "AtlasCloud Image Upscaler", kind: "image", task: "tools", vendor: "atlascloud", tags: ["atlascloud", "upscale"],
  profile: "Increase image resolution up to 4x.",
  price: { category: "image_count", label: "Billed per image", lowestText: "as low as $0.01 /pic", discount: 1, rows: [row("Per image", "/pic", 0.01, null)] },
  curated: { vertical: ["influencer"], note: "tools" },
});
const E_VOICE = entry(VOICE, {
  name: "Voice 1 Text-to-Speech", kind: "audio", task: "text-to-speech",
  price: { category: "character", label: "Billed per 1K characters", lowestText: "as low as $0.1 /1K chars", discount: 1, rows: [row("Per 1k characters", "/1K chars", 0.1, null)] },
  curated: { vertical: ["influencer"], note: "TTS" },
});
const E_LIP = entry(LIP, {
  name: "Lipsync 1", kind: "video", task: "video-to-video",
  price: { category: "input_media_duration", label: "Billed by input duration", lowestText: "as low as $0.05 /s", discount: 1, rows: [row("Per second", "/s", 0.05, null)] },
  curated: { vertical: ["influencer"], note: "lipsync" },
});
const E_ODD = entry(ODD, { name: "Odd 1", curated: { vertical: ["influencer"] } });
const E_IMG = entry(IMG, {
  name: "Img 1 Text-to-Image", kind: "image", task: "text-to-image", developer: true,
  price: { category: "image_count", label: "Billed per image", lowestText: "as low as $0.02 /pic", discount: 1, rows: [row("1K", "/pic", 0.02, { resolution: "1k" }), row("2K", "/pic", 0.04, { resolution: "2k" })] },
});
const FILLERS = Array.from({ length: 85 }, (_, i) => entry(`acme/filler-${i}`, {
  name: `Filler ${i}`, kind: "image", task: "text-to-image", profile: "x".repeat(400),
  price: { category: "image_count", label: "Billed per image", lowestText: "", discount: 1, rows: [row("1K", "/pic", 0.01, null)] },
}));
const CURATED = [E_VID, E_TOOL, E_VOICE, E_LIP, E_ODD];
const ALL = [...CURATED, E_IMG, ...FILLERS];

const M_VID: CatalogModel = {
  ...E_VID, endpoint: "generateVideo", resultPath: "prediction",
  fields: [
    ...HIDDEN_FIELDS(VID).slice(0, 1),
    F({ name: "prompt", kind: "textarea", required: true, description: "What happens in the clip." }),
    F({ name: "image", kind: "upload", required: true, accept: "image", description: "The first frame. Hosted on https://static.atlascloud.ai/x.jpg style links." }),
    F({ name: "resolution", kind: "select", default: "480p", options: [{ value: "480p", label: "480P" }, { value: "720p", label: "720P" }] }),
    F({ name: "duration", kind: "slider", default: 5, min: 2, max: 10, step: 1 }),
    F({ name: "refs", kind: "uploads", accept: "image", minItems: 0, maxItems: 3, itemObject: { urlKey: "url", typeKey: "type" } }),
    HIDDEN_FIELDS(VID)[1],
  ],
  exampleInputs: {
    model: VID, prompt: "A woman walks on the beach, filmed for Atlas Cloud", image: "https://static.atlascloud.ai/samples/beach.jpg",
    resolution: "720p", refs: [{ url: "https://static.atlascloud.ai/samples/r.png", type: "image" }], enable_sync_mode: false, stray: 1,
  },
};
const M_TOOL: CatalogModel = { ...E_TOOL, endpoint: "generateImage", resultPath: "prediction",
  fields: [...HIDDEN_FIELDS(TOOL), F({ name: "image", kind: "upload", required: true, accept: "image" })], exampleInputs: null };
const M_VOICE: CatalogModel = { ...E_VOICE, endpoint: "generateAudio", resultPath: "prediction",
  fields: [...HIDDEN_FIELDS(VOICE), F({ name: "text", kind: "textarea", required: true }), F({ name: "voice", kind: "select", default: "Atlas — deep", options: [{ value: "Atlas — deep", label: "Atlas — deep" }, { value: "Nova", label: "Nova" }] })],
  exampleInputs: { text: "Hi!" } };
const M_LIP: CatalogModel = { ...E_LIP, endpoint: "generateVideo", resultPath: "result",
  fields: [...HIDDEN_FIELDS(LIP), F({ name: "video", kind: "upload", required: true, accept: "video" }), F({ name: "audio", kind: "upload", required: true, accept: "audio" })],
  exampleInputs: null };
const M_ODD: CatalogModel = { ...E_ODD, endpoint: "generateVideo", resultPath: "prediction", fields: HIDDEN_FIELDS(ODD), exampleInputs: null,
  unsupported: "its results come back on a path we do not read" };
const MODELS = new Map<string, CatalogModel>([[VID, M_VID], [TOOL, M_TOOL], [VOICE, M_VOICE], [LIP, M_LIP], [ODD, M_ODD]]);
const README =
  "# Vid 1\n\nVid 1 API is now live on Atlas Cloud! Read the [docs](https://www.atlascloud.ai/docs/vid-1).\n\n" +
  "![cover](https://static.atlascloud.ai/cover.png)\n\n```bash\ncurl -X POST https://api.atlascloud.ai/api/v1/model/generateVideo \\\n  -H \"Authorization: Bearer $ATLASCLOUD_API_KEY\"\n```\n\n\n\nGreat for reels: atlascloud/vid-1 is the fast one.";

// the fake validate (validate.ts's contract: every error at once, the body forced + given in field order, model first)
function fakeValidate(m: CatalogModel, inputs: Obj, opts: { userId: string }): { ok: true; body: Obj; uploads: unknown[] } | { ok: false; errors: unknown[] } {
  log.push("validate");
  const errors: unknown[] = [];
  const known = new Map(m.fields.map((f) => [f.name, f]));
  for (const k of Object.keys(inputs)) {
    const f = known.get(k);
    if (!f || f.hidden) errors.push({ field: k, message: "is not an input of this model" });
  }
  const own = (v: unknown) => typeof v === "string" && (v.startsWith(`${S}/uploads/${opts.userId}/`) || v.startsWith("data:"));
  for (const f of m.fields) {
    if (f.hidden) continue;
    const v = inputs[f.name];
    if (f.required && (v === undefined || v === "")) errors.push(`${f.name}: is required`);
    if (f.kind === "upload" && v !== undefined && !own(v)) errors.push({ field: f.name, message: "must be one of your own files on our storage (presign_upload) or a data: URI" });
    if (f.kind === "select" && v !== undefined && !f.options!.some((o) => o.value === v)) errors.push(`${f.name}: must be one of ${f.options!.map((o) => o.value).join(", ")}`);
    if ((f.kind === "slider" || f.kind === "integer") && v !== undefined && (typeof v !== "number" || v < f.min! || v > f.max!)) errors.push(`${f.name}: must be ${f.min}–${f.max}`);
  }
  if (errors.length) return { ok: false, errors };
  const body: Obj = { model: m.id };
  for (const f of m.fields) {
    if (f.name === "model") continue;
    if (f.forced !== undefined) body[f.name] = f.forced;
    else if (inputs[f.name] !== undefined) body[f.name] = inputs[f.name];
  }
  return { ok: true, body, uploads: [] };
}
function fakeEstimate(m: CatalogModel, body: Obj, opts?: { inputSeconds?: number }): ModelEstimate {
  log.push(`estimate:${opts?.inputSeconds ?? "-"}`);
  if (m.price.category === "input_media_duration") {
    const s = opts?.inputSeconds ?? 0;
    return { usd: Math.round(0.05 * s * 1e6) / 1e6, row: "Per second", unit: "/s", units: s, estimated: false, text: `$0.05 /s × ${s} s ≈ $${(0.05 * s).toFixed(2)}` };
  }
  if (m.price.category === "output_duration") {
    const res = String(body.resolution ?? "480p");
    const per = res === "720p" ? 0.1224 : 0.0612;
    const s = typeof body.duration === "number" ? body.duration : 5;
    return { usd: Math.round(per * s * 1e6) / 1e6, row: res.toUpperCase(), unit: "/s", units: s, estimated: false, text: `${res.toUpperCase()} · $${per} /s × ${s} s ≈ $${(per * s).toFixed(2)}` };
  }
  return { usd: m.price.rows[0]?.usd ?? 0, row: m.price.rows[0]?.label ?? "", unit: m.price.rows[0]?.unit ?? "", units: 1, estimated: false, text: "≈ one run" };
}

// ── the harness ──────────────────────────────────────────────────────────────────────────────────────────────
const STAMP = { via: { token: "tok-golden", tokenName: "golden", at: "2026-10-06T12:00:00.000Z" } };
type GuardOpts = { slot?: string; spend?: string };
function fakeGuard(o: GuardOpts) {
  return {
    async assertSlot() { log.push("guard:slot"); if (o.slot) throw new McpRefusal(o.slot); },
    async assertCanSpend(usd: number, what: string) { log.push(`guard:spend:${what}:${usd}`); if (o.spend) throw new McpRefusal(o.spend); },
    stamp() { log.push("guard:stamp"); return STAMP; },
    async budget() { return { capUsd: 0, spentTodayUsd: 0, inFlight: 0, maxInFlight: 0, paused: false }; },
  };
}
const NOW = Date.parse("2026-10-06T12:00:30Z");
const DEADLINE = NOW + 280_000;
const FRESH = "f0000000-0000-4000-8000-000000000001";
const calls: { start: Any[]; list: Any[] } = { start: [], list: [] };
type KeyOpts = { key?: boolean };
function fakeDeps(o: KeyOpts & Partial<Any> = {}): Any {
  const key = o.key !== false;
  return {
    listCatalog: (opts: Any) => {
      log.push("listCatalog");
      calls.list.push(opts);
      let out = opts.all ? ALL : CURATED.filter((e) => !opts.vertical || e.curated?.vertical.includes(opts.vertical));
      if (opts.kind) out = out.filter((e) => (opts.kind === "tools" ? e.task === "tools" : e.kind === opts.kind)); // catalog.ts's rule
      if (opts.query) out = out.filter((e) => `${e.id} ${e.name} ${e.task}`.toLowerCase().includes(String(opts.query).toLowerCase()));
      return out;
    },
    getModel: async (id: string) => { log.push(`getModel:${id}`); return MODELS.get(id) ?? null; },
    getModelReadme: async (id: string) => (id === VID ? README : null),
    validateInputs: fakeValidate,
    estimateUsd: fakeEstimate,
    measureInputSeconds: async (m: CatalogModel) => { log.push("measure"); return m.price.category === "input_media_duration" ? 7.5 : undefined; },
    startModelRun: async (_db: unknown, _u: string, input: Any) => {
      log.push("start");
      calls.start.push(input);
      const m = MODELS.get(input.model)!;
      return { ok: true, generationId: input.id, jobRef: "atlas:pred-golden-1", usd: 0.306, estimate: fakeEstimate(m, { resolution: "480p" }) };
    },
    snapshotSyncedAt: () => SYNCED,
    activeKey: async () => { log.push("key:secret"); return key ? { id: KEY_ID, name: "Test key", last4: "1234" } : null; },
    keyOnFile: async () => { log.push("key:name"); return key ? { name: "Test key", last4: "1234" } : null; },
    // QP1: the provider's free quote on the owner's key — by default no answer (the list's tier stands)
    quote: async (_db: unknown, _u: string, i: Any) => { log.push("quote"); return { ...i.base, quoted: false }; },
    now: () => NOW,
    freshId: () => FRESH,
    ...o,
  };
}
function fixture(): FakeDb {
  const db = new FakeDb();
  db.tables.characters.push({ id: ELENA, user_id: UID, name: "Elena" }, { id: THEIRS, user_id: OTHER, name: "Theirs" });
  return db;
}
const answers: { tool: string; text: string }[] = [];
async function harness(db: FakeDb, guardOpts: GuardOpts = {}, deps: Any = fakeDeps(), withRead = false, ctxExtra: Obj = {}) {
  const server = new McpServer({ name: "golden", version: "0" });
  const ctx: Any = { userId: UID, tokenId: "tok-golden", tokenName: "golden", admin: db, guard: fakeGuard(guardOpts), deadlineMs: DEADLINE, ...ctxExtra };
  models.registerModels(server, ctx, deps);
  if (withRead) read.registerRead(server, ctx);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "golden-client", version: "0" });
  await client.connect(b);
  return {
    client,
    call: async (name: string, args: Obj = {}) => {
      const r = (await client.callTool({ name, arguments: args })) as Any;
      answers.push({ tool: name, text: JSON.stringify(r) });
      return r;
    },
    close: async () => { await client.close(); await server.close(); },
  };
}
const reset = () => { log.length = 0; fetched = []; calls.start = []; calls.list = []; };
const text = (r: Any) => String(r?.content?.[0]?.text ?? "");
const sc = (r: Any) => (r?.structuredContent ?? {}) as Any;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** the audio slot's placeholder, read through exampleView on a one-field model */
const FILE_AUDIO_PLACEHOLDER = (m: typeof models): unknown =>
  (m.exampleView({ ...M_LIP, exampleInputs: { audio: "https://example.com/a.mp3" } } as CatalogModel) as Any)?.audio;

// ── A. the pure parts ───────────────────────────────────────────────────────────────────────────────────────────
{
  check("A noProvider: a product name loses the word", read.noProvider("AtlasCloud Image Upscaler") === "Image Upscaler", read.noProvider("AtlasCloud Image Upscaler"));
  check("A noProvider: \"… on Atlas Cloud!\" → \"…!\"", read.noProvider("Wan 3.0 API is Now Live on Atlas Cloud!") === "Wan 3.0 API is Now Live!", read.noProvider("Wan 3.0 API is Now Live on Atlas Cloud!"));
  check("A noProvider: \"Alibaba Models on Atlas Cloud | Wan & Qwen\"", read.noProvider("Alibaba Models on Atlas Cloud | Wan & Qwen") === "Alibaba Models | Wan & Qwen");
  check("A noProvider: links to the provider go, other words stay", read.noProvider("See https://static.atlascloud.ai/a.md for more.") === "See for more.", read.noProvider("See https://static.atlascloud.ai/a.md for more."));
  check("A noProvider: a voice called \"Atlas — deep\" is not the provider", read.noProvider("Atlas — deep") === "Atlas — deep");
  check("A noProvider: newlines kept (a readme stays markdown)", read.noProvider("# A\n\n- one\n  - two") === "# A\n\n- one\n  - two");
  check("A agentModelId / catalogModelId: the provider's own models as realstagram/…, both spellings back",
    read.agentModelId(TOOL) === "realstagram/image-upscaler" && read.catalogModelId("realstagram/image-upscaler") === TOOL &&
    read.catalogModelId(` ${TOOL} `) === TOOL && read.agentModelId(VID) === VID && read.catalogModelId(VID) === VID);
  check("A agentJobRef: the transport prefix goes", read.agentJobRef("atlas:abc") === "abc" && read.agentJobRef(null) === null && read.agentJobRef("rp-1") === "rp-1");
  const pv = models.priceView(E_VID.price) as Any;
  check("A priceView: from_usd / unit = the cheapest tier, text, billed, every tier with its inputs",
    pv.from_usd === 0.0612 && pv.unit === "/s" && pv.text === "480P as low as $0.0612 /s" && pv.billed === "Billed by output duration" &&
    same(pv.tiers, [{ label: "480P", unit: "/s", usd: 0.0612, estimated: false, inputs: { resolution: "480p" } }, { label: "720P", unit: "/s", usd: 0.1224, estimated: false, inputs: { resolution: "720p" } }]), pv);
  check("A priceView without tiers (a long list)", !("tiers" in (models.priceView(E_VID.price, false) as Any)));
  const ev = models.entryView(E_TOOL) as Any;
  check("A entryView: the agent's id, the name without the provider, its tag gone, curated_note (a snapshot that kept them)",
    ev.id === "realstagram/image-upscaler" && ev.name === "Image Upscaler" && same(ev.tags, ["upscale"]) && ev.curated_note === "tools" && ev.developer === false, ev);
  check("A entryView by default: the cheapest tier only; tiers: true adds every tier", !("tiers" in (models.entryView(E_VID) as Any).price) &&
    (models.entryView(E_VID, { tiers: true }) as Any).price.tiers.length === 2);
  const lv = models.entryView(FILLERS[0], { long: true }) as Any;
  // PV1: + provider (as data) after the id
  check("A entryView long: the cheapest tier only, no profile / tags / family", same(Object.keys(lv), ["id", "provider", "name", "kind", "task", "price", "developer"]) &&
    same(lv.price, { from_usd: 0.01, unit: "/pic", text: "", billed: "Billed per image" }), lv);
  const fv = models.fieldView(M_VID.fields[5]) as Any;
  check("A fieldView: an uploads slot (accept, min/maxItems, itemObject, description)",
    same(fv, { name: "refs", kind: "uploads", required: false, accept: "image", minItems: 0, maxItems: 3, itemObject: { urlKey: "url", typeKey: "type" }, description: "The refs." }), fv);
  const fvImg = models.fieldView(M_VID.fields[2]) as Any;
  check("A fieldView: the description loses the provider's link", !PROVIDER.test(JSON.stringify(fvImg)), fvImg);
  const fsel = models.fieldView(M_VID.fields[3]) as Any;
  check("A fieldView: a select (options, default)", same(fsel.options, [{ value: "480p", label: "480P" }, { value: "720p", label: "720P" }]) && fsel.default === "480p");
  const ex = models.exampleView(M_VID) as Any;
  check("A exampleView: hidden / forced / unknown inputs left out; files → placeholders; texts scrubbed",
    ex && !("model" in ex) && !("enable_sync_mode" in ex) && !("stray" in ex) && ex.image.startsWith("<your image") &&
    ex.refs[0].url.startsWith("<your image") && ex.refs[0].type === "image" && ex.resolution === "720p" && !PROVIDER.test(JSON.stringify(ex)), ex);
  const rd = models.readmeView(README)!;
  check("A readmeView: no code block, no picture, no provider link or name; the link text and the rest stay",
    !rd.includes("```") && !rd.includes("curl") && !rd.includes("![") && !PROVIDER.test(rd) && rd.includes("Read the docs.") && rd.includes("Great for reels") &&
    rd.includes("realstagram/vid-1") && !/\n{3,}/.test(rd), rd);
  check("A readmeView: an unclosed code block (a cut readme) goes too", models.readmeView("Intro\n```bash\ncurl x")! === "Intro");
  check("A estimateRule: per category, and the dry_run tip", /OUTPUT video/.test(models.estimateRule(E_VID.price)) && /INPUT clip/.test(models.estimateRule(E_LIP.price)) &&
    /1,000 characters/.test(models.estimateRule(E_VOICE.price)) && /One price per run, estimated/.test(models.estimateRule({ ...E_VID.price, category: "mystery" })) &&
    models.estimateRule(E_VID.price).endsWith("run_model with dry_run: true prices your exact inputs (free)."));
  const big = `data:image/png;base64,${"A".repeat(4 * 1024 * 100)}`;
  check("A shortData: a data: URI as a line with its size; a URL as is", models.shortData(big) === "data:image/png, 300 KB — stored on our storage when it runs" && models.shortData(PIC) === PIC, models.shortData(big));
  check("A echoInputs: data: URIs shortened at any depth, the model id as the agent knows it",
    same(models.echoInputs({ model: TOOL, image: big, refs: [{ url: big }] }), { model: "realstagram/image-upscaler", image: models.shortData(big), refs: [{ url: models.shortData(big) }] }));
  check("A errorWords: a string, a {field, message}, scrubbed", models.errorWords("x: bad") === "x: bad" && models.errorWords({ field: "image", message: "too big" }) === "image: too big" &&
    !PROVIDER.test(models.errorWords("the Atlas Cloud upload failed")));
}

// ── B. tools/list ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const h = await harness(fixture());
  const list = await h.client.listTools();
  const tools = list.tools as Any[];
  const names = tools.map((t) => t.name).sort();
  check("B list: exactly the three model tools", same(names, [...models.MODEL_TOOL_NAMES].sort()), names);
  const bare = tools.flatMap((t) => [
    ...((t.description ?? "").length > 80 ? [] : [t.name]),
    ...Object.entries(t.inputSchema.properties ?? {}).filter(([, p]: Any) => !(p.description ?? "").trim() || p.description.length < 15).map(([k]) => `${t.name}.${k}`),
  ]);
  check("B every tool and every input field is described", bare.length === 0, bare);
  // PV1: none outside list_models' `provider` enum (the provider named as data — the words stay clean)
  const listed = JSON.stringify(list).replace(/"enum":\["atlas","openrouter","runpod","any"\],"default":"atlas"/g, "");
  check("B no provider name anywhere in tools/list (names, titles, descriptions, schemas) — none outside the provider enum (PV1)", !PROVIDER.test(listed), listed.match(/.{40}atlas.{40}/i)?.[0]);
  const t = (n: string) => tools.find((x) => x.name === n);
  check("B list_models / model_info read-only; run_model like generate_video",
    t("list_models").annotations?.readOnlyHint === true && t("model_info").annotations?.readOnlyHint === true &&
    same(t("run_model").annotations, { destructiveHint: false, idempotentHint: false, openWorldHint: true }), t("run_model").annotations);
  const rp = t("run_model").inputSchema;
  check("B run_model: model + inputs required; note ≤ 2000, character_id a UUID, dry_run, allow_repeat",
    same([...(rp.required ?? [])].sort(), ["inputs", "model"]) && rp.properties.note.maxLength === 2000 && typeof rp.properties.character_id.pattern === "string" &&
    rp.properties.dry_run.type === "boolean" && rp.properties.allow_repeat.type === "boolean", rp);
  check("B list_models: vertical influencer by default, kind any, the five kinds",
    t("list_models").inputSchema.properties.vertical.default === "influencer" && same(t("list_models").inputSchema.properties.kind.enum, ["video", "image", "audio", "tools", "any"]));
  check("B the descriptions say what it costs, needs and answers", /Free, reads only/.test(t("list_models").description) && /Free, reads only/.test(t("model_info").description) &&
    /Paid/.test(t("run_model").description) && /presign_upload/.test(t("run_model").description) && /output_urls holds every output/.test(t("run_model").description) &&
    /dry_run/.test(t("run_model").description) && /wait_for_job/.test(t("run_model").description));
  await h.close();
}

// ── C. list_models ──────────────────────────────────────────────────────────────────────────────────────────────
{
  const db = fixture();
  reset();
  const h = await harness(db);
  const def = sc(await h.call("list_models"));
  check("C default: the curated set in curated order, curated true, prices_as_of = the snapshot's",
    same(def.models.map((m: Any) => m.id), [VID, "realstagram/image-upscaler", VOICE, LIP, ODD]) && def.count === 5 && def.curated === true &&
    def.prices_as_of === SYNCED && same(calls.list[0], { all: false, vertical: "influencer" }), { ids: def.models?.map((m: Any) => m.id), call: calls.list[0] });
  const v = def.models[0];
  check("C an entry: id, name, kind, task, price {from_usd, unit, text, billed} (no tiers by default), profile, tags, family, developer",
    v.name === "Vid 1 Image-to-Video" && v.kind === "video" && v.task === "image-to-video" && same(v.price, models.priceView(E_VID.price, false)) && !("tiers" in v.price) &&
    v.family === "Vid 1 API is Now Live!" && v.profile === "Animate a picture into a clip, with native audio. Available." && same(v.tags, ["IMAGE-TO-VIDEO", "HOT"]) &&
    v.developer === false && !("curated_note" in v), v);
  check("C the note says how to see every model, the tiers and what comes next", /all: true lists every model/.test(def.note) && /tiers: true or model_info lists every tier/.test(def.note) &&
    /run_model/.test(def.note), def.note);
  const withTiers = sc(await h.call("list_models", { tiers: true }));
  check("C tiers: true → every tier with the inputs that select it; not handed to the catalog", withTiers.count === 5 && withTiers.models[0].price.tiers.length === 2 &&
    same(withTiers.models[0].price.tiers[1], { label: "720P", unit: "/s", usd: 0.1224, estimated: false, inputs: { resolution: "720p" } }) &&
    same(calls.list.at(-1), { all: false, vertical: "influencer" }) && /tiers = every tier/.test(withTiers.note), withTiers.models?.[0]?.price);
  const all = sc(await h.call("list_models", { all: true }));
  check("C all: every model, curated false, no vertical sent; a long list leaves out tiers and profile (the note says so)",
    all.count === ALL.length && all.curated === false && same(calls.list.at(-1), { all: true }) && all.models.every((m: Any) => !("tiers" in m.price) && !("profile" in m)) &&
    /leaves out profile \/ tags \/ family/.test(all.note), { count: all.count, call: calls.list.at(-1), note: all.note });
  const kinds: unknown[] = [];
  for (const k of ["video", "image", "audio", "tools"] as const) {
    kinds.push(sc(await h.call("list_models", { kind: k })).models.map((m: Any) => m.id));
    kinds.push(calls.list.at(-1).kind);
  }
  check("C kind video / image / audio / tools: handed to the catalog (one rule with the page)",
    same(kinds, [[VID, LIP, ODD], "video", ["realstagram/image-upscaler"], "image", [VOICE], "audio", ["realstagram/image-upscaler"], "tools"]), kinds);
  const allImg = sc(await h.call("list_models", { all: true, kind: "image", query: "img", tiers: true }));
  check("C all + kind + query + tiers: narrowed, every tier, profile kept (short list), developer flagged", allImg.count === 1 && allImg.models[0].id === IMG && allImg.models[0].developer === true &&
    "profile" in allImg.models[0] &&
    allImg.models[0].price.tiers.length === 2 && same(calls.list.at(-1), { all: true, kind: "image", query: "img" }), allImg);
  const q = sc(await h.call("list_models", { query: "  voice " }));
  check("C query (trimmed) on the curated set", q.count === 1 && q.models[0].id === VOICE && same(calls.list.at(-1), { all: false, vertical: "influencer", query: "voice" }));
  const eco = sc(await h.call("list_models", { vertical: "ecommerce" }));
  check("C vertical ecommerce: nothing curated yet, the note points at all: true", eco.count === 0 && /Nothing curated here yet: all: true/.test(eco.note), eco);
  const any = sc(await h.call("list_models", { vertical: "any" }));
  check("C vertical any: every curated model, no vertical sent", any.count === 5 && same(calls.list.at(-1), { all: false }));
  const none = sc(await h.call("list_models", { all: true, query: "nothing-like-this" }));
  check("C nothing matches → an empty list in words", none.count === 0 && /Nothing matches/.test(none.note));
  check("C list_models: reads only (no DB, no fetch, no guard, no key)", db.writes.length === 0 && fetched.length === 0 && at("guard:") < 0 && at("key:") < 0 && at("read:") < 0, log);
  await h.close();
}

// ── D. model_info ──────────────────────────────────────────────────────────────────────────────────────────────
{
  const db = fixture();
  reset();
  const h = await harness(db);
  const r = await h.call("model_info", { model: VID });
  const i = sc(r);
  check("D model_info: id, name, kind, task, endpoint, price with every tier", r.isError !== true && i.id === VID && i.name === "Vid 1 Image-to-Video" && i.kind === "video" &&
    i.task === "image-to-video" && i.endpoint === "generateVideo" && i.price.tiers.length === 2 && i.price.from_usd === 0.0612, i);
  check("D model_info (QP1): quote = { how: \"run_model dry_run quotes on your key\" }", same(i.quote, { how: "run_model dry_run quotes on your key" }), i.quote);
  check("D model_info: the inputs in order, hidden ones omitted", same(i.inputs.map((f: Any) => f.name), ["prompt", "image", "resolution", "duration", "refs"]), i.inputs);
  check("D model_info: a slider's min / max / step / default", same(i.inputs[3], { name: "duration", kind: "slider", required: false, default: 5, min: 2, max: 10, step: 1, description: "The duration." }), i.inputs[3]);
  check("D model_info: example_inputs ready for run_model but for the files", same(Object.keys(i.example_inputs), ["prompt", "image", "resolution", "refs"]) &&
    i.example_inputs.image === "<your image: presign_upload → public_url, or a data: URI>", i.example_inputs);
  check("D model_info: the readme scrubbed, estimate_rule, how_to_send_files", typeof i.readme === "string" && i.readme.includes("Great for reels") &&
    /OUTPUT video/.test(i.estimate_rule) && i.how_to_send_files === models.HOW_TO_SEND_FILES && /presign_upload/.test(i.how_to_send_files) && /data: URI ≤ 3 MB/.test(i.how_to_send_files));
  check("D model_info: nothing in it names the provider", !PROVIDER.test(JSON.stringify(i)), JSON.stringify(i).match(/.{40}atlas.{40}/i)?.[0]);
  check("E3 model_info: refused_billed is the plain unknown when nobody knows; no billing_note without the page's words",
    i.refused_billed === "unknown — check the ledger" && i.refused_billed === models.REFUSED_BILLED_UNKNOWN && !("billing_note" in i), JSON.stringify({ r: i.refused_billed, b: i.billing_note }));
  const tool = sc(await h.call("model_info", { model: "realstagram/image-upscaler" }));
  check("D model_info by the agent's id of a provider's own model: found, shown under that id", tool.id === "realstagram/image-upscaler" && tool.name === "Image Upscaler" &&
    at(`getModel:${TOOL}`) >= 0 && tool.example_inputs === null && tool.readme === null, tool);
  const voice = sc(await h.call("model_info", { model: VOICE }));
  check("D model_info: an option value is never changed (a voice called \"Atlas — deep\")", voice.inputs[1].options[0].value === "Atlas — deep" && voice.inputs[1].default === "Atlas — deep", voice.inputs);
  const odd = sc(await h.call("model_info", { model: ODD }));
  check("D model_info on an unsupported model: answered, `unsupported` says run_model cannot run it", /run_model cannot run it/.test(odd.unsupported ?? ""), odd);
  const unk = await h.call("model_info", { model: "acme/none" });
  check("D model_info unknown: refused, naming list_models", unk.isError === true && /No model "acme\/none"/.test(text(unk)) && /list_models/.test(text(unk)), text(unk));
  const boom = await harness(db, {}, fakeDeps({ getModel: async () => { throw new Error("schema fetch timed out on api.atlascloud.ai"); } }));
  const b = await boom.call("model_info", { model: VID });
  check("D model_info: the schema unreadable → words, no provider name", b.isError === true && /Could not read the inputs/.test(text(b)) && !PROVIDER.test(text(b)), text(b));
  await boom.close();
  check("D model_info: reads only", db.writes.length === 0 && fetched.length === 0 && at("guard:") < 0 && at("key:") < 0);
  await h.close();
}

// ── E. run_model ───────────────────────────────────────────────────────────────────────────────────────────────
const GOOD = { prompt: "she waves at the camera", image: PIC, resolution: "480p", duration: 5 };
const GOOD_BODY = (fakeValidate(M_VID, GOOD, { userId: UID }) as Any).body as Obj;
const nothingAfter = (db: FakeDb) => db.writes.length === 0 && fetched.length === 0 && !calls.start.length && at("start") < 0;
{
  // E1 unknown model, bad inputs, unsupported, a foreign character — refused before the key, the guard, any write
  const db = fixture();
  reset();
  const h = await harness(db);
  const unk = await h.call("run_model", { model: "acme/none", inputs: {} });
  check("E unknown model → refused naming list_models; nothing validated, nothing after", unk.isError === true && /list_models/.test(text(unk)) && at("validate") < 0 && nothingAfter(db) && at("guard:") < 0, text(unk));
  reset();
  const bad = await h.call("run_model", { model: VID, inputs: { prompt: "", image: "https://evil.example/x.jpg", resolution: "4k", duration: 99, color: "red", model: "x" } });
  const words = text(bad);
  check("E bad inputs → \"Not sent — fix these:\" + EVERY error, one per line; no key, no guard, no write, no fetch",
    bad.isError === true && words.startsWith("Not sent — fix these:\n- ") && /color: is not an input/.test(words) && /model: is not an input/.test(words) &&
    /prompt: is required/.test(words) && /image: must be one of your own files on our storage/.test(words) && /resolution: must be one of 480p, 720p/.test(words) &&
    /duration: must be 2–10/.test(words) && /model_info lists Vid 1 Image-to-Video's inputs/.test(words) &&
    at("key:") < 0 && at("guard:") < 0 && at("estimate") < 0 && nothingAfter(db), { words, log });
  reset();
  const odd = await h.call("run_model", { model: ODD, inputs: {} });
  check("E unsupported → refused in words before validate", odd.isError === true && /Odd 1 cannot be run here/.test(text(odd)) && at("validate") < 0 && nothingAfter(db), text(odd));
  reset();
  const theirs = await h.call("run_model", { model: VID, inputs: GOOD, character_id: THEIRS });
  check("E another user's character → refused before the estimate, the key and the guard", theirs.isError === true && /no character with that id/.test(text(theirs)) &&
    at("estimate") < 0 && at("key:") < 0 && at("guard:") < 0 && nothingAfter(db), text(theirs));
  const notUuid = await h.call("run_model", { model: VID, inputs: GOOD, character_id: "elena" });
  check("E character_id not a UUID → refused by the schema", notUuid.isError === true && /UUID/.test(text(notUuid)));
  await h.close();
}
{
  // E2 dry_run: the exact body, the files, the estimate, the key's NAME — nothing written, the key itself never read
  const db = fixture();
  reset();
  const h = await harness(db);
  const big = `data:image/png;base64,${"A".repeat(4000)}`;
  const r = await h.call("run_model", { model: VID, inputs: { ...GOOD, refs: [{ url: big, type: "image" }] }, character_id: ELENA, dry_run: true });
  const d = sc(r);
  check("E dry_run: answered, ready, the body (model first, the agent's id), the estimate, the key's name",
    r.isError !== true && d.dry_run === true && d.ready === true && Object.keys(d.body)[0] === "model" && d.body.model === VID && d.body.prompt === GOOD.prompt &&
    d.body.enable_sync_mode === false && d.estimate.usd === 0.306 && d.estimate.text === "480P · $0.0612 /s × 5 s ≈ $0.31" && same(d.key, { name: "Test key", last4: "1234" }) &&
    d.note === "Nothing was sent.", d);
  check("E dry_run: would_upload lists every file (a data: URI as a short line); the body's data: URI shortened too",
    same(d.would_upload, [PIC, models.shortData(big)]) && d.body.refs[0].url === models.shortData(big), d.would_upload);
  check("E dry_run: nothing written, no fetch, no guard, no start; the key's name read, never the key",
    nothingAfter(db) && at("guard:") < 0 && at("key:name") >= 0 && at("key:secret") < 0, log);
  check("E dry_run (QP1): the quote was asked (free) and did not answer → the list's tier, quoted: false", at("quote") >= 0 && d.estimate.quoted === false, d.estimate);
  reset();
  const tool = sc(await h.call("run_model", { model: "realstagram/image-upscaler", inputs: { image: PIC }, dry_run: true }));
  check("E dry_run of a provider's own model: its body's model is the agent's id", tool.body?.model === "realstagram/image-upscaler" && tool.name === "Image Upscaler", tool);
  await h.close();
  // QP1: a quote that answers — the dry run's estimate is the quote on the owner's key: facts only (quoted, discount)
  const quoting = fakeDeps({
    quote: async (_db: unknown, _u: string, i: Any) => {
      log.push("quote");
      return { ...i.base, usd: 0.2754, quoted: true, discount: 0.9, listUsd: 0.306, estimated: false, text: "480P · $0.05508 /s × 5 s · quoted on your key $0.28" };
    },
  });
  reset();
  const hq = await harness(fixture(), {}, quoting);
  const dq = sc(await hq.call("run_model", { model: VID, inputs: GOOD, dry_run: true }));
  check("E dry_run (QP1): the quoted figure — usd 0.2754, quoted: true, discount 0.9, the words \"quoted on your key\", no provider name",
    dq.estimate?.usd === 0.2754 && dq.estimate.quoted === true && dq.estimate.discount === 0.9 && dq.estimate.text === "480P · $0.05508 /s × 5 s · quoted on your key $0.28" && !PROVIDER.test(JSON.stringify(dq.estimate)), dq.estimate);
  reset();
  const rq = sc(await hq.call("run_model", { model: VID, inputs: GOOD }));
  check("E a run (QP1): the guard is asked for the quoted figure", rq.id !== undefined && log.some((l) => /^guard:spend:?.*0\.2754/.test(l) || l === "guard:spend:0.2754"), log);
  await hq.close();
  const noKey = fixture();
  reset();
  const h2 = await harness(noKey, {}, fakeDeps({ key: false }));
  const dn = sc(await h2.call("run_model", { model: VID, inputs: GOOD, dry_run: true }));
  check("E dry_run without a key: answered, ready false, key null, the note says a run is refused", dn.ready === false && dn.key === null && /no_key: this account has no active key/.test(dn.note), dn);
  reset();
  const rn = await h2.call("run_model", { model: VID, inputs: GOOD });
  check("E no key → no_key (no provider name), before the claim and the guard", rn.isError === true && text(rn) === models.NO_KEY_WORDS && !PROVIDER.test(text(rn)) &&
    at("read:generations") < 0 && at("guard:") < 0 && nothingAfter(noKey), { t: text(rn), log });
  await h2.close();
}
{
  // E3 the guard refuses → nothing after it
  for (const [opts, words] of [[{ slot: "SLOT REFUSED (golden)" }, "SLOT REFUSED (golden)"], [{ spend: "CAP REFUSED (golden)" }, "CAP REFUSED (golden)"]] as const) {
    const db = fixture();
    reset();
    const h = await harness(db, opts);
    const r = await h.call("run_model", { model: VID, inputs: GOOD });
    check(`E the guard refuses (${Object.keys(opts)[0]}) → its words; no stamp, no start, no write`,
      r.isError === true && text(r).includes(words) && at("guard:stamp") < 0 && nothingAfter(db) &&
      ("spend" in opts ? at("guard:slot") < at("guard:spend:model run:0.306") : at("guard:spend") < 0), { t: text(r), log });
    await h.close();
  }
}
{
  // E4 the order and what the core is handed; the answer
  const db = fixture();
  reset();
  const h = await harness(db);
  const r = await h.call("run_model", { model: VID, inputs: GOOD, note: "teaser for Elena", character_id: ELENA.toUpperCase() });
  const ids = act.claimIds(["model", UID, VID, sha(JSON.stringify(GOOD_BODY))], NOW);
  const s = calls.start[0];
  check("E order: validate → estimate → key → claim read → slot → spend(estimate, \"model run\") → stamp → start",
    r.isError !== true && at("validate") < at("estimate") && at("estimate") < at("key:secret") && at("key:secret") < at("read:generations") &&
    at("read:generations") < at("guard:slot") && at("guard:slot") < at("guard:spend:model run:0.306") && at("guard:spend") < at("guard:stamp") && at("guard:stamp") < at("start"), log);
  // the stamp + the note as params.note (2026-10-06, slice G "Sent + notes": the one key every row's Why reads)
  check("E the core gets the catalog id, the RAW inputs, the note, the character (lower case), the claim id, the deadline, the stamp + the note",
    s?.model === VID && same(s?.inputs, GOOD) && s?.note === "teaser for Elena" && s?.characterId === ELENA && s?.id === ids.current &&
    s?.deadlineMs === DEADLINE && same(s?.extraParams, { ...STAMP, note: "teaser for Elena" }), s);
  const a = sc(r);
  check("E the answer: id = generation_id = the claim, job_ref without the transport prefix, model, name, estimate, inputs (no hidden ones), next",
    a.id === ids.current && a.generation_id === ids.current && a.job_ref === "pred-golden-1" && a.model === VID && a.name === "Vid 1 Image-to-Video" &&
    a.estimate.usd === 0.306 && same(a.inputs, { prompt: GOOD.prompt, image: PIC, resolution: "480p", duration: 5 }) && a.note === "teaser for Elena" &&
    a.next === "reconcile, then get_job(id) or wait_for_job(id); output_urls holds every output" && same(a.key, { name: "Test key", last4: "1234" }), a);
  check("E with fake cores the tool itself wrote nothing", db.writes.length === 0 && fetched.length === 0);
  await h.close();
}
{
  // E5 duplicates
  const ids = act.claimIds(["model", UID, VID, sha(JSON.stringify(GOOD_BODY))], NOW);
  const run = async (rows: Row[], extra: Obj = {}, deps: Any = fakeDeps()) => {
    const db = fixture();
    db.tables.generations.push(...rows);
    reset();
    const h = await harness(db, {}, deps);
    const r = await h.call("run_model", { model: VID, inputs: GOOD, ...extra });
    await h.close();
    return r;
  };
  const live = await run([{ id: ids.current, user_id: UID, status: "processing", created_at: "2026-10-06T12:00:10Z" }]);
  check("E duplicate: the claim's row live → skipped with its id; no guard, no start", sc(live).skipped === true && sc(live).generation_id === ids.current &&
    sc(live).status === "processing" && /allow_repeat: true/.test(sc(live).reason) && at("guard:") < 0 && !calls.start.length, sc(live));
  const prev = await run([{ id: ids.previous, user_id: UID, status: "completed", created_at: "2026-10-06T11:59:50Z" }]);
  check("E duplicate: last bucket's finished row → skipped", sc(prev).skipped === true && sc(prev).id === ids.previous && !calls.start.length);
  const theirs = await run([{ id: ids.current, user_id: OTHER, status: "processing", created_at: "2026-10-06T12:00:10Z" }]);
  check("E duplicate: another user's row is never a claim", sc(theirs).skipped !== true && calls.start[0]?.id === ids.current);
  const failed = await run([{ id: ids.current, user_id: UID, status: "failed", created_at: "2026-10-06T12:00:10Z" }]);
  check("E duplicate: the claim's row failed → a fresh id runs", failed.isError !== true && calls.start[0]?.id === FRESH);
  const other = await run([{ id: ids.current, user_id: UID, status: "processing", created_at: "2026-10-06T12:00:10Z" }], { inputs: { ...GOOD, duration: 6 } });
  check("E other inputs = another claim → sent", sc(other).skipped !== true && calls.start.length === 1 && calls.start[0].id !== ids.current);
  const repeat = await run([{ id: ids.current, user_id: UID, status: "processing", created_at: "2026-10-06T12:00:10Z" }], { allow_repeat: true });
  check("E allow_repeat: no claim read, sent under a fresh id", repeat.isError !== true && calls.start[0]?.id === FRESH && at("read:generations") < 0);
  const race = await run([], {}, fakeDeps({ startModelRun: async () => { log.push("start"); return { ok: false, status: 409, error: "that run was already sent" }; } }));
  check("E race: the core's 409 → skipped with the claim id", race.isError !== true && sc(race).skipped === true && sc(race).generation_id === ids.current, sc(race));
}
{
  // E6 the core's refusals in words (never the provider's name)
  const refusing = (r: Any) => fakeDeps({ startModelRun: async () => { log.push("start"); return r; } });
  const cases: [string, Any, RegExp][] = [
    ["428 → no_key", { ok: false, status: 428, error: "no_atlas_key" }, /^no_key: this account has no active key/],
    ["400 + errors → the list", { ok: false, status: 400, error: "Not sent — fix these: image: x", errors: [{ field: "image", message: "too big" }, "duration: no"] }, /^Not sent — fix these:\n- image: too big\n- duration: no$/],
    ["502 after the row → the words + the generation", { ok: false, status: 502, error: "The provider answered HTTP 500: Atlas Cloud is down", generationId: "g-1" }, /^Not sent: The provider answered HTTP 500: is down \(generation g-1 — see get_job\)$/],
    ["a key refused", { ok: false, status: 502, error: "The key \"Test key\" was refused (HTTP 401) — check it on the Keys page. Nothing was generated.", generationId: "g-2" }, /was refused \(HTTP 401\)/],
  ];
  for (const [name, res, re] of cases) {
    const db = fixture();
    reset();
    const h = await harness(db, {}, refusing(res));
    const r = await h.call("run_model", { model: VID, inputs: GOOD });
    check(`E core refusal: ${name}`, r.isError === true && re.test(text(r)) && !PROVIDER.test(text(r)), text(r));
    await h.close();
  }
}
{
  // E7 a model billed by its INPUT clip: measured before the estimate, the guard asked for that
  const db = fixture();
  reset();
  const h = await harness(db);
  const r = await h.call("run_model", { model: LIP, inputs: { video: CLIP, audio: "data:audio/mpeg;base64,SUQz" }, dry_run: true });
  check("E input_media_duration: measured, then estimated with inputSeconds; the answer says the seconds",
    r.isError !== true && at("measure") < at("estimate:7.5") && at("estimate:7.5") >= 0 && sc(r).input_seconds === 7.5 && sc(r).estimate.usd === 0.375, { log, a: sc(r) });
  reset();
  await h.call("run_model", { model: LIP, inputs: { video: CLIP, audio: "data:audio/mpeg;base64,SUQz" } });
  check("E input_media_duration: the guard is asked for the measured estimate", at("guard:spend:model run:0.375") >= 0, log);
  await h.close();
}

// ── F. read.ts: list_jobs {mode: "model"}, get_job, wait_for_job ────────────────────────────────────────────────────
const RUN_ID = "d0000000-0000-4000-8000-000000000001";
const RUN_ROW = (over: Obj = {}): Row => ({
  id: RUN_ID, user_id: UID, status: "completed", mode: "model", model: TOOL, provider_job_id: "atlas:pred-9",
  prompt: "[image] AtlasCloud Image Upscaler", image_urls: [`${S}/generations/${UID}/${RUN_ID}/output_0.png`, `${S}/generations/${UID}/${RUN_ID}/output_1.png`],
  error: null, created_at: "2026-10-06T11:00:00Z", completed_at: "2026-10-06T11:01:00Z", character_id: null, archived_at: null, dismissed_at: null,
  params: {
    via: STAMP.via, atlasUsd: 0.02, atlasKey: { id: KEY_ID, name: "Test key", last4: "1234" }, creditCost: 0,
    run: {
      model: TOOL, name: "AtlasCloud Image Upscaler", kind: "image", task: "image-tools", endpoint: "generateImage", resultPath: "prediction",
      inputs: { image: PIC }, sent: { model: TOOL, image: "https://static.atlascloud.ai/uploads/abc.png" },
      estimate: { usd: 0.02, row: "Per image", unit: "/pic", units: 2, estimated: false, text: "$0.01 /pic × 2 ≈ $0.02" },
      note: "sharper face", characterId: ELENA, vertical: ["influencer"],
      outputs: [{ url: `${S}/generations/${UID}/${RUN_ID}/output_0.png`, contentType: "image/png", bytes: 10, nsfw: false },
        { url: `${S}/generations/${UID}/${RUN_ID}/output_1.png`, contentType: "image/png", bytes: 11, nsfw: false }],
    },
  },
  ...over,
});
/** the fields of a job view a model run owns — none may name the provider (cost.atlas_usd and the stored params are
 *  every row's, not this slice's: docs/MODELS.md §5 C names them) */
// PV1: the run's `provider` is data (who served it) — left out of the words checked here
const runFields = (v: Any) => JSON.stringify({ kind: v.kind, model: v.model, run: v.run ? { ...v.run, provider: undefined } : v.run, job_ref: v.job_ref, label: v.label, output_urls: v.output_urls, hint: v.hint,
  job: v.job ? { model: v.job.model, prompt: v.job.prompt, jobRef: v.job.jobRef, run: v.job.params?.run ? { ...v.job.params.run, provider: undefined } : v.job.params?.run } : null });
{
  const db = fixture();
  const wan = { id: "d0000000-0000-4000-8000-000000000002", user_id: UID, status: "completed", mode: "video", model: "alibaba/wan-3.0/reference-to-video",
    provider_job_id: "atlas:w", prompt: "[video] x", image_urls: [`${S}/x.mp4`], error: null, created_at: "2026-10-06T10:00:00Z", archived_at: null, dismissed_at: null,
    params: { wan: true, atlasUsd: 1 } };
  const voice = RUN_ROW({ id: "d0000000-0000-4000-8000-000000000003", model: VOICE, prompt: "[audio] Voice 1 Text-to-Speech · Hi!", image_urls: [`${S}/generations/${UID}/v/output_0.mp3`],
    params: { ...RUN_ROW().params as Obj, run: { ...(RUN_ROW().params as Any).run, model: VOICE, name: "Voice 1 Text-to-Speech", kind: "audio", task: "text-to-speech", inputs: { text: "Hi!" }, sent: undefined, outputs: [{ url: `${S}/generations/${UID}/v/output_0.mp3`, contentType: "audio/mpeg", bytes: 5, nsfw: false }] } } });
  db.tables.generations.push(RUN_ROW(), wan, voice);
  reset();
  const h = await harness(db, {}, fakeDeps(), true);
  // R1 (2026-10-15): these checks read the FULL views (full: true); the compact default is checked after them
  const lj = await h.call("list_jobs", { mode: "model", full: true });
  const jobs = sc(lj).jobs as Any[];
  check("F list_jobs {mode: \"model\"}: only the runs, each with its kind and `run`", lj.isError !== true && jobs.length === 2 && jobs.every((j) => j.mode === "model" && j.run) &&
    same(jobs.map((j) => j.kind).sort(), ["audio", "image"]), jobs.map((j) => [j.id, j.kind, j.mode]));
  const g = sc(await h.call("get_job", { id: RUN_ID, full: true }));
  check("F get_job on a run: kind from params.run, the agent's model id, run {model, name, task, inputs, note, estimate, outputs}",
    g.kind === "image" && g.model === "realstagram/image-upscaler" && g.run.model === "realstagram/image-upscaler" && g.run.name === "Image Upscaler" &&
    g.run.task === "image-tools" && same(g.run.inputs, { image: PIC }) && g.run.note === "sharper face" && g.run.estimate.usd === 0.02 && g.run.outputs.length === 2, g.run);
  check("F get_job on a run: output_urls = EVERY output; job_ref without the prefix; label scrubbed; the character from params.run; no prompt input → null",
    g.output_urls.length === 2 && g.job_ref === "pred-9" && g.label === "[image] Image Upscaler" && g.character_id === ELENA && g.prompt === null, g);
  check("F get_job on a run: the whole Job in the agent's form — params.run as `run` (no `sent`, the provider's upload links), model / prompt / jobRef as above",
    g.job?.params?.run && !("sent" in g.job.params.run) && same(g.job.params.run, g.run) && g.job.model === g.model && g.job.prompt === g.label && g.job.jobRef === "pred-9" &&
    g.job.params.atlasUsd === 0.02, g.job);
  check("F a run's own fields name no provider", !PROVIDER.test(runFields(g)), runFields(g));
  const gv = sc(await h.call("get_job", { id: "d0000000-0000-4000-8000-000000000003", full: true }));
  check("F get_job on a voice run: kind audio, the mp3 in output_urls, the prompt = its text input? (text, not prompt → null)", gv.kind === "audio" && gv.output_urls[0].endsWith(".mp3") && gv.run.model === VOICE, gv);
  const gw = sc(await h.call("get_job", { id: wan.id, full: true }));
  check("F a Wan row is unchanged (no run, its model id and ref as stored)", !("run" in gw) && gw.model === wan.model && gw.job_ref === "atlas:w" && gw.kind === "video");
  const t = (await h.client.listTools()).tools as Any[];
  check("F list_jobs' mode takes \"model\" and says so; get_job / wait_for_job say output_urls holds every output",
    t.find((x) => x.name === "list_jobs").inputSchema.properties.mode.enum.includes("model") && /run_model/.test(t.find((x) => x.name === "list_jobs").inputSchema.properties.mode.description) &&
    /output_urls \(every output, in order\)/.test(t.find((x) => x.name === "get_job").description) && /Answers like get_job/.test(t.find((x) => x.name === "wait_for_job").description));
  // R1: the compact default — a run row: kind, the agent's model id, every output; no inputs / Job / run block
  const gc = sc(await h.call("get_job", { id: RUN_ID }));
  const ljc = sc(await h.call("list_jobs", { mode: "model" })).jobs as Any[];
  check("F R1 get_job / list_jobs compact on a run: kind, model id, every output, the short id; no run / job / settings; no provider name",
    gc.kind === "image" && gc.model === "realstagram/image-upscaler" && gc.output_urls.length === 2 && gc.short_id === "d000" && !("run" in gc) && !("job" in gc) && !("settings" in gc) &&
    ljc.length === 2 && ljc.every((j) => !("run" in j) && !("settings" in j)) && !PROVIDER.test(JSON.stringify([gc, ljc])), gc);
  await h.close();
  // wait_for_job's hint on a running run (the exported core, no reconcile, no poll)
  db.tables.generations.push(RUN_ROW({ id: "d0000000-0000-4000-8000-000000000004", status: "processing", completed_at: null, image_urls: null }));
  const w = await read.waitForJob({ admin: db as Any, userId: UID }, { id: "d0000000-0000-4000-8000-000000000004", timeout_seconds: 1, full: true }, { reconcile: async () => undefined, pollMs: 5_000 });
  check("F wait_for_job on a running run: the run's hint (output_urls holds every output)", w.timed_out === true && w.hint === read.RUN_WAIT_HINT && /output_urls holds every output/.test(String(w.hint)) && !PROVIDER.test(runFields(w)), w.hint);
  answers.push({ tool: "wait_for_job (run fields)", text: runFields(w) });
}

// ── G. the week spend per key; the guard's sum ───────────────────────────────────────────────────────────────────
{
  const db = fixture();
  const base = { user_id: UID, archived_at: null, created_at: "2026-10-05T10:00:00Z", atlas_key_id: KEY_ID };
  db.tables.generations.push(
    { ...RUN_ROW(), ...base, id: "w1", status: "completed" },
    { ...base, id: "w2", status: "completed", mode: "video", params: { wan: true, atlasUsd: 1, atlasKey: { id: KEY_ID } } },
    { ...RUN_ROW(), ...base, id: "w3", status: "failed" },
    { ...base, id: "w4", status: "completed", mode: "swap", params: { swap: { steps: 80 }, gpuSeconds: 30 } },
    { ...RUN_ROW(), ...base, id: "w5", status: "completed", user_id: OTHER },
  );
  const week = await weekSpendByKey({ admin: db, userId: UID } as Any, Date.parse("2026-10-06T12:00:00Z"));
  const k = week?.byKey.get(KEY_ID);
  check("G weekSpendByKey: a completed run row counts on its key (with the Wan row); failed, a swap, another user's do not",
    !!week && k?.usd === 1.02 && k?.videos === 2 && week.totalUsd === 1.02 && week.unattributedUsd === 0, { k, total: week?.totalUsd });
  const sr = (status: string) => rowSpendUsd({ status, mode: "model", atlasUsd: 0.31 } as Any);
  check("G rowSpendUsd on a run row: completed 0.31, running 0.31, failed 0 (the provider bills no failed run)", sr("completed") === 0.31 && sr("processing") === 0.31 && sr("failed") === 0);
}

// ── H. presign_upload takes audio (the MCP's own rule since 2026-10-06; the route is unchanged) ─────────────────────────
{
  const db = fixture();
  const sign = async (input: Any) => {
    try {
      const p = await presignUpload(db as Any, UID, input);
      return p.key;
    } catch (e) {
      return `ERR ${e instanceof Error ? e.message : String(e)}`;
    }
  };
  const k = await sign({ filename: "Voice Take.MP3", contentType: "audio/mpeg", sizeBytes: 4_000_000 });
  check("H presign: an mp3 → uploads/{user}/<time>-<rand>.mp3 (signed locally, no request)", new RegExp(`^uploads/${UID}/\\d{13}-[0-9a-f]{8}\\.mp3$`).test(k) && fetched.length === 0, k);
  // H1 (2026-10-24, S2): the key's extension is the TYPE's (never the filename's) — a wav is .wav with or without one
  check("H presign: audio's extension is its type's: a wav → .wav (no extension or another one); an mp3 → .mp3", (await sign({ filename: "take", contentType: "audio/wav", sizeBytes: 9 })).endsWith(".wav") &&
    (await sign({ filename: "t.mp3", contentType: "audio/wav", sizeBytes: 9 })).endsWith(".wav") && (await sign({ filename: "t", contentType: "audio/mpeg", sizeBytes: 9 })).endsWith(".mp3"));
  check("H presign: audio is capped at 50 MB", PRESIGN_MAX_AUDIO_BYTES === 50 * 1024 * 1024 &&
    (await sign({ filename: "a.mp3", contentType: "audio/mpeg", sizeBytes: 50 * 1024 * 1024 })).startsWith(`uploads/${UID}/`) &&
    (await sign({ filename: "a.mp3", contentType: "audio/mpeg", sizeBytes: 50 * 1024 * 1024 + 1 })) === "ERR file must be 1 byte – 50 MB");
  check("H presign: audio into the wardrobe or a character's refs → refused (pictures only)",
    (await sign({ filename: "a.mp3", contentType: "audio/mpeg", sizeBytes: 9, scope: { kind: "misc" } })) === "ERR the wardrobe takes pictures" &&
    (await sign({ filename: "a.mp3", contentType: "audio/mpeg", sizeBytes: 9, scope: { kind: "refs", characterId: ELENA } })) === "ERR a character's files are pictures");
  // H1 (2026-10-24, S2): the media allowlist's words (lib/mediaTypes)
  check("H presign: anything else is still refused, in the new words", (await sign({ filename: "a.pdf", contentType: "application/pdf", sizeBytes: 9 })) === "ERR PDF files are not taken — upload a picture (PNG, JPEG or WebP), a video (MP4, MOV or WebM) or a sound (MP3, WAV or M4A)." &&
    (await sign({ filename: "a.png", contentType: "image/png", sizeBytes: 33 * 1024 * 1024 })) === "ERR file must be 1 byte – 32 MB");
  const shape = z.object(read.READ_SHAPES.presign_upload as unknown as z.ZodRawShape);
  check("H presign_upload's schema takes audio/*, still not application/*", shape.safeParse({ filename: "v.mp3", content_type: "audio/mpeg", size_bytes: 10 }).success &&
    !shape.safeParse({ filename: "a.pdf", content_type: "application/pdf", size_bytes: 10 }).success);
  const h = await harness(db, {}, fakeDeps(), true);
  const t = ((await h.client.listTools()).tools as Any[]).find((x) => x.name === "presign_upload");
  check("H presign_upload's description and fields say audio (≤ 50 MB)", /audio file/.test(t.description) && /≤ 50 MB/.test(t.description) &&
    /audio\/\*/.test(t.inputSchema.properties.content_type.description) && /50 MB for audio/.test(t.inputSchema.properties.size_bytes.description), t.description);
  const info = sc(await h.call("model_info", { model: LIP }));
  check("H model_info: how_to_send_files names presign_upload for audio; an audio slot's placeholder too",
    /presign_upload \(pictures, videos and audio\)/.test(info.how_to_send_files) && FILE_AUDIO_PLACEHOLDER(models) === "<your audio: presign_upload → public_url, or a data: URI>", info.how_to_send_files);
  await h.close();
}

// ── P. PV1 (2026-10-30): the providers named as data — list_models { provider }, model_info / run_model on a language
//    model and on the GPU worker ──────────────────────────────────────────────────────────────────────────────────
{
  const { listLlmModels } = await import("@/lib/workflows/llmCatalog");
  const eqc = (name: string, got: unknown, want: unknown) => check(name, same(got, want), { got, want });
  const db = fixture();
  reset();
  const h = await harness(db);
  const tl = ((await h.client.listTools()).tools as Any[]).find((x) => x.name === "list_models");
  eqc("P list_models takes provider: atlas · openrouter · runpod · any, default atlas (still three tools)", [tl.inputSchema.properties.provider.enum, tl.inputSchema.properties.provider.default, ((await h.client.listTools()).tools as Any[]).length], [["atlas", "openrouter", "runpod", "any"], "atlas", 3]);
  const def = sc(await h.call("list_models"));
  eqc("P the default answer: the media models as before (the same ids, count, curated set), each with provider \"atlas\"",
    [def.models.map((m: Any) => m.id), def.count, def.models.every((m: Any) => m.provider === "atlas"), def.models.every((m: Any) => Object.keys(m)[1] === "provider")],
    [[VID, "realstagram/image-upscaler", VOICE, LIP, ODD], 5, true, true]);
  const or = sc(await h.call("list_models", { provider: "openrouter" }));
  const cur = listLlmModels().map((m) => `llm:${m.id}`);
  eqc("P provider openrouter: the curated language models (llm:<id>, provider openrouter, kind llm), no media model asked for",
    [or.models.map((m: Any) => m.id), or.models.every((m: Any) => m.provider === "openrouter" && m.kind === "llm"), or.curated, calls.list.length], [cur, true, true, 1]);
  const gem = or.models.find((m: Any) => m.id === "llm:google/gemini-3.8-flash");
  eqc("P a language model's entry: name, vendor, context, reads, json, price per 1M in / out, free, its curated note",
    [gem.name, gem.vendor, gem.context, gem.reads, gem.json, gem.price, gem.free, typeof gem.curated_note], ["Gemini 3.8 Flash", "Google", 1048576, ["text", "image", "video", "audio"], true, { in_per_m: 0.75, out_per_m: 3.75 }, false, "string"]);
  const orAll = sc(await h.call("list_models", { provider: "openrouter", all: true }));
  eqc("P openrouter + all: every listable language model (375)", [orAll.count, orAll.curated], [listLlmModels({ all: true }).length, false]);
  const orQ = sc(await h.call("list_models", { provider: "openrouter", all: true, query: "claude" }));
  eqc("P openrouter + query: every word in the id / name / vendor", orQ.count > 0 && orQ.models.every((m: Any) => /claude/i.test(`${m.id} ${m.name} ${m.vendor}`)), true);
  const rp = sc(await h.call("list_models", { provider: "runpod" }));
  eqc("P provider runpod: the GPU worker (worker:qwen21-bfs — run with generate_image)", rp.models.map((m: Any) => [m.id, m.provider, m.kind, m.run_with]), [["worker:qwen21-bfs", "runpod", "gpu", "generate_image"]]);
  const any = sc(await h.call("list_models", { provider: "any" }));
  eqc("P provider any: the media models, then the language models, then the worker", [any.count, any.models.slice(5).map((m: Any) => m.provider)], [5 + cur.length + 1, [...cur.map(() => "openrouter"), "runpod"]]);
  const anyVid = sc(await h.call("list_models", { provider: "any", kind: "video" }));
  eqc("P provider any + a media kind: the media models only (a language model has no media kind)", anyVid.models.every((m: Any) => m.provider === "atlas"), true);
  // model_info on a language model: its view, its inputs (the llm node's ports for it) and run_with — the one-step workflow
  const mi = sc(await h.call("model_info", { model: "llm:google/gemini-3.8-flash" }));
  const steps = mi.run_with?.definition?.steps as Any[];
  eqc("P model_info on a language model: the entry, its inputs (user required; pictures / clip / sound by what it reads), run_with = run_workflow + the one-step definition",
    [mi.id, mi.provider, mi.inputs.map((f: Any) => f.name), mi.inputs.find((f: Any) => f.name === "user")?.required, mi.run_with.tool, steps.map((s) => [s.kind, s.with.model, s.with.user]), mi.run_with.definition.outputs.map((o: Any) => o.key)],
    ["llm:google/gemini-3.8-flash", "openrouter", ["system", "user", "images", "video", "audio", "maxSeconds", "temperature", "max_tokens", "seed", "reasoning", "response_format"], true, "run_workflow", [["llm", "google/gemini-3.8-flash", "$inputs.user"]], ["text", "json"]]);
  const bare = sc(await h.call("model_info", { model: "google/gemini-3.8-flash" }));
  eqc("P model_info on a bare language-model id (no media model has it) → the same answer", [bare.id, bare.run_with?.tool], ["llm:google/gemini-3.8-flash", "run_workflow"]);
  const wk = sc(await h.call("model_info", { model: "worker:qwen21-bfs" }));
  eqc("P model_info on the GPU worker: its entry and how it runs (generate_image)", [wk.id, wk.provider, wk.name, /generate_image/.test(wk.how)], ["worker:qwen21-bfs", "runpod", "Face swap · Qwen 2.1", true]);
  const unk = await h.call("model_info", { model: "llm:nope/none" });
  eqc("P model_info on an unknown llm: id → refused, pointing at list_models { provider }", [unk.isError, /list_models \{ provider: "openrouter" \}/.test(text(unk))], [true, true]);
  reset();
  const rl = await h.call("run_model", { model: "llm:google/gemini-3.8-flash", inputs: { user: "hi" } });
  eqc("P run_model on a language model → refused in words pointing at run_workflow (model_info's run_with); nothing validated, no guard, no key, no write",
    [rl.isError, /run_workflow/.test(text(rl)) && /run_with/.test(text(rl)), at("validate") < 0 && at("guard:") < 0 && at("key:") < 0 && nothingAfter(db)], [true, true, true]);
  const rb = await h.call("run_model", { model: "google/gemini-3.8-flash", inputs: {} });
  const rw = await h.call("run_model", { model: "worker:qwen21-bfs", inputs: {} });
  eqc("P run_model on a bare language-model id → the same words; on the worker → generate_image", [rb.isError && /run_workflow/.test(text(rb)), rw.isError && /generate_image/.test(text(rw))], [true, true]);
  eqc("P the refusals and the views name no provider in their words (the provider only as data)", [text(rl), text(rw)].every((t) => !PROVIDER.test(t.replace(/"provider":"(?:atlas|openrouter|runpod)"/g, ""))), true);
  await h.close();
}

// ── Z. no answer names the provider ──────────────────────────────────────────────────────────────────────────────
{
  const modelAnswers = answers.filter((a) => (models.MODEL_TOOL_NAMES as readonly string[]).includes(a.tool) || a.tool.includes("run fields"));
  // the fixture's voice called "Atlas — deep" is a product's voice, not the provider (schema.ts's rule)
  // PV1: a `provider` field names who serves a model, as data — the one place a name may appear
  const named = modelAnswers.filter((a) => PROVIDER.test(a.text.replace(/Atlas — /g, "").replace(/\\?"provider\\?"\s*:\s*\\?"(?:atlas|openrouter|runpod|any)\\?"/g, "").replace(/\\?"enum\\?":\[[^\]]*\]/g, "")));
  check(`Z none of the ${modelAnswers.length} model-tool answers names the provider`, modelAnswers.length > 40 && named.length === 0,
    named.map((a) => `${a.tool}: ${a.text.match(/.{50}atlas.{50}/i)?.[0]}`));
}

// ── E3 (2026-10-12): the image editors in the curated catalog; what model_info says about a refused edit ──────────
{
  const catalog = await import("@/lib/models/catalog");
  const curatedIds = catalog.listCatalog({}).map((m: Any) => m.id);
  check("E3 the curated catalog holds the two Wan 2.7 image editors", curatedIds.includes("alibaba/wan-2.7/image-edit") && curatedIds.includes("alibaba/wan-2.7-pro/image-edit"),
    curatedIds.filter((x: string) => /wan-2\.7/.test(x)));
  const ed = (await catalog.getModel("alibaba/wan-2.7/image-edit")) as Any;
  const pro = (await catalog.getModel("alibaba/wan-2.7-pro/image-edit")) as Any;
  check("E3 both editors run: inputs from the saved fixture, kind image, no `unsupported`", ed && pro && ed.kind === "image" && pro.kind === "image" && !ed.unsupported && !pro.unsupported &&
    ed.fields.length > 0 && pro.fields.length > 0, { ed: ed?.fields?.map((f: Any) => f.name), pro: pro?.fields?.map((f: Any) => f.name) });
  check("E3 their price + the pricing page's billing explanation (per output image), synced with --only", ed.price.rows[0].usd === 0.03 && pro.price.rows[0].usd === 0.075 &&
    /price per image × output image count/.test((ed.price.explanation ?? []).join(" ")), ed.price);
  check("E3 refusedBilled: unknown for both (the provider's notes do not say) → \"unknown — check the ledger\"",
    models.refusedBilled(ed) === "unknown — check the ledger" && models.refusedBilled(pro) === "unknown — check the ledger" &&
      models.refusedBilled({ curated: { vertical: [], refusedBilled: "no — a declined edit is not billed (seen on the ledger)" } } as Any) === "no — a declined edit is not billed (seen on the ledger)");
}

// ── OF1. the owner-id set: run_model hands it to validateInputs AND startModelRun ────────────────────────────────
{
  const SET = [UID, OTHER];
  const FORMER = `${S}/uploads/${OTHER}/pics/face.jpg`;
  const seen: Any[] = [];
  // a set-aware stand-in: a file is ours when its id is in opts.ownerIds (else opts.userId), as storagePath.isOwnStorageFile
  const setAware = (m: CatalogModel, inputs: Obj, opts: { userId: string; ownerIds?: readonly string[] }) => {
    seen.push(opts);
    const ids = opts.ownerIds ?? [opts.userId];
    const norm: Obj = {};
    for (const [k, v] of Object.entries(inputs)) {
      const hit = typeof v === "string" ? ids.find((o) => v.startsWith(`${S}/uploads/${o}/`)) : undefined;
      norm[k] = hit && typeof v === "string" ? v.replace(`/uploads/${hit}/`, `/uploads/${UID}/`) : v;
    }
    return fakeValidate(m, norm, opts);
  };
  const db = fixture();
  reset();
  const h = await harness(db, {}, fakeDeps({ validateInputs: setAware }), false, { ownerIds: SET });
  const r = await h.call("run_model", { model: VID, inputs: { ...GOOD, image: FORMER } });
  check("OF1 run_model: an input file under a former owner's id + the ctx's set → runs; validateInputs got { userId, ownerIds }",
    r.isError !== true && seen.length === 1 && seen[0]?.userId === UID && same(seen[0]?.ownerIds, SET), r.isError ? text(r) : seen);
  check("OF1 run_model: startModelRun's input carries ownerIds and the RAW input url",
    calls.start.length === 1 && same(calls.start[0]?.ownerIds, SET) && calls.start[0]?.inputs?.image === FORMER, calls.start[0]);
  await h.close();
  seen.length = 0;
  reset();
  const h0 = await harness(db, {}, fakeDeps({ validateInputs: setAware }));
  const r0 = await h0.call("run_model", { model: VID, inputs: { ...GOOD, image: FORMER } });
  check("OF1 run_model: WITHOUT the set the same file is refused (validate sees [userId]), nothing started",
    r0.isError === true && /own files/.test(text(r0)) && calls.start.length === 0 && same(seen[0]?.ownerIds, [UID]), text(r0));
  await h0.close();
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
process.exit(0);
