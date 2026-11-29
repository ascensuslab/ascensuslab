// MCP carousel golden (opus5-changes/2026-10-05-mcp-carousel) — offline, free, NO network: every fetch is answered by
// a stub (none is: a call throws), the database is an in-memory fake of supabase-js's builder, the guard is a fake that
// logs, and the paid cores are stood in at the module boundary (registerCarousel's deps: startCarousel,
// retryCarouselSlide, submitCarouselItem — no Gemini, no Atlas). createCarouselBatch runs for real on the fake DB.
//   A  the pure parts: the plan (defaults, now ≤ 2, counts, a bad plan), the costs, a carousel's counts / line from rows
//   B  the tool list: the ten tools, descriptions (the primer: styles, now ≤ 2, 8 ≈ $0.23, the face rule, 1–2 min, out of
//      order), every field described; plan_carousel's answers
//   C  generate_carousel: refusals before the guard (photo, video, character, face, no key = generate_video's words),
//      the guard's estimate and order (slot → spend → stamp → start), a refused cap / a paused token → nothing written,
//      what the core is handed (fresh unique ids, the ★ face, the stamp), 428 / 409 / 422 mapped
//   D  get_carousel / list_carousels: grouping from rows (done / declined / in flight / reading / reading failed),
//      newest first, filters, batch_id; jobView's carousel field + list_jobs mode "carousel"
//   E  retry_carousel_slide (guard one slide, the stamp, in flight / done / no prompt refused before the guard),
//      carousel_again (same photo + character + face; the plan kept or overridden)
//   F  Bulk: create (the whole batch on the cap first; the real core's rows), run (max_photos, the rest reported,
//      the guard per photo, the stamp through submitCarouselItem's start, the time budget), get (per photo), cancel
//   npx tsx scripts/mcp-carousel-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { createCipheriv, createHash, randomBytes } from "node:crypto";

process.env.ATLAS_KEY_SECRET = "mcp-carousel-golden-throwaway-secret";
delete process.env.OPENROUTER_API_KEY; // PK1: the reader runs on the account's own OpenRouter key (the fixture's), never the env
delete process.env.ATLAS_WEBHOOK_BASE_URL;
delete process.env.CLOUDFLARE_R2_PUBLIC_URL;

/** QP1 (2026-10-21): the provider's QUOTE endpoint is free (no task, nothing billed) — answered with the measured slide
 *  (scripts/fixtures/models/quotes/nano-edit-1k.json) and logged apart from the paid calls */
const QUOTE_URL = "https://api.atlascloud.ai/api/v1/model/calculate";
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url === QUOTE_URL) {
    log.push(`quote:${url}`);
    return new Response(JSON.stringify({ code: 200, msg: "succeed", data: { discount: "35", origin_price: "0.08", price: "0.028" } }), { status: 200, headers: { "content-type": "application/json" } });
  }
  log.push(`fetch:${url}`);
  throw new Error(`unstubbed fetch: ${url}`);
}) as typeof fetch;

const car = await import("@/lib/mcp/tools/carousel");
const { jobView } = await import("@/lib/mcp/tools/read");
const { McpRefusal } = await import("@/lib/mcp/types");
const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const { createCarouselBatch } = await import("@/lib/bulkCarouselServer");

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ` — ${detail}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? ` — ${detail}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const log: string[] = [];

// ── the fake database (the builder parts these paths use; JSON paths `a->b->>c` in eq; every write logged) ──
type Row = Obj;
const at = (r: Row, col: string): unknown => {
  const parts = col.split(/->>?/);
  let v: unknown = r;
  for (const p of parts) v = v && typeof v === "object" ? (v as Obj)[p] : undefined;
  return parts.length > 1 && v !== undefined && v !== null && typeof v !== "object" ? String(v) : v;
};
class FakeDb {
  tables: Record<string, Row[]> = { generations: [], provider_keys: [], characters: [], character_assets: [], bulk_batches: [], bulk_items: [] };
  writes: { table: string; op: string }[] = [];
  clock = Date.parse("2026-10-05T12:00:00Z");
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private filters: ((r: Row) => boolean)[] = [];
  private payload: Row | Row[] = {};
  private want: "many" | "single" | "maybe" = "many";
  private ord: { col: string; asc: boolean }[] = [];
  private lim = Infinity;
  private from0 = 0;
  constructor(private db: FakeDb, private table: string) {}
  select() { return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => at(r, c) === v); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(at(r, c))); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => (at(r, c) ?? null) === v); return this; }
  gte(c: string, v: unknown) { this.filters.push((r) => String(at(r, c)) >= String(v)); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.ord.push({ col, asc: o?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  range(a: number, b: number) { this.from0 = a; this.lim = b - a + 1; return this; }
  single() { this.want = "single"; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  insert(row: Row | Row[]) { this.op = "insert"; this.payload = row; return this; }
  update(patch: Row) { this.op = "update"; this.payload = patch; return this; }
  delete() { this.op = "delete"; return this; }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return new Promise<{ data: unknown; error: unknown }>((res) => setImmediate(() => res(this.run()))).then(ok, no);
  }
  private run(): { data: unknown; error: unknown } {
    const t = (this.db.tables[this.table] ??= []);
    const clone = (r: Row) => JSON.parse(JSON.stringify(r)) as Row;
    if (this.op === "insert") {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload];
      const out: Row[] = [];
      for (const p of list) {
        this.db.clock += 1;
        const row: Row = { id: p.id ?? `b0000000-0000-4000-8000-${String(t.length + 1).padStart(12, "0")}`, created_at: new Date(this.db.clock).toISOString(), ...p };
        t.push(row);
        out.push(clone(row));
      }
      this.db.writes.push({ table: this.table, op: "insert" });
      log.push(`write:${this.table}:insert`);
      return { data: this.want === "many" ? out : out[0], error: null };
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      for (const r of hit) Object.assign(r, JSON.parse(JSON.stringify(this.payload)));
      this.db.writes.push({ table: this.table, op: "update" });
      log.push(`write:${this.table}:update`);
      return { data: hit.map(clone), error: null };
    }
    if (this.op === "delete") {
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      this.db.writes.push({ table: this.table, op: "delete" });
      log.push(`write:${this.table}:delete`);
      return { data: hit.map(clone), error: null };
    }
    let out = hit.map(clone);
    for (const { col, asc } of [...this.ord].reverse()) {
      out.sort((a, b) => (String(at(a, col)) < String(at(b, col)) ? -1 : String(at(a, col)) > String(at(b, col)) ? 1 : 0) * (asc ? 1 : -1));
    }
    out = out.slice(this.from0, this.from0 + this.lim);
    if (this.want === "many") return { data: out, error: null };
    if (this.want === "single" && out.length !== 1) return { data: null, error: { message: `${out.length} rows` } };
    return { data: out[0] ?? null, error: null };
  }
}

// ── the fixture ─────────────────────────────────────────────────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ELENA = "c0000000-0000-4000-8000-000000000001";
const NOFACE = "c0000000-0000-4000-8000-000000000002";
const id = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [F1, F2, B1] = [1, 2, 3].map(id);
const KEY_ID = "44444444-4444-4444-8444-444444444444";
const PHOTO = `${S}/uploads/${UID}/trending/p1/0.jpg`;
const STAMP = { via: { token: "tok-golden", tokenName: "golden", at: "2026-10-05T12:00:00.000Z" } };
const NOW = Date.parse("2026-10-05T12:00:30Z");
const DEADLINE = NOW + 280_000;

function keyRow(userId: string, kid: string, plain: string, provider = "atlas"): Row {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.ATLAS_KEY_SECRET!).digest(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return { id: kid, user_id: userId, provider, name: "Test key", key_last4: plain.slice(-4), active: true, created_at: "2026-09-01T00:00:00Z", deleted_at: null,
    key_ciphertext: `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")}` };
}
function fixture(withKey = true, withLlmKey = true): FakeDb {
  const db = new FakeDb();
  const ch = (cid: string, name: string) => ({ id: cid, user_id: UID, name, gender: "woman", template_id: null, notes: "", extra: "", settings: {},
    default_outfit_id: null, avatar_url: null, created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z" });
  db.tables.characters.push(ch(ELENA, "Elena"), ch(NOFACE, "Nora"));
  const as = (aid: string, cid: string, role: string, file: string, isDefault: boolean, sort: number) =>
    ({ id: aid, character_id: cid, user_id: UID, role, url: `${S}/characters/${UID}/${cid}/refs/${file}`, name: file, width: null, height: null, is_default: isDefault, sort, created_at: "2026-09-01T00:00:00Z" });
  db.tables.character_assets.push(as(F1, ELENA, "face", "face.jpg", true, 0), as(F2, ELENA, "face", "face2.jpg", false, 1), as(B1, NOFACE, "body", "b.jpg", true, 0));
  if (withKey) db.tables.provider_keys.push(keyRow(UID, KEY_ID, "stub-key-carousel-1234"));
  // PK1: the reading's key — the account's own OpenRouter key
  if (withLlmKey) db.tables.provider_keys.push(keyRow(UID, "45454545-4545-4545-8545-454545454545", "sk-or-golden-carousel-5678", "openrouter"));
  return db;
}

/** A slide row as startCarousel writes it (+ the settle's fields). */
let rowN = 0;
function slideRow(o: {
  carousel: string; idx: number; of: number; style: string; n: number; status: string; created: string; error?: string | null;
  sentence?: string | null; character?: string; photo?: string; batch?: string; item?: string; prompt?: string; analysisUsd?: number; url?: string;
  visible?: string | null; face?: string;
}): Row {
  rowN++;
  const sentence = o.sentence === undefined ? `pose ${o.style} ${o.n}` : o.sentence;
  const visible = o.visible === undefined ? (sentence ? "full" : null) : o.visible;
  return {
    id: `d0000000-0000-4000-8000-${String(rowN).padStart(12, "0")}`,
    user_id: UID, status: o.status, mode: "carousel", model: "google/nano-banana-2/edit-developer",
    prompt: o.prompt ?? (sentence ? `PROMPT ${o.style}_${o.n}` : ""),
    provider_job_id: o.status === "processing" ? "atlas:x" : null,
    image_urls: o.status === "completed" ? [o.url ?? `${S}/characters/${UID}/${ELENA}/carousels/${o.carousel}/${o.style}_${o.n}.jpg`] : null,
    error: o.error ?? null, created_at: o.created, completed_at: o.status === "completed" || o.status === "failed" ? o.created : null,
    character_id: o.character ?? ELENA, archived_at: null, batch_id: o.batch ?? null,
    params: {
      carousel: { id: o.carousel, idx: o.idx, of: o.of, style: o.style, n: o.n, plan: { styles: ["now", "big", "moment", "pro"], perStyle: 2 },
        photoUrl: o.photo ?? PHOTO, characterName: "Elena", faceAssetId: o.face ?? F1, faceVisible: visible, shot: sentence ? "mirror selfie" : null,
        sentence, useRef: sentence ? visible !== "hidden" : null, retried: 0,
        ...(sentence ? { analysis: { shot: "mirror selfie", face_visible: visible, face_notes: "", holding: "a phone", framing: "waist up", keep: ["the phone"] }, keep: ["the phone"] } : {}) },
      atlasUsd: 0.028, ...(o.idx === 1 && o.analysisUsd !== undefined ? { analysisUsd: o.analysisUsd } : {}),
      ...(o.status === "completed" ? { settledBy: "webhook" } : {}),
      ...(o.batch ? { bulk: { batchId: o.batch, itemId: o.item, idx: 0 } } : {}),
    },
  };
}
const C1 = "e0000000-0000-4000-8000-000000000001"; // older, done with a declined slide
const C2 = "e0000000-0000-4000-8000-000000000002"; // newer, in flight
const C3 = "e0000000-0000-4000-8000-000000000003"; // reading
const C4 = "e0000000-0000-4000-8000-000000000004"; // the reading failed
const PLAN8 = [["now", 1], ["now", 2], ["big", 1], ["big", 2], ["moment", 1], ["moment", 2], ["pro", 1], ["pro", 2]] as const;
function carouselRows(cid: string, created: string, statuses: string[], extra: Partial<Parameters<typeof slideRow>[0]> = {}): Row[] {
  return PLAN8.map(([style, n], i) => slideRow({ carousel: cid, idx: i + 1, of: 8, style, n, status: statuses[i], created, analysisUsd: 0.0041, ...extra,
    error: statuses[i] === "failed" ? (extra.error ?? "Content violates platform security policy and has been blocked") : null }));
}

// ── the fake guard + the fake cores ──────────────────────────────────────────────────────────────────
type GuardOpts = { slot?: string; spend?: string; spendAfter?: number };
function fakeGuard(o: GuardOpts) {
  let spends = 0;
  return {
    async assertSlot() { log.push("guard:slot"); if (o.slot) throw new McpRefusal(o.slot); },
    async assertCanSpend(usd: number, what: string) {
      log.push(`guard:spend:${what}:${usd}`);
      spends++;
      if (o.spend && (o.spendAfter === undefined || spends > o.spendAfter)) throw new McpRefusal(o.spend);
    },
    stamp() { log.push("guard:stamp"); return STAMP; },
    async budget() { return { capUsd: 1, spentTodayUsd: 0, inFlight: 0, maxInFlight: 1, paused: false }; },
  };
}
const calls: { start: Any[]; retry: Any[]; submit: Any[] } = { start: [], retry: [], submit: [] };
let idSeq = 0;
function fakeDeps(db: FakeDb, over: Partial<Any> = {}): Any {
  return {
    now: () => NOW,
    freshId: () => `f0000000-0000-4000-8000-${String(++idSeq).padStart(12, "0")}`,
    startCarousel: async (_a: unknown, _u: string, input: Any) => {
      log.push("start:carousel");
      calls.start.push(input);
      return { ok: true, carouselId: "ca000000-0000-4000-8000-000000000001", generationIds: input.body.ids, usd: input.body.ids.length * 0.028,
        jobs: input.body.ids.map((x: string) => ({ id: x, status: "processing" })) };
    },
    retryCarouselSlide: async (_a: unknown, _u: string, row: Any, opts: Any) => {
      log.push("start:retry");
      calls.retry.push({ row, opts });
      return { ok: true, generationId: row.id, jobRef: "atlas:again", job: {}, outcome: "inflight" };
    },
    submitCarouselItem: async (admin: Any, userId: string, raw: Any, opts: Any) => {
      log.push(`submit:${raw.itemId}`);
      calls.submit.push({ raw, opts });
      const started = await opts.start(admin, userId, { body: { ids: ["x"], photoUrl: "p", characterId: ELENA, styles: ["now"], perStyle: 1 } });
      const item = db.tables.bulk_items.find((r) => r.id === raw.itemId)!;
      item.generation_id = `g-${raw.itemId}`;
      return { status: 200, body: { generationId: item.generation_id, generationIds: ["1", "2"], carouselId: `car-${raw.itemId}`, usd: 0.056, startedOk: started.ok } };
    },
    createCarouselBatch,
    ...over,
  };
}
async function harness(db: FakeDb, guardOpts: GuardOpts = {}, deps: Any = fakeDeps(db), ctxOver: Obj = {}) {
  const server = new McpServer({ name: "golden", version: "0" });
  const ctx: Any = { userId: UID, tokenId: "tok-golden", tokenName: "golden", admin: db, guard: fakeGuard(guardOpts), deadlineMs: DEADLINE, ...ctxOver };
  car.registerCarousel(server, ctx, deps);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "golden-client", version: "0" });
  await client.connect(b);
  return {
    client,
    call: async (name: string, args: Obj) => (await client.callTool({ name, arguments: args })) as Any,
    close: async () => { await client.close(); await server.close(); },
  };
}
const reset = () => { log.length = 0; calls.start = []; calls.retry = []; calls.submit = []; };
const text = (r: Any) => String(r?.content?.[0]?.text ?? "");
const sc = (r: Any) => (r?.structuredContent ?? {}) as Any;
const idx = (s: string) => log.findIndex((l) => l === s || l.startsWith(s));
const paidOrWrite = () => log.some((l) => l.startsWith("start:") || l.startsWith("write:") || l.startsWith("submit:") || l.startsWith("fetch:"));

// ── A. the pure parts ────────────────────────────────────────────────────────────────────────────────
{
  const def = car.planOf({})!;
  check("A default plan: all four × 2 = 8 slides", eq(def.styles, ["now", "big", "moment", "pro"]) && def.perStyle === 2 && car.planView(def).slide_count === 8);
  check("A default cost: 8 × $0.028 = $0.224 + $0.004 reading = $0.228", eq(car.carouselEstimate(def), { key_usd: 0.224, reading_usd: 0.004, total_usd: 0.228 }));
  const mp = car.planOf({ styles: ["moment", "pro"], per_style: 3 })!;
  check("A moment + pro × 3: 6 slides in order moment_1..3, pro_1..3",
    eq((car.planView(mp).slides as Any[]).map((s) => s.name), ["moment_1", "moment_2", "moment_3", "pro_1", "pro_2", "pro_3"]));
  check("A moment + pro × 3: $0.168 + $0.004", eq(car.carouselEstimate(mp), { key_usd: 0.168, reading_usd: 0.004, total_usd: 0.172 }));
  const now5 = car.planOf({ styles: ["now", "big"], per_style: 5 })!;
  check("A now is capped at 2 (now 5 → 2 slides, big 5)", car.planView(now5).slide_count === 7);
  const cnt = car.planOf({ styles: ["moment", "pro"], counts: { moment: 4, pro: 1 } })!;
  check("A counts per style: moment 4 + pro 1 = 5", car.planView(cnt).slide_count === 5 && (car.planView(cnt).summary as string) === "moment 4 · pro 1");
  check("A a duplicated style → no plan", car.planOf({ styles: ["now", "now"] as Any }) === null);
  check("A 6 photos × default = $1.344 + $0.024", eq(car.carouselEstimate(def, 6), { key_usd: 1.344, reading_usd: 0.024, total_usd: 1.368 }));

  const rows = carouselRows(C1, "2026-10-05T10:00:00Z", ["completed", "completed", "completed", "completed", "completed", "failed", "processing", "pending"]);
  const k = car.carouselCounts(car.slidesOf(rows as Any));
  check("A counts: 5 done · 1 declined · 2 in flight", k.done === 5 && k.declined === 1 && k.in_flight === 2 && k.line === "5 of 8 done · 1 declined · 2 in flight" && k.status === "running", JSON.stringify(k));
  check("A cost: non-failed slides × 0.028 + the reading", eq(k.cost, { key_usd: 0.196, reading_usd: 0.0041, total_usd: 0.2001 }), JSON.stringify(k.cost));
  const reading = carouselRows(C3, "2026-10-05T11:00:00Z", Array(8).fill("pending"), { sentence: null });
  const kr = car.carouselCounts(car.slidesOf(reading as Any));
  check("A every slide pending without a sentence = reading the photo", kr.status === "reading the photo" && kr.line === "reading the photo · 8 slides");
  const rf = carouselRows(C4, "2026-10-05T11:30:00Z", Array(8).fill("failed"), { sentence: null, error: "Couldn't read the photo: refused" });
  const kf = car.carouselCounts(car.slidesOf(rf as Any));
  check("A every slide failed at the reading = failed, nothing sent", kf.status === "failed" && kf.line === "Couldn't read the photo · nothing sent" && kf.cost.key_usd === 0, JSON.stringify(kf));
  const fd = carouselRows(C1, "2026-10-05T10:00:00Z", ["failed", "completed", "completed", "completed", "completed", "completed", "completed", "completed"], { error: "Atlas timeout" });
  const kd = car.carouselCounts(car.slidesOf(fd as Any));
  check("A a failed (not declined) slide counts as failed", kd.failed === 1 && kd.declined === 0 && kd.line === "7 of 8 done · 1 failed" && kd.status === "done", kd.line);
}

// ── B. the tool list, plan_carousel ──────────────────────────────────────────────────────────────────
{
  const db = fixture();
  const h = await harness(db);
  const { tools } = await h.client.listTools();
  const names = tools.map((t) => t.name).sort();
  check("B list: exactly the ten carousel tools", eq(names, [...car.CAROUSEL_TOOL_NAMES].sort()), JSON.stringify(names));
  check("B every field of every tool has a description", tools.every((t) =>
    Object.values((t.inputSchema.properties ?? {}) as Record<string, Any>).every((p) => typeof p.description === "string" && p.description.length > 10)));
  // 2026-10-06 (docs/MODELS.md §3 E — Daniel: "don't mention Atlas anywhere"): no title / description / input description
  const named = tools.flatMap((t) => [t.title ?? "", t.description ?? "", ...Object.values((t.inputSchema.properties ?? {}) as Record<string, Any>).map((p) => p.description ?? "")])
    .filter((w: string) => /atlas/i.test(w));
  check("B no title or description names the provider", named.length === 0, JSON.stringify(named).slice(0, 300));
  check("B every tool has a description of substance", tools.every((t) => (t.description ?? "").length > 150), tools.map((t) => `${t.name}:${t.description?.length}`).join(","));
  const g = tools.find((t) => t.name === "generate_carousel")!;
  const desc = g.description ?? "";
  check("B generate_carousel says what a carousel is + the four styles' copy",
    /A carousel = one photo/.test(desc) && desc.includes("A small change: a hand moves, a slight head tilt.") && desc.includes("A clearly visible pose change: arms, head, body angle.") &&
    desc.includes("What she does a few seconds later: laughs, fixes her hair.") && desc.includes("The next pose a confident model would strike."));
  check("B …now ≤ 2, the default 8 ≈ $0.23 on the owner's key, the face rule, 1–2 min out of order",
    desc.includes("now gives at most 2 slides") && desc.includes("the four pose styles × 2 = 8 slides ≈ $0.23") && desc.includes("three scene styles (angle, spot, prop") && desc.includes("own key)") &&
    desc.includes("the reading decides") && desc.includes("the reference is not sent when the face is hidden") && desc.includes("a scene style always sends it") && desc.includes("≈ 1–2 min each and finish out of order"));
  check("B …the paste-ready example", desc.includes('"make a carousel of this photo for Elena, moment and pro, 3 each"') && desc.includes('styles: ["moment", "pro"], per_style: 3'));
  check("B generate_carousel: photo_url + character_id required", eq([...(g.inputSchema.required ?? [])].sort(), ["character_id", "photo_url"]));
  const pc = tools.find((t) => t.name === "plan_carousel")!;
  check("B plan_carousel is read-only; paid tools are not", pc.annotations?.readOnlyHint === true && !tools.find((t) => t.name === "generate_carousel")!.annotations?.readOnlyHint);
  check("B cancel needs confirm", (tools.find((t) => t.name === "cancel_carousel_batch")!.inputSchema.required ?? []).includes("confirm"));

  reset();
  const p = await h.call("plan_carousel", {});
  check("B plan_carousel {}: 8 slides now_1..pro_2, $0.224 + $0.004, nothing written or paid",
    !p.isError && sc(p).slide_count === 8 && eq((sc(p).slides as Any[]).map((s) => s.name), ["now_1", "now_2", "big_1", "big_2", "moment_1", "moment_2", "pro_1", "pro_2"]) &&
    eq(sc(p).per_photo, { key_usd: 0.224, reading_usd: 0.004, total_usd: 0.228 }) && !paidOrWrite() && idx("guard:") < 0, text(p).slice(0, 300));
  check("B plan_carousel {} (QP1): the slide quoted on the owner's key — quoted: true, discount 0.35, $0.028 a slide, the note says so; one free quote, nothing paid",
    sc(p).quoted === true && sc(p).discount === 0.35 && sc(p).usd_per_slide === 0.028 && /\$0\.028 a slide \(quoted on that key\)/.test(String(sc(p).note)) && log.filter((l) => l.startsWith("quote:")).length === 1 && !/atlas/i.test(text(p)),
    JSON.stringify({ quoted: sc(p).quoted, discount: sc(p).discount, note: sc(p).note }));
  const p6 = await h.call("plan_carousel", { styles: ["moment", "pro"], per_style: 3, photos: 6 });
  check("B plan_carousel moment+pro × 3 for 6 photos: per photo $0.172, total $1.032", sc(p6).slide_count === 6 && eq(sc(p6).total, { key_usd: 1.008, reading_usd: 0.024, total_usd: 1.032 }), JSON.stringify(sc(p6).total));
  const pb = await h.call("plan_carousel", { styles: ["now", "now"] });
  check("B plan_carousel with a duplicated style → refused in words", pb.isError === true && /Pick 1–7 different styles/.test(text(pb)), text(pb));
  const pn = await h.call("plan_carousel", { styles: ["now"], counts: { now: 3 } });
  check("B counts.now 3 → refused by the schema (now ≤ 2)", pn.isError === true, text(pn));
  await h.close();
}

// ── C. generate_carousel ─────────────────────────────────────────────────────────────────────────────
const GEN = { photo_url: PHOTO, character_id: ELENA };
for (const [name, args, words, withKey] of [
  ["another user's photo", { ...GEN, photo_url: `${S}/uploads/${OTHER}/x.jpg` }, "photo_url must be one of your own pictures", true],
  ["a foreign URL", { ...GEN, photo_url: "https://example.com/a.jpg" }, "photo_url must be one of your own pictures", true],
  ["a video", { ...GEN, photo_url: `${S}/uploads/${UID}/clip.mp4` }, "The photo must be a picture, not a video.", true],
  ["an unknown character", { ...GEN, character_id: "c0000000-0000-4000-8000-000000000099" }, "no character with that id", true],
  ["a character with no face", { ...GEN, character_id: NOFACE }, "Nora has no face picture yet", true],
  ["another character's face picture", { ...GEN, face_asset_id: B1 }, "that face picture isn't Elena's", true],
  ["no active Atlas key", GEN, car.NO_KEY_WORDS, false],
] as const) {
  const db = fixture(withKey);
  reset();
  const h = await harness(db);
  const r = await h.call("generate_carousel", args as Obj);
  check(`C generate_carousel ${name} → refused before the guard, nothing written`, r.isError === true && text(r).includes(words) && idx("guard:") < 0 && !paidOrWrite() && db.writes.length === 0,
    JSON.stringify({ t: text(r), log }));
  await h.close();
}
check("C the no-key words are generate_video's", car.NO_KEY_WORDS === "no_key: this account has no active key, so nothing can be sent. The owner adds one under Settings › Keys.");
{
  // PK1 (2026-10-30): the photo is read on the account's own OpenRouter key — none → refused before the guard
  const db = fixture(true, false);
  reset();
  const h = await harness(db);
  const r = await h.call("generate_carousel", GEN as Obj);
  check("C generate_carousel no OpenRouter key (PK1) → no_openrouter_key before the guard, nothing written",
    r.isError === true && /^no_openrouter_key: /.test(text(r)) && idx("guard:") < 0 && !paidOrWrite() && db.writes.length === 0, JSON.stringify({ t: text(r), log }));
  await h.close();
}
{
  const db = fixture();
  reset();
  const h = await harness(db, { spend: "CAP REFUSED (golden)" });
  const r = await h.call("generate_carousel", GEN);
  check("C the cap short → slot, then spend(8 slides, 0.228), then nothing", r.isError === true && text(r).includes("CAP REFUSED (golden)") &&
    idx("guard:slot") < idx("guard:spend:carousel (8 slides):0.228") && idx("guard:spend:carousel (8 slides):0.228") >= 0 && !paidOrWrite() && db.writes.length === 0,
    JSON.stringify(log));
  await h.close();
}
{
  const db = fixture();
  reset();
  const paused = "The agent is switched off (Settings › Claude connector › Safety) — nothing is started until it is on again. Nothing was sent.";
  const h = await harness(db, { slot: paused, spend: paused });
  const r = await h.call("generate_carousel", { ...GEN, styles: ["moment", "pro"], per_style: 3 });
  check("C a paused token → refused with the guard's words, nothing written", r.isError === true && text(r) === paused && !paidOrWrite() && db.writes.length === 0, text(r));
  await h.close();
}
{
  const db = fixture();
  reset();
  const h = await harness(db);
  const r = await h.call("generate_carousel", { ...GEN, styles: ["moment", "pro"], per_style: 3 });
  const s = calls.start[0];
  check("C ok: slot → spend(6 slides, 0.172) → stamp → start", !r.isError && idx("guard:slot") < idx("guard:spend:carousel (6 slides):0.172") &&
    idx("guard:spend") < idx("guard:stamp") && idx("guard:stamp") < idx("start:carousel"), JSON.stringify(log));
  check("C the core gets 6 fresh unique ids, the photo, Elena, her ★ face, the plan and the stamp",
    s && s.body.ids.length === 6 && new Set(s.body.ids).size === 6 && s.body.photoUrl === PHOTO && s.body.characterId === ELENA && s.body.faceAssetId === F1 &&
    eq(s.body.styles, ["moment", "pro"]) && s.body.perStyle === 3 && eq(s.extraParams, STAMP) && s.deadlineMs === DEADLINE, JSON.stringify(s));
  check("C the answer: carousel_id, slides (id, style, n, status) in plan order, the cost", sc(r).carousel_id === "ca000000-0000-4000-8000-000000000001" &&
    eq((sc(r).slides as Any[]).map((x) => `${x.name}:${x.status}`), ["moment_1:running", "moment_2:running", "moment_3:running", "pro_1:running", "pro_2:running", "pro_3:running"]) &&
    (sc(r).slides as Any[]).every((x: Any, i: number) => x.id === s.body.ids[i]) && Math.abs(sc(r).usd.key_usd - 0.168) < 1e-9 && /out of order/.test(sc(r).next), text(r).slice(0, 400));
  reset();
  await h.call("generate_carousel", { ...GEN, face_asset_id: F2 });
  check("C a picked face picture is passed on", calls.start[0]?.body.faceAssetId === F2);
  await h.close();
}
// the note (2026-10-06, opus5-changes/2026-10-07-models/g-sent-notes): beside the stamp, so every slide row carries it
{
  const db = fixture();
  reset();
  const h = await harness(db);
  const r = await h.call("generate_carousel", { ...GEN, note: " for Adam's Monday post " });
  check("C generate_carousel: `note` rides beside the stamp to every slide (params.note), trimmed",
    !r.isError && eq(calls.start[0]?.extraParams, { ...STAMP, note: "for Adam's Monday post" }), JSON.stringify(calls.start[0]?.extraParams));
  await h.close();
}
for (const [status, error, want, rows] of [
  [428, "no_atlas_key", car.NO_KEY_WORDS, false],
  [409, "This photo is already being made into a carousel of Elena. Wait for that one to finish.", "Not sent: This photo is already being made into a carousel of Elena.", false],
  [422, "Couldn't read the photo: the model declined", "Not made: Couldn't read the photo: the model declined (carousel e0000000-0000-4000-8000-000000000004", true],
  [502, "Uploading the photo to Atlas failed: boom", "Not made: Uploading the photo to Atlas failed: boom (carousel e0000000-0000-4000-8000-000000000004", true],
] as const) {
  const db = fixture();
  const written = rows ? carouselRows(C4, "2026-10-05T11:30:00Z", Array(8).fill("failed"), { sentence: null, error }) : [];
  db.tables.generations.push(...written);
  reset();
  const h = await harness(db, {}, fakeDeps(db, {
    startCarousel: async () => { log.push("start:carousel"); return { ok: false, status, error, ...(rows ? { generationIds: written.map((x) => x.id) } : {}) }; },
  }));
  const r = await h.call("generate_carousel", GEN);
  check(`C the core's ${status} → "${want.slice(0, 40)}…"`, r.isError === true && text(r).startsWith(want) && (status !== 422 || /no slide was sent/.test(text(r))), text(r));
  await h.close();
}

// ── D. get_carousel / list_carousels / jobView ───────────────────────────────────────────────────────
function readFixture(): FakeDb {
  const db = fixture();
  db.tables.generations.push(
    ...carouselRows(C1, "2026-10-05T09:00:00Z", ["completed", "completed", "completed", "completed", "completed", "failed", "completed", "completed"]),
    ...carouselRows(C2, "2026-10-05T10:00:00Z", ["completed", "processing", "processing", "pending", "completed", "completed", "failed", "processing"], { batch: "ba000000-0000-4000-8000-000000000001", item: "it-1" }),
    ...carouselRows(C3, "2026-10-05T11:00:00Z", Array(8).fill("pending"), { sentence: null, character: NOFACE }),
    { id: "0f000000-0000-4000-8000-000000000001", user_id: UID, status: "completed", mode: "video", params: {}, created_at: "2026-10-05T11:59:00Z", archived_at: null, image_urls: [], character_id: ELENA },
    { ...carouselRows("e0000000-0000-4000-8000-000000000009", "2026-10-05T11:50:00Z", Array(8).fill("completed"))[0], archived_at: "2026-10-05T12:00:00Z" },
    { ...carouselRows("e0000000-0000-4000-8000-000000000008", "2026-10-05T11:40:00Z", Array(8).fill("completed"))[0], user_id: OTHER },
  );
  return db;
}
{
  const db = readFixture();
  reset();
  const h = await harness(db);
  const g = await h.call("get_carousel", { carousel_id: C1 });
  const v = sc(g);
  check("D get_carousel: the photo, the character, the face asset (url read), the plan", !g.isError && v.photo_url === PHOTO && v.character.id === ELENA && v.character.name === "Elena" &&
    v.face.asset_id === F1 && /face\.jpg$/.test(v.face.url) && v.plan.summary === "now · big · moment · pro × 2", text(g).slice(0, 300));
  check("D get_carousel: the reading (shot, face full, face line, use_ref, kept)", v.reading?.shot === "mirror selfie" && v.reading.face_visible === "full" &&
    v.reading.face_line === "face reference sent · face fully visible" && v.reading.use_ref === true && eq(v.reading.kept, ["the phone"]), JSON.stringify(v.reading));
  const sl = v.slides as Any[];
  check("D get_carousel: every slide by idx with its sentence, url when done, declined flagged, settled_by",
    sl.length === 8 && sl.every((s, i) => s.idx === i + 1) && sl[0].sentence === "pose now 1" && /now_1\.jpg$/.test(sl[0].url) && sl[0].settled_by === "webhook" &&
    sl[5].status === "declined" && sl[5].declined === true && sl[5].url === null && sl[5].can_retry === true && /blocked/.test(sl[5].error), JSON.stringify(sl[5]));
  check("D get_carousel: the line + cost (7 billed slides + the reading)", v.line === "7 of 8 done · 1 declined" && v.status === "done" && eq(v.cost, { key_usd: 0.196, reading_usd: 0.0041, total_usd: 0.2001 }), JSON.stringify({ l: v.line, c: v.cost }));
  const g2 = await h.call("get_carousel", { carousel_id: C2 });
  check("D get_carousel of a batch's carousel: in flight + batch_id", sc(g2).line === "3 of 8 done · 1 declined · 4 in flight" && sc(g2).status === "running" && sc(g2).batch_id === "ba000000-0000-4000-8000-000000000001", sc(g2).line);
  const g3 = await h.call("get_carousel", { carousel_id: C3 });
  check("D get_carousel while reading: no reading yet, slides 'reading the photo'", sc(g3).status === "reading the photo" && sc(g3).reading === null && (sc(g3).slides as Any[]).every((s) => s.status === "reading the photo"));
  const gx = await h.call("get_carousel", { carousel_id: "e0000000-0000-4000-8000-000000000008" });
  const ga = await h.call("get_carousel", { carousel_id: "e0000000-0000-4000-8000-000000000009" });
  check("D get_carousel: another user's / an archived carousel → not found", gx.isError === true && ga.isError === true && /No carousel with that id/.test(text(gx)));
  check("D reads write nothing, call no guard", db.writes.length === 0 && idx("guard:") < 0);

  const l = await h.call("list_carousels", {});
  const ls = sc(l).carousels as Any[];
  check("D list_carousels: newest first, own + unarchived only, videos left out", eq(ls.map((c) => c.carousel_id), [C3, C2, C1]), JSON.stringify(ls.map((c) => c.carousel_id)));
  check("D list_carousels: counts, line, cost, batch_id", ls[1].slides.done === 3 && ls[1].slides.in_flight === 4 && ls[1].batch_id === "ba000000-0000-4000-8000-000000000001" &&
    ls[2].line === "7 of 8 done · 1 declined" && !("batch_id" in ls[2]) && ls[2].cost.key_usd === 0.196 && ls[0].character_id === NOFACE, JSON.stringify(ls[1]));
  const lr = await h.call("list_carousels", { status: "running" });
  check("D list_carousels status running = reading + rendering", eq((sc(lr).carousels as Any[]).map((c) => c.carousel_id), [C3, C2]));
  const ld = await h.call("list_carousels", { status: "done" });
  check("D list_carousels status done", eq((sc(ld).carousels as Any[]).map((c) => c.carousel_id), [C1]));
  const lc = await h.call("list_carousels", { character_id: NOFACE });
  check("D list_carousels character_id filter", eq((sc(lc).carousels as Any[]).map((c) => c.carousel_id), [C3]));
  const l1 = await h.call("list_carousels", { limit: 1 });
  check("D list_carousels limit 1 → the newest + more: 2", (sc(l1).carousels as Any[]).length === 1 && sc(l1).more === 2);
  await h.close();

  const jv = jobView(db.tables.generations.find((r) => (r.params as Any)?.carousel?.id === C1 && (r.params as Any).carousel.idx === 6) as Any);
  check("D jobView of a slide: mode carousel, kind image, carousel {id, idx, of, style, n, slide}", jv.mode === "carousel" && jv.kind === "image" &&
    eq(jv.carousel, { id: C1, idx: 6, of: 8, style: "moment", n: 2, slide: "moment_2" }) && (jv.cost as Any).key_usd === 0.028, JSON.stringify(jv.carousel));
  const jw = jobView(db.tables.generations.find((r) => r.mode === "video") as Any);
  check("D jobView of a video: no carousel field", !("carousel" in jw));
  const { READ_SHAPES } = await import("@/lib/mcp/tools/read");
  check("D list_jobs takes mode \"carousel\"", READ_SHAPES.list_jobs.mode.safeParse("carousel").success);
}

// ── E. retry_carousel_slide, carousel_again ──────────────────────────────────────────────────────────
{
  const db = readFixture();
  const slides = db.tables.generations.filter((r) => (r.params as Any)?.carousel?.id === C1);
  const declined = slides[5];
  reset();
  const h = await harness(db);
  const r = await h.call("retry_carousel_slide", { generation_id: declined.id });
  check("E retry: slot → spend(one slide 0.028) → stamp → the core (manual, the stamp)", !r.isError && idx("guard:slot") < idx("guard:spend:carousel slide:0.028") &&
    idx("guard:spend") < idx("start:retry") && calls.retry[0]?.opts.source === "manual" && eq(calls.retry[0]?.opts.extraParams, STAMP) && calls.retry[0]?.row.id === declined.id &&
    sc(r).slide === "moment_2" && sc(r).carousel_id === C1, JSON.stringify({ log, r: text(r) }));
  for (const [what, row, words] of [
    ["a done slide", slides[0], "This slide is already done."],
    ["a slide in flight", db.tables.generations.find((x) => (x.params as Any)?.carousel?.id === C2 && x.status === "processing"), "This slide is still being made."],
    ["a video row", db.tables.generations.find((x) => x.mode === "video"), "no carousel slide with that id"],
  ] as const) {
    reset();
    const rr = await h.call("retry_carousel_slide", { generation_id: (row as Row).id });
    check(`E retry ${what} → refused before the guard`, rr.isError === true && text(rr).includes(words) && idx("guard:") < 0 && !paidOrWrite(), text(rr));
  }
  const noPrompt = carouselRows(C4, "2026-10-05T11:30:00Z", Array(8).fill("failed"), { sentence: null, error: "Couldn't read the photo: x" });
  db.tables.generations.push(...noPrompt);
  reset();
  const rn = await h.call("retry_carousel_slide", { generation_id: noPrompt[0].id });
  check("E retry a slide that never got its prompt → \"Make the carousel again\" (carousel_again), before the guard",
    rn.isError === true && text(rn).includes("never got its prompt") && text(rn).includes("Make the carousel again") && text(rn).includes(`carousel_again with carousel_id ${C4}`) && idx("guard:") < 0, text(rn));
  await h.close();

  const h2 = await harness(db, {}, fakeDeps(db, { retryCarouselSlide: async () => ({ ok: false, status: 428, error: "no_atlas_key", outcome: "unchanged" }) }));
  reset();
  const r428 = await h2.call("retry_carousel_slide", { generation_id: declined.id });
  check("E retry: the core's 428 → generate_video's words", r428.isError === true && text(r428) === car.NO_KEY_WORDS);
  await h2.close();
  const h3 = await harness(db, { spend: "CAP (golden)" });
  reset();
  const rc = await h3.call("retry_carousel_slide", { generation_id: declined.id });
  check("E retry: the cap short → nothing sent", rc.isError === true && text(rc).includes("CAP (golden)") && !log.includes("start:retry"));
  await h3.close();

  const h4 = await harness(db);
  reset();
  const a = await h4.call("carousel_again", { carousel_id: C1 });
  const s = calls.start[0];
  check("E carousel_again: the same photo, character, face and plan → a new carousel, guarded first", !a.isError && s.body.photoUrl === PHOTO && s.body.characterId === ELENA &&
    s.body.faceAssetId === F1 && eq(s.body.styles, ["now", "big", "moment", "pro"]) && s.body.perStyle === 2 && s.body.ids.length === 8 && sc(a).again_of === C1 &&
    idx("guard:spend:carousel (8 slides):0.228") >= 0 && idx("guard:spend") < idx("start:carousel"), JSON.stringify(s?.body));
  reset();
  await h4.call("carousel_again", { carousel_id: C1, styles: ["pro"], per_style: 4 });
  check("E carousel_again with a new plan: pro × 4", eq(calls.start[0]?.body.styles, ["pro"]) && calls.start[0]?.body.perStyle === 4 && calls.start[0]?.body.ids.length === 4);
  reset();
  const ax = await h4.call("carousel_again", { carousel_id: "e0000000-0000-4000-8000-000000000077" });
  check("E carousel_again of an unknown carousel → refused, nothing", ax.isError === true && idx("guard:") < 0 && !paidOrWrite());
  await h4.close();
}

// E2 the glue: the REAL retryCarouselSlide stamps params.via at its claim (extraParams), before the (stubbed) submit
{
  const { retryCarouselSlide } = await import("@/lib/carousel/retry");
  const db = readFixture();
  const declined = db.tables.generations.find((r) => (r.params as Any)?.carousel?.id === C1 && r.status === "failed")!;
  (declined.params as Any).carousel.inputs = { photo: "https://atlas.example/in/photo.jpg", face: "https://atlas.example/in/face.jpg" };
  reset();
  const r = await retryCarouselSlide(db as Any, UID, { id: declined.id as string }, { source: "manual", deadlineMs: Date.now() + 60_000, extraParams: STAMP });
  check("E2 the real retry: the claim write carries params.via = the stamp (the submit fails at the stub: nothing reaches Atlas)",
    eq((declined.params as Any).via, STAMP.via) && (declined.params as Any).carousel.retried === 1 && r.ok === false && log.some((l) => l.startsWith("fetch:")) && declined.status === "failed",
    JSON.stringify({ via: (declined.params as Any).via, r, st: declined.status }));
}

// ── F. Bulk ──────────────────────────────────────────────────────────────────────────────────────────
const photos = (n: number) => Array.from({ length: n }, (_, i) => `${S}/uploads/${UID}/bulk/p${i + 1}.jpg`);
{
  const db = fixture();
  reset();
  const h = await harness(db, { spend: "CAP (golden)" });
  const r = await h.call("create_carousel_batch", { photo_urls: photos(2), character_id: ELENA });
  check("F create: the WHOLE batch on the cap first (2 × 0.228 = 0.456), no slot; refused → nothing written",
    r.isError === true && idx("guard:spend:carousels batch (2 photos × 8 slides):0.456") >= 0 && idx("guard:slot") < 0 && db.writes.length === 0, JSON.stringify(log));
  await h.close();
}
{
  const db = fixture(false);
  reset();
  const h = await harness(db);
  const r = await h.call("create_carousel_batch", { photo_urls: photos(2), character_id: ELENA });
  check("F create without a key → generate_video's words, nothing written", r.isError === true && text(r) === car.NO_KEY_WORDS && db.writes.length === 0);
  const r2 = await h.call("create_carousel_batch", { photo_urls: [photos(1)[0], photos(1)[0]], character_id: ELENA });
  check("F create with the same photo twice → refused (the core's words)", r2.isError === true && (/twice/.test(text(r2)) || text(r2) === car.NO_KEY_WORDS), text(r2));
  await h.close();
}
const BATCH_PHOTOS = 5;
let batchId = "";
let bulkDb: FakeDb;
{
  const db = fixture();
  bulkDb = db;
  reset();
  const h = await harness(db);
  const bad = await h.call("create_carousel_batch", { photo_urls: [...photos(1), `${S}/uploads/${OTHER}/x.jpg`], character_id: ELENA });
  check("F create with another user's photo → refused, nothing written", bad.isError === true && /Photo 2 must be one of your own files/.test(text(bad)) && db.writes.length === 0, text(bad));
  const both = await h.call("create_carousel_batch", { photo_urls: photos(1), photos: [{ url: photos(1)[0] }], character_id: ELENA });
  check("F create with photo_urls AND photos → refused", both.isError === true && /OR/.test(text(both)));
  reset();
  const r = await h.call("create_carousel_batch", { photos: photos(BATCH_PHOTOS).map((url, i) => ({ url, name: `IMG_${i + 1}.jpg` })), character_id: ELENA, styles: ["moment", "pro"], per_style: 1 });
  batchId = sc(r).batch_id;
  const b = db.tables.bulk_batches[0] as Any;
  check("F create ok: the real core's batch (kind carousel, the face resolved once, the plan) + 5 items, planned cost",
    !r.isError && b?.id === batchId && b.params.kind === "carousel" && b.params.faceAssetId === F1 && eq(b.params.plan, { styles: ["moment", "pro"], perStyle: 1 }) &&
    db.tables.bulk_items.length === 5 && db.tables.bulk_items.every((it, i) => it.status === "captioned" && it.idx === i) &&
    eq(sc(r).planned, { key_usd: 0.28, reading_usd: 0.02, total_usd: 0.3 }) && sc(r).slides_per_photo === 2 && /run_carousel_batch/.test(sc(r).next), text(r).slice(0, 300));
  check("F create: spend checked (5 × 0.06 = 0.3) before the first write", idx("guard:spend:carousels batch (5 photos × 2 slides):0.3") >= 0 && idx("guard:spend") < idx("write:"), JSON.stringify(log));
  await h.close();
}
{
  const db = bulkDb!;
  reset();
  const h = await harness(db);
  const r = await h.call("run_carousel_batch", { batch_id: batchId, max_photos: 2 });
  check("F run max_photos 2: two submitted (in idx order), 3 left, 'call again'", !r.isError && (sc(r).submitted as Any[]).length === 2 &&
    eq(calls.submit.map((c) => c.raw.itemId), db.tables.bulk_items.slice(0, 2).map((it) => it.id)) && sc(r).left === 3 && /call run_carousel_batch again/.test(sc(r).next), text(r).slice(0, 300));
  check("F run: the guard before EACH photo (slot + spend 0.06), each before its submit",
    log.filter((l) => l === "guard:slot").length === 2 && log.filter((l) => l === "guard:spend:carousel (2 slides):0.06").length === 2 &&
    idx("guard:spend") < idx("submit:"), JSON.stringify(log));
  check("F run: the stamp reaches startCarousel through submitCarouselItem's start", calls.start.length === 2 && calls.start.every((s) => eq(s.extraParams, STAMP)));
  check("F run: the budget handed on is the request's time left", calls.submit.every((c) => c.opts.budgetMs === DEADLINE - NOW - 10_000));
  await h.close();

  reset();
  const h2 = await harness(db, { spend: "CAP NOW (golden)", spendAfter: 1 });
  const r2 = await h2.call("run_carousel_batch", { batch_id: batchId, max_photos: 3 });
  check("F run: the cap runs out after one photo → stopped with its words, the rest left", !r2.isError && (sc(r2).submitted as Any[]).length === 1 && sc(r2).stopped === "CAP NOW (golden)" && sc(r2).left === 2,
    text(r2).slice(0, 300));
  await h2.close();

  reset();
  const h3 = await harness(db, { spend: "CAP ZERO (golden)" });
  const r3 = await h3.call("run_carousel_batch", { batch_id: batchId });
  check("F run: refused at the first photo → isError, nothing submitted", r3.isError === true && text(r3) === "CAP ZERO (golden)" && calls.submit.length === 0);
  await h3.close();

  reset();
  let t = NOW;
  const h4 = await harness(db, {}, { ...fakeDeps(db), now: () => (t += 100_000) });
  const r4 = await h4.call("run_carousel_batch", { batch_id: batchId, max_photos: 3 });
  check("F run: stops when the request's time is short (a photo needs ≈ 2 min)", !r4.isError && (sc(r4).submitted as Any[]).length <= 1 && /time is used up/.test(sc(r4).stopped ?? "") && sc(r4).left >= 1,
    text(r4).slice(0, 300));
  await h4.close();
}
{
  const db = bulkDb!;
  // the slide rows of the first two photos (as startCarousel would write them)
  const [i1, i2] = db.tables.bulk_items;
  const r1 = PLAN8.slice(4, 6).map(([style, n], k) => slideRow({ carousel: "e1000000-0000-4000-8000-000000000001", idx: k + 1, of: 2, style, n, status: k ? "failed" : "completed", created: "2026-10-05T12:01:00Z", batch: batchId, item: i1.id as string, analysisUsd: 0.004, error: k ? "blocked by policy" : null }));
  const r2 = PLAN8.slice(4, 6).map(([style, n], k) => slideRow({ carousel: "e1000000-0000-4000-8000-000000000002", idx: k + 1, of: 2, style, n, status: "processing", created: "2026-10-05T12:02:00Z", batch: batchId, item: i2.id as string }));
  db.tables.generations.push(...r1, ...r2);
  i1.generation_id = r1[0].id;
  i2.generation_id = r2[0].id;
  reset();
  const h = await harness(db);
  const g = await h.call("get_carousel_batch", { batch_id: batchId });
  const ph = sc(g).photos as Any[];
  check("F get_carousel_batch: per photo from the slide rows", !g.isError && ph.length === 5 && ph[0].state === "done" && ph[0].line === "1 of 2 slides · 1 declined" &&
    ph[1].state === "running" && ph[1].line === "0 of 2 slides" && ph[0].name === "IMG_1.jpg" && ph[0].carousel_id === "e1000000-0000-4000-8000-000000000001", JSON.stringify(ph.slice(0, 2)));
  check("F get_carousel_batch: totals + cost + the zip is the app's", sc(g).totals.done >= 1 && sc(g).totals.slides_declined === 1 && sc(g).totals.slides_in_flight === 2 &&
    sc(g).cost.key_usd === 0.084 && /the app's: Bulk › this batch › Download · zip/.test(sc(g).zip) && sc(g).plan === "moment · pro × 1", JSON.stringify({ t: sc(g).totals, c: sc(g).cost }));
  check("F get_carousel_batch writes nothing, no guard", idx("write:") < 0 && idx("guard:") < 0);
  const gx = await h.call("get_carousel_batch", { batch_id: "ba000000-0000-4000-8000-000000000099" });
  check("F get_carousel_batch of an unknown batch → refused", gx.isError === true && /No carousels batch/.test(text(gx)));

  const c0 = await h.call("cancel_carousel_batch", { batch_id: batchId });
  check("F cancel without confirm → refused (the schema), nothing changed", c0.isError === true && (db.tables.bulk_batches[0] as Any).status !== "cancelled");
  reset();
  const c1 = await h.call("cancel_carousel_batch", { batch_id: batchId, confirm: true });
  check("F cancel with confirm → cancelled, in-flight slides named, no guard", !c1.isError && (db.tables.bulk_batches[0] as Any).status === "cancelled" && sc(c1).changed === true &&
    sc(c1).slides_in_flight === 2 && /billed/.test(sc(c1).note) && idx("guard:") < 0, text(c1));
  const c2 = await h.call("cancel_carousel_batch", { batch_id: batchId, confirm: true });
  check("F cancel again → already cancelled, nothing changed", !c2.isError && sc(c2).changed === false);
  reset();
  const rr = await h.call("run_carousel_batch", { batch_id: batchId });
  check("F run a cancelled batch → refused, nothing submitted", rr.isError === true && /cancelled/.test(text(rr)) && calls.submit.length === 0);
  await h.close();

  // the paused token: cancel still answers (a stop), run refused by the guard
  const db2 = fixture();
  db2.tables.bulk_batches.push({ id: "ba000000-0000-4000-8000-000000000002", user_id: UID, name: "x", total: 1, status: "running", created_at: "2026-10-05T12:00:00Z",
    params: { kind: "carousel", characterId: ELENA, characterName: "Elena", faceAssetId: F1, faceUrl: null, plan: { styles: ["now"], perStyle: 1 }, costPerItem: 0, photos: 1 } });
  db2.tables.bulk_items.push({ id: "1e000000-0000-4000-8000-000000000001", batch_id: "ba000000-0000-4000-8000-000000000002", user_id: UID, idx: 0, source_url: photos(1)[0], status: "captioned", error: null, generation_id: null, params: {} });
  const paused = "The agent is switched off (Settings › Claude connector › Safety) — nothing is started until it is on again. Nothing was sent.";
  reset();
  const hp = await harness(db2, { slot: paused, spend: paused });
  const rp = await hp.call("run_carousel_batch", { batch_id: "ba000000-0000-4000-8000-000000000002" });
  check("F run with a paused token → refused, nothing submitted", rp.isError === true && text(rp) === paused && calls.submit.length === 0);
  const cp = await hp.call("cancel_carousel_batch", { batch_id: "ba000000-0000-4000-8000-000000000002", confirm: true });
  check("F cancel with a paused token → still cancels (a stop)", !cp.isError && sc(cp).status === "cancelled");
  await hp.close();
}

// ── E3 (2026-10-12): slide URLs in the listings, "this photo will keep failing", the batch past 3 photos in the background ──
{
  const db = readFixture();
  // C1's declined slide (moment_2) was already resent once (retried 1) and declined again → it keeps failing
  const dec = db.tables.generations.find((r) => (r.params as Any)?.carousel?.id === C1 && (r.params as Any).carousel.style === "moment" && (r.params as Any).carousel.n === 2)!;
  (dec.params as Any).carousel.retried = 1;
  reset();
  const h = await harness(db);
  const l = await h.call("list_carousels", {});
  const c1 = (sc(l).carousels as Any[]).find((c) => c.carousel_id === C1);
  check("E3 list_carousels carries slide_urls: the done slides' pictures in slide order {idx, name, url}",
    (c1.slide_urls as Any[]).length === 7 && c1.slide_urls[0].idx === 1 && c1.slide_urls[0].name === "now_1" && /now_1\.jpg$/.test(c1.slide_urls[0].url) &&
      !(c1.slide_urls as Any[]).some((s) => s.name === "moment_2"), JSON.stringify(c1.slide_urls?.slice(0, 2)));
  check(`E3 list_carousels: the slide declined twice is named in keeps_failing with "${car.KEEP_FAILING_WORDS}"`,
    eq(c1.keeps_failing, ["moment_2"]) && c1.note === "this photo will keep failing", JSON.stringify(c1));
  const g = await h.call("get_carousel", { carousel_id: C1 });
  const s6 = (sc(g).slides as Any[]).find((s) => s.name === "moment_2");
  check("E3 get_carousel: that slide says keeps_failing + the note, can_retry false", s6.keeps_failing === true && s6.note === "this photo will keep failing" && s6.can_retry === false, JSON.stringify(s6));
  reset();
  const rt = await h.call("retry_carousel_slide", { generation_id: dec.id });
  check("E3 retry_carousel_slide on a slide declined twice → refused with the sentence, before the key and the guard, nothing sent",
    rt.isError === true && text(rt) === car.KEEP_FAILING_REFUSAL && /this photo will keep failing/.test(text(rt)) && idx("guard:") < 0 && calls.retry.length === 0, text(rt));
  // a slide declined ONCE (retried 0) may still be retried
  const once = db.tables.generations.find((r) => (r.params as Any)?.carousel?.id === C2 && r.status === "failed")!;
  const r1 = await h.call("retry_carousel_slide", { generation_id: once.id });
  check("E3 a slide declined once (not yet resent) is still retried", r1.isError !== true && calls.retry.length === 1, text(r1));
  await h.close();
}
{
  // the batch: past RUN_SYNC_MAX_PHOTOS → answers at once with job_id; the photos go in the background, waiting for a slot
  const db = fixture();
  reset();
  const h0 = await harness(db);
  const made = await h0.call("create_carousel_batch", { photo_urls: photos(5), character_id: ELENA, styles: ["now"], per_style: 1 });
  const bid = sc(made).batch_id as string;
  await h0.close();
  reset();
  let work: (() => Promise<unknown>) | null = null;
  const sleeps: number[] = [];
  let slotRefusals = 1; // the first photo's slot is full once: the background waits and asks again
  const slotWords = "1 job is in flight and this token allows 1 at a time. Wait for one to finish (reconcile, then get_job) before starting another. Nothing was sent.";
  const guardDeps = { ...fakeDeps(db), background: (w: () => Promise<unknown>) => { work = w; }, sleep: async (ms: number) => { sleeps.push(ms); } };
  const server = new McpServer({ name: "golden", version: "0" });
  const g = fakeGuard({});
  const slotGuard = { ...g, async assertSlot() { log.push("guard:slot"); if (slotRefusals-- > 0) throw new McpRefusal(slotWords); } };
  car.registerCarousel(server, { userId: UID, tokenId: "tok-golden", tokenName: "golden", admin: db, guard: slotGuard, deadlineMs: DEADLINE } as Any, guardDeps);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "golden-client", version: "0" });
  await client.connect(b);
  const r = (await client.callTool({ name: "run_carousel_batch", arguments: { batch_id: bid } })) as Any;
  check("E3 run_carousel_batch with 5 photos → at once {job_id = the batch, status sending}, nothing submitted yet",
    !r.isError && sc(r).job_id === bid && sc(r).status === "sending" && sc(r).sending === 5 && calls.submit.length === 0 && typeof work === "function" &&
      /get_carousel_batch/.test(sc(r).next), text(r).slice(0, 300));
  await (work as unknown as () => Promise<unknown>)();
  check("E3 the background run sends all 5, one by one, each after its own guard; a full slot is waited for (15 s), not a stop",
    calls.submit.length === 5 && eq(sleeps, [car.SLOT_WAIT_MS]) && log.filter((x) => x === "guard:slot").length === 6 &&
      db.tables.bulk_items.every((it) => !!it.generation_id), JSON.stringify({ submits: calls.submit.length, sleeps, log: log.slice(0, 8) }));
  check("E3 each photo's start takes the stamp after ITS guard (the claim of that photo)", calls.start.length === 5 && calls.start.every((s) => eq(s.extraParams, STAMP)) &&
    log.indexOf("guard:stamp") > log.indexOf("guard:spend:carousel (1 slides):0.032"), JSON.stringify(log));
  const three = (await client.callTool({ name: "run_carousel_batch", arguments: { batch_id: bid, max_photos: 3 } })) as Any;
  check("E3 nothing left → done at once", !three.isError && sc(three).left === 0, text(three));
  await client.close();
  await server.close();
}
{
  // get_carousel_batch carries slide_urls per photo
  const photo = car.batchPhotoView(
    { id: "it-9", idx: 0, source_url: PHOTO, status: "done", error: null, generation_id: null, params: {} },
    carouselRows("e9000000-0000-4000-8000-000000000001", "2026-10-05T09:00:00Z", Array(8).fill("completed"), { batch: "b", item: "it-9" }) as Any,
    8,
  );
  check("E3 get_carousel_batch's photo: slide_urls [{idx, name, url}] of the done slides", (photo.slide_urls as Any[]).length === 8 && (photo.slide_urls as Any[])[7].name === "pro_2", JSON.stringify(photo.slide_urls));
}

// ── OF1. the owner-id set: a former owner's photo passes the tool's check AND the set reaches every core ──
{
  const SET = [UID, OTHER];
  const former = `${S}/uploads/${OTHER}/x.jpg`;
  const withSet: Obj = { ownerIds: SET };
  // generate_carousel → startCarousel's input carries the set
  {
    const db = fixture();
    reset();
    const h = await harness(db, {}, fakeDeps(db), withSet);
    const r = await h.call("generate_carousel", { photo_url: former, character_id: ELENA });
    check("OF1 generate_carousel: a former owner's photo + the ctx's set → started; startCarousel gets ownerIds",
      !r.isError && calls.start.length === 1 && eq(calls.start[0]?.ownerIds, SET) && calls.start[0]?.body.photoUrl === former, text(r).slice(0, 300));
    await h.close();
    reset();
    const h0 = await harness(db);
    const r0 = await h0.call("generate_carousel", { photo_url: former, character_id: ELENA });
    check("OF1 generate_carousel: the same photo WITHOUT the set stays refused", r0.isError === true && text(r0).includes("photo_url must be one of your own pictures") && calls.start.length === 0, text(r0));
    await h0.close();
  }
  // carousel_again + retry_carousel_slide
  {
    const db = readFixture();
    const declined = db.tables.generations.find((r) => (r.params as Any)?.carousel?.id === C1 && r.status === "failed")!;
    reset();
    const h = await harness(db, {}, fakeDeps(db), withSet);
    const a = await h.call("carousel_again", { carousel_id: C1 });
    check("OF1 carousel_again: startCarousel gets ownerIds", !a.isError && eq(calls.start[0]?.ownerIds, SET), text(a).slice(0, 300));
    reset();
    const rr = await h.call("retry_carousel_slide", { generation_id: declined.id });
    check("OF1 retry_carousel_slide: the retry core's opts carry ownerIds", !rr.isError && eq(calls.retry[0]?.opts.ownerIds, SET), text(rr).slice(0, 300));
    await h.close();
  }
  // create_carousel_batch (the REAL core, spied) + run_carousel_batch
  {
    const db = fixture();
    reset();
    let fourth: unknown = "unset";
    const spy = async (...a: Any[]) => { fourth = a[3]; return (createCarouselBatch as Any)(...a); };
    const deps = fakeDeps(db, { createCarouselBatch: spy });
    const h = await harness(db, {}, deps, withSet);
    const r = await h.call("create_carousel_batch", { photo_urls: [former, ...photos(1)], character_id: ELENA, styles: ["moment"], per_style: 1 });
    check("OF1 create_carousel_batch: a former owner's photo + the set → created; the core got the set as its 4th argument",
      !r.isError && eq(fourth, SET) && db.tables.bulk_items.length === 2 && db.tables.bulk_items[0]?.source_url === former, text(r).slice(0, 300));
    const bid = sc(r).batch_id;
    reset();
    const run = await h.call("run_carousel_batch", { batch_id: bid, max_photos: 1 });
    check("OF1 run_carousel_batch: submitCarouselItem's opts carry ownerIds", !run.isError && calls.submit.length === 1 && eq(calls.submit[0]?.opts.ownerIds, SET), text(run).slice(0, 300));
    await h.close();
    reset();
    const h0 = await harness(db);
    const r0 = await h0.call("create_carousel_batch", { photo_urls: [former], character_id: ELENA });
    check("OF1 create_carousel_batch: WITHOUT the set the former owner's photo is refused", r0.isError === true && /Photo 1 must be one of your own files/.test(text(r0)), text(r0));
    await h0.close();
  }
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  ✗ ${f}`);
  process.exit(1);
}
