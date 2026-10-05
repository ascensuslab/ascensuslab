// Bulk › Carousels golden (docs/BULK_CAROUSELS.md, 2026-10-04) — offline, free, NO network: every fetch is
// answered by a stub below (a call nobody stubbed fails the test), the database is an in-memory fake of
// supabase-js's builder, and startCarousel is stood in at its module boundary (submitCarouselItem's
// `start` option — the golden never loads the real one: no Gemini, no Atlas, no sharp). The real cores run:
// createCarouselBatch / submitCarouselItem (src/lib/bulkCarouselServer.ts) and the engine's real
// runCarousel (EngineCore, its reads swapped for the fake's).
//   A  the kind, the seed hand-off (bulk-handoff's `carousel`)
//   B  the pure parts: the photos (own files, twice, 50), the belt's live carousel, a dead key's jobs
//   C  createCarouselBatch: the rows as the contract says; every refusal before any write (the reader's
//      key, the plan, the character, the face picture, the photos, 428 without a key)
//   D  submitCarouselItem: ONE startCarousel per photo (two tabs racing), what it is sent, the first-slide
//      link, the claim released on 428, a refused key blames nothing (ok:false or every job refused), the
//      reading's failure recorded and linked, 409 never "cancelled", a cancelled batch, a live carousel
//      skipped, an all-failed one sent again, an orphan adopted, a throw releases the claim
//   E  the engine (runCarousel): 2 in flight, the optimistic slide rows, what is due (plain vs Retry), the
//      key / reader stops, cancelled, claimed / skipped
//   F  a photo's state from its slide rows (6 of 8, every slide failed at the reading, one declined, an
//      unlinked live carousel), the zip's names, batchCost / ETA, the view + the seed, History's aggregate
//   G  the routes' wiring
//   npx tsx scripts/carousel-bulk-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { StartCarouselFn } from "@/lib/bulkCarouselServer";

process.env.ATLAS_KEY_SECRET = "carousel-bulk-golden-throwaway-secret";
process.env.OPENROUTER_API_KEY = "stub-not-a-key"; // openrouterKeySet() only reads that it is set
delete process.env.ATLAS_WEBHOOK_BASE_URL;

const kinds = await import("@/lib/bulkKind");
const { MAX_CAROUSEL_PHOTOS } = await import("@/lib/bulkCarousel");
const srv = await import("@/lib/bulkCarouselServer");
const { sendBulkSeed, takeBulkSeed } = await import("@/lib/bulk-handoff");
const { EngineCore, CAROUSEL_SUBMIT_PARALLEL, WAN_NO_KEY_NOTICE, carouselZipEntries } = await import("@/components/bulk/batchEngineCore");
const { batchCost, batchCounts, carouselEtaSec, groupBySource, itemState } = await import("@/components/bulk/bulkDerive");
const { carouselItemView, slidesLine } = await import("@/components/bulk/carouselRowView");
const { aggregateGens, carouselBatchView, carouselSeedOf } = await import("@/components/bulk/batchData");
const { DEFAULT_PLAN, planSlides, slideCount } = await import("@/lib/carousel/types");
const { toCarouselPlan, carouselBatchBody } = await import("@/components/bulk/useBulkCarousels");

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
const near = (a: unknown, b: number) => typeof a === "number" && Math.abs(a - b) < 1e-9;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";
const CHAR = "22222222-2222-4222-8222-222222222222";
const FACE1 = "33333333-3333-4333-8333-333333333331";
const FACE2 = "33333333-3333-4333-8333-333333333332";
const BODY = "33333333-3333-4333-8333-333333333339";
const S = "https://storage.realstagram.ai";
const up = (name: string, user = UID) => `${S}/uploads/${user}/${name}`;

// ── the fetch stub ────────────────────────────────────────────────────────────
type Stub = (url: string, init: RequestInit | undefined) => Response | undefined | Promise<Response | undefined>;
let stub: Stub = () => undefined;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const r = await stub(url, init);
  if (!r) throw new Error(`unstubbed fetch: ${init?.method ?? "GET"} ${url}`);
  return r;
}) as typeof fetch;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const store = new Map<string, string>();
(globalThis as Any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
};

// ── the fake database (supabase-js's builder, the parts these paths use — upscale-bulk-golden's + range) ─
type Row = Any; // the fake rows are read field by field below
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
type Filter = (r: Row) => boolean;
function orFilter(expr: string): Filter {
  const conds = expr.match(/(?:[^,"]|"[^"]*")+/g) ?? [];
  const fs = conds.map((c): Filter => {
    const [col, op, ...rest] = c.split(".");
    const raw = rest.join(".").replace(/^"|"$/g, "");
    return (r) => {
      const v = valueAt(r, col);
      if (op === "is") return raw === "null" ? v === null : String(v) === raw;
      if (op === "eq") return String(v) === raw;
      if (op === "lt") return v !== null && String(v) < raw;
      if (op === "gt") return v !== null && String(v) > raw;
      throw new Error(`fake or(): op ${op}`);
    };
  });
  return (r) => fs.some((f) => f(r));
}
class FakeDb {
  tables: Record<string, Row[]> = { generations: [], atlas_keys: [], bulk_batches: [], bulk_items: [], characters: [], character_assets: [] };
  clock = Date.now();
  writes = 0;
  failInsert: (table: string) => { code?: string; message: string } | null = () => null;
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private filters: Filter[] = [];
  private payload: Obj | Obj[] = {};
  private want: "many" | "single" | "maybe" = "many";
  private ords: { col: string; asc: boolean }[] = [];
  private lim = Infinity;
  private from0 = 0;
  constructor(private db: FakeDb, private table: string) {}
  select() { return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => { const x = valueAt(r, c); return x === v || (typeof v === "string" && x !== null && String(x) === v); }); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(valueAt(r, c))); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => (valueAt(r, c) ?? null) === v); return this; }
  gte(c: string, v: string) { this.filters.push((r) => String(valueAt(r, c)) >= v); return this; }
  lt(c: string, v: string) { this.filters.push((r) => String(valueAt(r, c)) < v); return this; }
  or(expr: string) { this.filters.push(orFilter(expr)); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.ords.push({ col, asc: o?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  range(from: number, to: number) { this.from0 = from; this.lim = to - from + 1; return this; }
  single() { this.want = "single"; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  returns() { return this; }
  insert(row: Obj | Obj[]) { this.op = "insert"; this.payload = row; return this; }
  update(patch: Obj) { this.op = "update"; this.payload = patch; return this; }
  delete() { this.op = "delete"; return this; }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return new Promise<{ data: unknown; error: unknown }>((res) => setImmediate(() => res(this.run()))).then(ok, no);
  }
  private run(): { data: unknown; error: unknown } {
    const t = (this.db.tables[this.table] ??= []);
    const clone = <T,>(r: T): T => JSON.parse(JSON.stringify(r)) as T;
    if (this.op === "insert") {
      this.db.writes++;
      const fail = this.db.failInsert(this.table);
      if (fail) return { data: null, error: fail };
      const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
      const made = rows.map((p) => {
        this.db.clock += 1;
        const base: Row = this.table === "bulk_items" ? { error: null, generation_id: null } : {};
        const row = { id: randomUUID(), ...base, created_at: new Date(this.db.clock).toISOString(), ...clone(p) };
        t.push(row);
        return row;
      });
      const out = made.map(clone);
      return { data: this.want === "many" ? out : out[0], error: null };
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      this.db.writes++;
      for (const r of hit) Object.assign(r, clone(this.payload));
      return { data: hit.map(clone), error: null };
    }
    if (this.op === "delete") {
      this.db.writes++;
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      if (this.table === "bulk_batches") {
        const ids = new Set(hit.map((r) => r.id));
        this.db.tables.bulk_items = this.db.tables.bulk_items.filter((r) => !ids.has(r.batch_id));
      }
      return { data: hit.map(clone), error: null };
    }
    let out = hit.map(clone);
    if (this.ords.length) {
      out.sort((a, b) => {
        for (const { col, asc } of this.ords) {
          const x = String(valueAt(a, col));
          const y = String(valueAt(b, col));
          if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
        }
        return 0;
      });
    }
    out = out.slice(this.from0, this.from0 + this.lim);
    if (this.want === "many") return { data: out, error: null };
    if (this.want === "single" && out.length !== 1) return { data: null, error: { message: `${out.length} rows` } };
    return { data: out[0] ?? null, error: null };
  }
}
function keyRow(userId: string, id: string, plain: string): Row {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.ATLAS_KEY_SECRET!).digest(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return { id, user_id: userId, name: "Test key", key_last4: plain.slice(-4), active: true, created_at: "2026-09-01T00:00:00Z", deleted_at: null,
    key_ciphertext: `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")}` };
}
const KEY_ID = "44444444-4444-4444-8444-444444444444";
const asAdmin = (db: FakeDb) => db as unknown as Parameters<typeof srv.createCarouselBatch>[0];
const asset = (id: string, role: string, url: string, isDefault: boolean, sort: number): Row =>
  ({ id, character_id: CHAR, user_id: UID, role, url, name: null, width: null, height: null, is_default: isDefault, sort, created_at: "2026-09-01T00:00:00Z" });
function freshDb(o: { key?: boolean; faces?: boolean } = {}) {
  const db = new FakeDb();
  if (o.key !== false) db.tables.atlas_keys.push(keyRow(UID, KEY_ID, "stub-key-carousel-1234"));
  db.tables.characters.push({ id: CHAR, user_id: UID, name: "Elena", gender: "woman", template_id: null, notes: "", extra: "", settings: {},
    default_outfit_id: null, created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z", avatar_url: null });
  if (o.faces !== false) {
    db.tables.character_assets.push(asset(FACE1, "face", `${S}/characters/${UID}/${CHAR}/face1.png`, false, 0));
    db.tables.character_assets.push(asset(FACE2, "face", `${S}/characters/${UID}/${CHAR}/face2.png`, true, 1));
  }
  db.tables.character_assets.push(asset(BODY, "body", `${S}/characters/${UID}/${CHAR}/body.png`, true, 0));
  return db;
}

// ═════════════════════════════════════════════════════════════════════════════
// A. the kind, the seed
{
  check("A isCarouselBatch: kind carousel", kinds.isCarouselBatch({ kind: "carousel" }) && !kinds.isCarouselBatch({ kind: "swap" }) &&
    !kinds.isCarouselBatch(null) && !kinds.isCarouselBatch([]) && !kinds.isCarouselBatch("carousel"));
  check("A a carousels batch is not a video / wan / swap / upscale batch (its own monitor)", !kinds.isVideoBatch({ kind: "carousel" }) &&
    !kinds.isWanBatch({ kind: "carousel" }) && !kinds.isSwapBatch({ kind: "carousel" }) && !kinds.isUpscaleBatch({ kind: "carousel" }));
  check("A MAX_CAROUSEL_PHOTOS = 50", MAX_CAROUSEL_PHOTOS === 50);
  const seed = { carousel: { characterId: CHAR, faceAssetId: FACE1, plan: { styles: ["big", "pro"] as Any, perStyle: 3 }, photos: [{ url: up("a.jpg"), name: "a.jpg", width: 1080, height: 1350 }] } };
  sendBulkSeed(seed);
  check("A the seed hand-off: a carousel seed comes back whole, once", eq(takeBulkSeed(), seed) && takeBulkSeed() === null);
  store.set("realstagram.bulk.seed", JSON.stringify({ carousel: { characterId: CHAR } }));
  check("A a carousel seed without a photos list is dropped", takeBulkSeed() === null);
  sendBulkSeed({ upscale: { clips: [] } });
  check("A an upscale seed still reads as an upscale seed", eq(takeBulkSeed(), { upscale: { clips: [] } }));
}

// ═════════════════════════════════════════════════════════════════════════════
// B. the pure parts
{
  const r = (p: unknown) => srv.readCarouselPhotos(p, UID);
  const err = (p: unknown) => { const x = r(p); return x.ok ? "(ok)" : x.error; };
  check("B no photos", err([]) === "A carousels batch needs at least one photo." && err(undefined) === "A carousels batch needs at least one photo.");
  check("B 51 photos", err(Array.from({ length: 51 }, (_, i) => ({ url: up(`${i}.jpg`) }))) === "Carousel batches take at most 50 photos.");
  check("B 50 photos go", r(Array.from({ length: 50 }, (_, i) => ({ url: up(`${i}.jpg`) }))).ok);
  check("B another user's upload / another host / a path trick, named or numbered",
    err([{ url: up("a.jpg") }, { url: up("b.jpg", OTHER), name: "b.jpg" }]) === "\"b.jpg\" must be one of your own files." &&
    err([{ url: `https://example.com/uploads/${UID}/x.jpg` }]) === "Photo 1 must be one of your own files." &&
    err([{ url: `${S}/uploads/${UID}/..%2F${OTHER}/x.jpg` }]) === "Photo 1 must be one of your own files." &&
    err([{ url: up("a.jpg") }, { url: 42 }]) === "Photo 2 must be one of your own files.");
  check("B the same photo twice, named", err([{ url: up("a.jpg") }, { url: up("b.jpg") }, { url: up("a.jpg"), name: "again.jpg" }]) ===
    "\"again.jpg\" is in the batch twice (photos 1 and 3) — each photo makes one carousel.");
  const ok = r([{ url: ` ${up("a.jpg")} `, name: "x".repeat(300), width: 1080.4, height: 1349.6 }, { url: up("b.jpg"), name: "  ", width: -1 }]);
  check("B the photos as kept: trimmed url, name ≤ 200, sizes rounded, bad values dropped", ok.ok &&
    eq(ok.photos, [{ url: up("a.jpg"), name: "x".repeat(200), width: 1080, height: 1350 }, { url: up("b.jpg") }]), JSON.stringify(ok));

  const now = Date.parse("2026-10-04T12:00:00Z");
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();
  const slide = (id: string, cid: string, idx: number, status: string, min: number, stamped = true) =>
    ({ id, status, created_at: ago(min), provider_job_id: stamped ? `atlas:${id}` : null, params: { carousel: { id: cid, idx, of: 3, style: "big", n: idx } } });
  const live = srv.liveCarouselOf([slide("c2-2", "c2", 2, "processing", 1), slide("c2-1", "c2", 1, "completed", 1), slide("c1-1", "c1", 1, "processing", 30)], now);
  check("B belt: the newest carousel with a live slide, linked by its FIRST slide (even a done one)", live?.carouselId === "c2" && live.firstId === "c2-1", JSON.stringify(live));
  check("B belt: a carousel with nothing live is not one (all done / failed)", srv.liveCarouselOf([slide("a", "c", 1, "completed", 1), slide("b", "c", 2, "failed", 1)], now) === null);
  check("B belt: stamped > 45 min / unstamped > 15 min are not live (the settle fails them)",
    srv.liveCarouselOf([slide("a", "c", 1, "processing", 46), slide("b", "d", 1, "pending", 16, false)], now) === null &&
    srv.liveCarouselOf([slide("b", "d", 1, "pending", 14, false)], now)?.carouselId === "d");
  const words = 'Atlas refused the key "Main" (HTTP 401); nothing was generated. Check it under Costs › Keys.';
  check("B allKeyRefused: every job failed with the key's words → the words; any other → null",
    srv.allKeyRefused([{ status: "failed", error: words }, { status: "failed", error: words }]) === words &&
    srv.allKeyRefused([{ status: "failed", error: words }, { status: "queued" }]) === null &&
    srv.allKeyRefused([{ status: "failed", error: "declined" }]) === null && srv.allKeyRefused([]) === null);
}

// ═════════════════════════════════════════════════════════════════════════════
// C. createCarouselBatch
const create = (db: FakeDb, body: unknown) => srv.createCarouselBatch(asAdmin(db), UID, body);
const plan2 = { styles: ["now", "big", "moment", "pro"], perStyle: 2 };
const body0 = (o: Obj = {}) => ({ characterId: CHAR, plan: plan2, photos: [{ url: up("a.jpg"), name: "a.jpg", width: 1080, height: 1350 }, { url: up("b.jpg") }], ...o });
{
  const db = freshDb();
  const a = await create(db, body0());
  const b = db.tables.bulk_batches[0];
  const its = db.tables.bulk_items;
  check("C create: 200 { batchId, total }", a.status === 200 && a.body.batchId === b?.id && a.body.total === 2, JSON.stringify(a));
  check("C the batch row: kind carousel, the ★ face resolved ONCE, the plan, costPerItem 0, preparing, \"2 photos\"", eq(b.params, {
    kind: "carousel", characterId: CHAR, characterName: "Elena", faceAssetId: FACE2, faceUrl: `${S}/characters/${UID}/${CHAR}/face2.png`,
    plan: plan2, costPerItem: 0, photos: 2 }) && b.status === "preparing" && b.name === "2 photos" && b.total === 2 && b.user_id === UID, JSON.stringify(b));
  check("C the items: one per photo, captioned, prompt null, idx, sizes in columns + params", its.length === 2 &&
    eq([its[0].idx, its[0].source_url, its[0].status, its[0].prompt, its[0].width, its[0].height, its[0].params], [0, up("a.jpg"), "captioned", null, 1080, 1350, { name: "a.jpg", width: 1080, height: 1350 }]) &&
    eq([its[1].idx, its[1].width, its[1].params], [1, null, {}]) && its.every((x) => x.batch_id === b.id && x.user_id === UID), JSON.stringify(its));
  const one = freshDb();
  await create(one, body0({ photos: [{ url: up("a.jpg"), name: "IMG_1.jpg" }], faceAssetId: FACE1 }));
  check("C a one-photo batch is named after the photo; a picked face version is kept", one.tables.bulk_batches[0].name === "IMG_1.jpg" &&
    one.tables.bulk_batches[0].params.faceAssetId === FACE1);

  const refusal = async (name: string, mk: () => FakeDb, body: unknown, status: number, error: string | RegExp, extra: Obj = {}) => {
    const d = mk();
    const w0 = d.writes;
    const x = await create(d, body);
    const okErr = typeof error === "string" ? x.body.error === error : error.test(String(x.body.error));
    check(`C ${name}: ${status}, nothing written`, x.status === status && okErr && d.writes === w0 && d.tables.bulk_batches.length === 0 &&
      Object.entries(extra).every(([k, v]) => x.body[k] === v), JSON.stringify(x));
  };
  delete process.env.OPENROUTER_API_KEY;
  await refusal("the reader not configured", () => freshDb(), body0(), 500, /OPENROUTER_API_KEY/, { notConfigured: true });
  process.env.OPENROUTER_API_KEY = "stub-not-a-key";
  await refusal("a bad plan (no styles)", () => freshDb(), body0({ plan: { styles: [], perStyle: 2 } }), 400, srv.CAROUSEL_BULK_WORDS.badPlan);
  await refusal("a bad plan (perStyle 7)", () => freshDb(), body0({ plan: { styles: ["big"], perStyle: 7 } }), 400, srv.CAROUSEL_BULK_WORDS.badPlan);
  await refusal("a bad plan (a style twice)", () => freshDb(), body0({ plan: { styles: ["big", "big"], perStyle: 1 } }), 400, srv.CAROUSEL_BULK_WORDS.badPlan);
  await refusal("a bad plan (a count of 7)", () => freshDb(), body0({ plan: { styles: ["big"], perStyle: 2, counts: { big: 7 } } }), 400, srv.CAROUSEL_BULK_WORDS.badPlan);
  await refusal("a bad plan (a count for an unknown style)", () => freshDb(), body0({ plan: { styles: ["big"], perStyle: 2, counts: { list: 2 } } }), 400, srv.CAROUSEL_BULK_WORDS.badPlan);
  {
    const dbc = freshDb();
    const planC = { styles: ["now", "moment", "pro"], perStyle: 2, counts: { moment: 4, pro: 1 } };
    const ac = await create(dbc, body0({ plan: planC }));
    check("C one count per style: the batch row keeps the plan's counts", ac.status === 200 && eq(dbc.tables.bulk_batches[0].params.plan, planC), JSON.stringify(dbc.tables.bulk_batches[0]?.params));
  }
  await refusal("not the user's character", () => freshDb(), body0({ characterId: OTHER }), 404, "character not found");
  await refusal("a face picture that is not hers (the body)", () => freshDb(), body0({ faceAssetId: BODY }), 400, "That face picture isn't Elena's");
  await refusal("no face picture", () => freshDb({ faces: false }), body0(), 400, "Elena has no face picture");
  await refusal("no photos", () => freshDb(), body0({ photos: [] }), 400, "A carousels batch needs at least one photo.");
  await refusal("another user's photo", () => freshDb(), body0({ photos: [{ url: up("x.jpg", OTHER) }] }), 400, "Photo 1 must be one of your own files.");
  await refusal("the same photo twice", () => freshDb(), body0({ photos: [{ url: up("a.jpg") }, { url: up("a.jpg") }] }), 400, /twice/);
  await refusal("no Atlas key → 428 before any write", () => freshDb({ key: false }), body0(), 428, "no_atlas_key", { noKey: true });
  const mig = freshDb();
  mig.failInsert = (t) => (t === "bulk_items" ? { code: "PGRST204", message: "no params column" } : null);
  const m = await create(mig, body0());
  check("C items insert fails (no params column) → the batch is deleted again, the migration named", m.status === 500 &&
    m.body.error === "run supabase/phase-ac-bulk-wan.sql" && mig.tables.bulk_batches.length === 0, JSON.stringify(m));
}

// ═════════════════════════════════════════════════════════════════════════════
// D. submitCarouselItem — startCarousel stood in at its boundary
type StartIn = Parameters<StartCarouselFn>[2];
type Behaviour = "ok" | "reading" | "keyRefused" | "keyRefusedJobs" | "428" | "409" | "throw" | "notConfigured";
let starts: StartIn[] = [];
let behaviour: Behaviour = "ok";
let startDelay = 0;
const READ_FAIL = "Couldn't read the photo: the reader declined (safety).";
const KEY_WORDS = 'Atlas refused the key "Test key" (HTTP 401); nothing was generated. Check it under Costs › Keys.';
/** what startCarousel writes: one row per slide (the contract's), then the answer */
function stubStart(db: FakeDb): StartCarouselFn {
  return async (_admin, userId, input) => {
    starts.push(JSON.parse(JSON.stringify(input)));
    if (startDelay) await sleep(startDelay);
    if (behaviour === "throw") throw new Error("stub: startCarousel threw");
    if (behaviour === "428") return { ok: false, status: 428, error: "no_atlas_key" };
    if (behaviour === "notConfigured") return { ok: false, status: 500, error: "Carousels aren't set up: OPENROUTER_API_KEY is not set" };
    if (behaviour === "409") return { ok: false, status: 409, error: "This photo is already being made into a carousel for Elena." };
    const plan = { styles: input.body.styles, perStyle: input.body.perStyle, ...(input.body.counts ? { counts: input.body.counts } : {}) };
    const planned = planSlides(plan);
    const carouselId = randomUUID();
    const failedAll = behaviour === "reading" || behaviour === "keyRefused" || behaviour === "keyRefusedJobs";
    const err = behaviour === "reading" ? READ_FAIL : failedAll ? KEY_WORDS : null;
    input.body.ids.forEach((id, k) => {
      db.clock += 1;
      db.tables.generations.push({ id, user_id: userId, batch_id: input.bulk?.batchId ?? null, status: failedAll ? "failed" : "processing", error: err,
        provider_job_id: failedAll ? null : `atlas:pred-${id.slice(0, 6)}`, image_urls: null, created_at: new Date(db.clock).toISOString(), completed_at: null,
        mode: "carousel", params: { carousel: { id: carouselId, idx: k + 1, of: planned.length, style: planned[k].style, n: planned[k].n, plan,
          photoUrl: input.body.photoUrl, characterName: "Elena", faceAssetId: input.body.faceAssetId ?? null, faceVisible: behaviour === "reading" ? null : "full",
          shot: null, sentence: behaviour === "reading" ? null : `pose ${k + 1}`, useRef: null, retried: 0 },
          atlasUsd: 0.028, creditCost: 0, ...(k === 0 ? { analysisUsd: 0.004 } : {}), ...(input.bulk ? { bulk: input.bulk } : {}) } });
    });
    if (behaviour === "reading") return { ok: false, status: 422, error: READ_FAIL, generationIds: [...input.body.ids] };
    if (behaviour === "keyRefused") return { ok: false, status: 502, error: KEY_WORDS, generationIds: [...input.body.ids] };
    const jobs = input.body.ids.map((id) => ({ id, dbId: id, status: failedAll ? "failed" : "running", ...(err ? { error: err } : {}) }));
    return { ok: true, carouselId, generationIds: [...input.body.ids], usd: planned.length * 0.028, jobs };
  };
}
/** a batch + its items, made by the real create */
async function seeded(o: { photos?: number; key?: boolean; plan?: Obj } = {}) {
  const db = freshDb({ key: o.key });
  if (o.key === false) db.tables.atlas_keys.push(keyRow(UID, KEY_ID, "stub-key-carousel-1234"));
  const a = await create(db, body0({ ...(o.plan ? { plan: o.plan } : {}), photos: Array.from({ length: o.photos ?? 2 }, (_, i) => ({ url: up(`p${i}.jpg`), name: `p${i}.jpg` })) }));
  if (o.key === false) db.tables.atlas_keys = [];
  const batchId = a.body.batchId as string;
  return { db, batchId, items: () => db.tables.bulk_items };
}
const submit = (db: FakeDb, itemId: string, start = stubStart(db)) => srv.submitCarouselItem(asAdmin(db), UID, { itemId }, { budgetMs: 285_000, start });
{
  // ok: one start, what it is sent, the first-slide link, the batch running
  {
    behaviour = "ok";
    starts = [];
    const { db, batchId, items } = await seeded();
    const it = items()[0];
    const t0 = Date.now();
    const a = await submit(db, it.id);
    const s0 = starts[0];
    const slides = db.tables.generations.filter((g) => (g.params as Any).bulk?.itemId === it.id);
    check("D ok: 200 { generationId = the first slide, generationIds, carouselId, usd }", a.status === 200 && a.body.generationId === s0.body.ids[0] &&
      eq(a.body.generationIds, s0.body.ids) && typeof a.body.carouselId === "string" && near(a.body.usd, 8 * 0.028), JSON.stringify(a.body));
    check("D startCarousel is sent: one fresh uuid per planned slide (8), the photo, the batch's character / face / plan, the bulk link",
      s0.body.ids.length === slideCount(plan2 as Any) && new Set(s0.body.ids).size === 8 && s0.body.ids.every((x) => /^[0-9a-f-]{36}$/.test(x)) &&
      s0.body.photoUrl === up("p0.jpg") && s0.body.characterId === CHAR && s0.body.faceAssetId === FACE2 && eq(s0.body.styles, plan2.styles) &&
      s0.body.perStyle === 2 && eq(s0.bulk, { batchId, itemId: it.id, idx: 0 }), JSON.stringify(s0));
    check("D the deadline is an epoch ms inside the route's budget", typeof s0.deadlineMs === "number" && s0.deadlineMs > t0 + 280_000 && s0.deadlineMs <= Date.now() + 285_000);
    check("D the item links the FIRST slide row; the claim gone; no error", items()[0].generation_id === s0.body.ids[0] && items()[0].error === null &&
      !("submitClaim" in (items()[0].params as Obj)));
    check("D every slide row carries batch_id + params.bulk", slides.length === 8 && slides.every((g) => g.batch_id === batchId));
    check("D the batch preparing → running", db.tables.bulk_batches[0].status === "running");
    const again = await submit(db, it.id);
    check("D a re-run while the carousel lives: skipped, never a second start", again.status === 200 && again.body.skipped === true &&
      again.body.generationId === s0.body.ids[0] && starts.length === 1);
    for (const g of slides) g.status = "completed";
    const done = await submit(db, it.id);
    check("D …and once it is done: skipped too", done.body.skipped === true && starts.length === 1);
  }
  // one count per style: the batch's counts reach startCarousel (7 ids) and every slide row's plan
  {
    behaviour = "ok";
    starts = [];
    const planC = { styles: ["now", "moment", "pro"], perStyle: 2, counts: { moment: 4, pro: 1 } };
    const { db, items } = await seeded({ plan: planC });
    const it = items()[0];
    const a = await submit(db, it.id);
    const s0 = starts[0];
    const slides = db.tables.generations.filter((g) => (g.params as Any).bulk?.itemId === it.id);
    check("D counts: startCarousel is sent 7 ids + styles / perStyle / counts as the batch's plan", a.status === 200 && s0.body.ids.length === 7 &&
      eq(s0.body.styles, planC.styles) && s0.body.perStyle === 2 && eq(s0.body.counts, planC.counts), JSON.stringify(s0.body));
    check("D counts: the slide rows now_1, now_2, moment_1…4, pro_1, each with the counted plan", eq(slides.map((g) => `${(g.params as Any).carousel.style}_${(g.params as Any).carousel.n}`),
      ["now_1", "now_2", "moment_1", "moment_2", "moment_3", "moment_4", "pro_1"]) && slides.every((g) => eq((g.params as Any).carousel.plan, planC)));
    behaviour = "ok";
    starts = [];
    const old = await seeded({ plan: { styles: ["big"], perStyle: 3 } });
    await submit(old.db, old.items()[0].id);
    check("D a plan without counts is sent as before (no counts key)", starts[0].body.ids.length === 3 && !("counts" in starts[0].body), JSON.stringify(starts[0].body));
  }

  // two tabs racing on one photo: ONE start
  {
    behaviour = "ok";
    starts = [];
    startDelay = 20;
    const { db, items } = await seeded();
    const it = items()[0];
    const [x, y] = await Promise.all([submit(db, it.id), submit(db, it.id)]);
    startDelay = 0;
    const answers = [x, y].map((a) => a.body);
    check("D two racing submits of one photo: ONE startCarousel; the other answers claimed (or skipped)", starts.length === 1 &&
      answers.filter((b) => b.generationIds).length === 1 && answers.some((b) => b.claimed === true || b.skipped === true), JSON.stringify(answers));
  }
  // 428 from start: the claim released, nothing blamed
  {
    behaviour = "428";
    starts = [];
    const { db, items } = await seeded();
    const it = items()[0];
    const a = await submit(db, it.id);
    check("D startCarousel 428: answered 428 { noKey }, the claim released, not linked, not blamed", a.status === 428 && a.body.noKey === true &&
      items()[0].generation_id === null && items()[0].error === null && !("submitClaim" in (items()[0].params as Obj)) && starts.length === 1, JSON.stringify(a));
  }
  // no key before the claim: never started
  {
    behaviour = "ok";
    starts = [];
    const { db, items } = await seeded();
    db.tables.atlas_keys = [];
    const a = await submit(db, items()[0].id);
    check("D no active key: 428 before the claim — never started, nothing written on the item", a.status === 428 && a.body.noKey === true &&
      starts.length === 0 && items()[0].params && !("submitClaim" in (items()[0].params as Obj)));
  }
  // the reader not configured: never started, no photo blamed
  {
    behaviour = "ok";
    starts = [];
    const { db, items } = await seeded();
    delete process.env.OPENROUTER_API_KEY;
    const a = await submit(db, items()[0].id);
    process.env.OPENROUTER_API_KEY = "stub-not-a-key";
    check("D the reader not configured: 500 { notConfigured } before the claim, never started", a.status === 500 && a.body.notConfigured === true &&
      starts.length === 0 && items()[0].error === null);
    behaviour = "notConfigured";
    const b = await submit(db, items()[0].id);
    check("D …and startCarousel's own not-configured 500: released, { notConfigured }, nothing blamed", b.status === 500 && b.body.notConfigured === true &&
      items()[0].error === null && items()[0].generation_id === null && !("submitClaim" in (items()[0].params as Obj)));
  }
  // a refused key: nothing blamed, not linked (ok:false, and ok:true with every job refused)
  for (const kind of ["keyRefused", "keyRefusedJobs"] as const) {
    behaviour = kind;
    starts = [];
    const { db, items } = await seeded();
    const a = await submit(db, items()[0].id);
    check(`D a key Atlas refuses (${kind === "keyRefused" ? "startCarousel's refusal" : "every slide's job"}): 502 { keyRefused, generationIds }, the photo not linked, not blamed, the claim gone`,
      a.status === 502 && a.body.keyRefused === true && a.body.error === KEY_WORDS && Array.isArray(a.body.generationIds) && items()[0].generation_id === null &&
      items()[0].error === null && !("submitClaim" in (items()[0].params as Obj)), JSON.stringify(a.body));
    behaviour = "ok";
    const again = await submit(db, items()[0].id);
    check(`D …after a new key the photo is sent again (${kind})`, again.status === 200 && starts.length === 2);
  }
  // the reading failed: recorded and linked; Retry sends the photo again
  {
    behaviour = "reading";
    starts = [];
    const { db, items } = await seeded();
    const a = await submit(db, items()[0].id);
    check("D the reading failed: startCarousel's status (422), the item linked to the first slide, its error recorded", a.status === 422 &&
      a.body.generationId === starts[0].body.ids[0] && items()[0].generation_id === starts[0].body.ids[0] && items()[0].error === `submit: ${READ_FAIL}` &&
      !("submitClaim" in (items()[0].params as Obj)), JSON.stringify(a));
    behaviour = "ok";
    const b = await submit(db, items()[0].id);
    check("D …every slide failed: the photo is sent again (a new reading), relinked", b.status === 200 && starts.length === 2 &&
      items()[0].generation_id === starts[1].body.ids[0] && items()[0].error === null);
  }
  // 409 from start never reads as "batch cancelled"
  {
    behaviour = "409";
    starts = [];
    const { db, items } = await seeded();
    const a = await submit(db, items()[0].id);
    check("D startCarousel 409 (the photo already in flight elsewhere) → 502 + the item's words", a.status === 502 &&
      items()[0].error === "submit: This photo is already being made into a carousel for Elena.");
  }
  // a cancelled batch
  {
    behaviour = "ok";
    starts = [];
    const { db, items } = await seeded();
    db.tables.bulk_batches[0].status = "cancelled";
    const a = await submit(db, items()[0].id);
    check("D a cancelled batch: 409 \"batch cancelled\", never started", a.status === 409 && a.body.error === "batch cancelled" && starts.length === 0);
    const bad = await srv.submitCarouselItem(asAdmin(db), UID, { itemId: "nope" }, { budgetMs: 1, start: stubStart(db) });
    const other = await srv.submitCarouselItem(asAdmin(db), OTHER, { itemId: items()[0].id }, { budgetMs: 1, start: stubStart(db) });
    check("D bad itemId → 400; another user's item → 404", bad.status === 400 && other.status === 404);
  }
  // the belt: an unlinked live carousel (young → skipped; past CLAIM_TTL → adopted)
  {
    behaviour = "ok";
    starts = [];
    const { db, batchId, items } = await seeded();
    const it = items()[0];
    const mk = (id: string, idx: number, minAgo: number) => db.tables.generations.push({ id, user_id: UID, batch_id: batchId, status: "processing",
      provider_job_id: `atlas:${id}`, error: null, image_urls: null, completed_at: null, created_at: new Date(Date.now() - minAgo * 60_000).toISOString(),
      params: { carousel: { id: "cX", idx, of: 2, style: "big", n: idx }, bulk: { batchId, itemId: it.id, idx: 0 } } });
    mk("young-2", 2, 1);
    mk("young-1", 1, 1);
    const a = await submit(db, it.id);
    check("D belt: a young unlinked live carousel → skipped with its first slide, never started, not linked", a.body.skipped === true &&
      a.body.generationId === "young-1" && !a.body.adopted && starts.length === 0 && items()[0].generation_id === null, JSON.stringify(a));
    db.tables.generations = [];
    mk("old-1", 1, 10);
    mk("old-2", 2, 10);
    const b = await submit(db, it.id);
    check("D belt: one older than a request's life → ADOPTED (linked, the batch running), never started", b.body.skipped === true &&
      b.body.adopted === true && items()[0].generation_id === "old-1" && starts.length === 0 && db.tables.bulk_batches[0].status === "running", JSON.stringify(b));
  }
  // a throw releases the claim
  {
    behaviour = "throw";
    starts = [];
    const { db, items } = await seeded();
    let threw = false;
    try {
      await submit(db, items()[0].id);
    } catch {
      threw = true;
    }
    check("D a throw past startCarousel: rethrown, the claim released", threw && !("submitClaim" in (items()[0].params as Obj)) && items()[0].generation_id === null);
  }
  // a stale claim (a dead request's) is taken; a fresh one is not
  {
    behaviour = "ok";
    starts = [];
    const { db, items } = await seeded();
    items()[0].params = { ...(items()[0].params as Obj), submitClaim: new Date(Date.now() - 10_000).toISOString() };
    const fresh = await submit(db, items()[0].id);
    items()[1].params = { ...(items()[1].params as Obj), submitClaim: new Date(Date.now() - 400_000).toISOString() };
    const stale = await submit(db, items()[1].id);
    check("D a fresh claim (another request): { skipped, claimed }; a stale one (> 300 s): taken", fresh.body.claimed === true && stale.status === 200 &&
      starts.length === 1);
  }
  behaviour = "ok";
}

// ═════════════════════════════════════════════════════════════════════════════
// E. the engine: runCarousel
type GenRow = Parameters<InstanceType<typeof EngineCore>["mergeGen"]>[0];
type ItemRowT = { id: string; idx: number; source_url: string; width: number | null; height: number | null; prompt: string | null; status: string;
  error: string | null; generation_id: string | null; pair_url: string | null; fps: number | null; max_seconds: number | null; params?: Obj | null };
const EB = "e0e0e0e0-0000-4000-8000-000000000001";
const eItem = (i: number, p: Partial<ItemRowT> = {}): ItemRowT => ({ id: `e0e0e0e0-0000-4000-8000-1000000000${String(i).padStart(2, "0")}`, idx: i,
  source_url: up(`photo${i}.jpg`), width: null, height: null, prompt: null, status: "captioned", error: null, generation_id: null, pair_url: null,
  fps: null, max_seconds: null, params: { name: `photo${i}.jpg` }, ...p });
/** a carousel's slide rows: statuses by idx (1-based), the first row's id = `${cid}-1` */
function slides(cid: string, itemId: string | null, statuses: string[], o: { error?: (k: number) => string | null; sentence?: boolean; at?: number } = {}): GenRow[] {
  const at = o.at ?? Date.now() - 60_000;
  const planned = planSlides({ styles: ["now", "big", "moment", "pro"], perStyle: 2 });
  return statuses.map((status, k) => ({ id: `${cid}-${k + 1}`, batch_id: EB, status, prompt: null,
    image_urls: status === "completed" ? [`${S}/characters/${UID}/${CHAR}/carousels/${cid}/slide_${k + 1}.jpg`] : null,
    error: status === "failed" ? (o.error?.(k + 1) ?? "failed") : null, created_at: new Date(at + k).toISOString(),
    completed_at: status === "completed" || status === "failed" ? new Date(at + 90_000 + k).toISOString() : null,
    params: { carousel: { id: cid, idx: k + 1, of: statuses.length, style: planned[k]?.style ?? "big", n: planned[k]?.n ?? 1, sentence: o.sentence === false ? null : `pose ${k + 1}` },
      atlasUsd: 0.028, ...(k === 0 ? { analysisUsd: 0.004 } : {}), ...(itemId ? { bulk: { batchId: EB, itemId } } : {}) } }));
}
const asMap = (rows: GenRow[]) => Object.fromEntries(rows.map((g) => [g.id, g])) as Record<string, GenRow>;
function engine(items: ItemRowT[], gens: GenRow[] = [], status = "running") {
  const core = new EngineCore(EB) as Any;
  const db = { items: items.map((x) => ({ ...x })), gens: asMap(gens.map((g) => ({ ...g }))),
    batch: { id: EB, name: "n photos", total: items.length, status, created_at: new Date().toISOString(),
      params: { kind: "carousel", characterId: CHAR, characterName: "Elena", faceAssetId: FACE2, faceUrl: null, plan: plan2, costPerItem: 0, photos: items.length } } };
  core.fetchAll = async () => {
    const merged = { ...core.getSnapshot().gens };
    for (const g of Object.values(db.gens)) merged[g.id] = { ...merged[g.id], ...g };
    core.patch({ batch: { ...db.batch }, items: db.items.map((x) => ({ ...x })), gens: merged });
    return { items: db.items.map((x) => ({ ...x })), gens: { ...db.gens } };
  };
  return { core, db };
}
type Answer = { status: number; body: Obj; delay?: number };
function engineRoutes(answer: (itemId: string, n: number) => Answer) {
  const sent: string[] = [];
  const bodies: Obj[] = [];
  const patches: Obj[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  stub = async (url, init) => {
    if (url === "/api/bulk/generate-carousel") {
      const body = JSON.parse(String(init?.body)) as Obj;
      bodies.push(body);
      sent.push(body.itemId as string);
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      const a = answer(body.itemId as string, sent.length);
      await sleep(a.delay ?? 5);
      inFlight--;
      return json(a.status, a.body);
    }
    if (url === "/api/bulk/batch") {
      patches.push(JSON.parse(String(init?.body)));
      return json(200, {});
    }
    return undefined;
  };
  return { sent, bodies, patches, max: () => maxInFlight };
}
const gidsFor = (itemId: string) => Array.from({ length: 8 }, (_, k) => `${itemId.slice(-4)}-s${k + 1}`);
const okAnswer = (id: string, delay = 15): Answer => ({ status: 200, body: { generationId: gidsFor(id)[0], generationIds: gidsFor(id), carouselId: `car-${id.slice(-4)}`, usd: 0.224 }, delay });
{
  {
    const items = Array.from({ length: 6 }, (_, i) => eItem(i));
    const { core } = engine(items);
    const r = engineRoutes((id) => okAnswer(id));
    await core.runLoop();
    const s = core.getSnapshot();
    check("E plain run: every photo sent once, 2 in flight at most", r.sent.length === 6 && new Set(r.sent).size === 6 && r.max() === CAROUSEL_SUBMIT_PARALLEL &&
      CAROUSEL_SUBMIT_PARALLEL === 2, `${r.sent.length} sent, max ${r.max()}`);
    check("E the body is { itemId }", eq(r.bodies[0], { itemId: items[0].id }));
    check("E every photo linked to its first slide, no transient left, not running", s.items.every((it: Any) => it.generation_id === gidsFor(it.id)[0]) &&
      Object.keys(s.transient).length === 0 && s.running === false && s.notice === null);
    const g = s.gens[gidsFor(items[2].id)[3]];
    check("E the optimistic slide rows: processing, params.carousel (id / idx / style / n of the plan) + atlasUsd + bulk",
      g?.status === "processing" && g.params.carousel.id === `car-${items[2].id.slice(-4)}` && g.params.carousel.idx === 4 && g.params.carousel.style === "big" &&
      g.params.carousel.n === 2 && g.params.atlasUsd === 0.028 && eq(g.params.bulk, { batchId: EB, itemId: items[2].id, idx: 2 }), JSON.stringify(g));
    check("E a sent photo reads as running from its slide rows", itemState(s.items[2], s.gens, {}) === "generating" &&
      carouselItemView(s.items[2], s.gens).of === 8);
  }
  // what is due
  {
    const done = slides("cd", eItem(0).id, Array(8).fill("completed"));
    const readFail = slides("cf", eItem(1).id, Array(8).fill("failed"), { error: () => READ_FAIL, sentence: false });
    const declined = slides("cx", eItem(2).id, ["completed", "failed", ...Array(6).fill("completed")], { error: () => "Content violates platform security policy and has been blocked" });
    const liveUnlinked = slides("cl", eItem(3).id, Array(8).fill("pending"), { sentence: false });
    const items = [
      eItem(0, { generation_id: "cd-1" }),
      eItem(1, { generation_id: "cf-1", error: `submit: ${READ_FAIL}` }),
      eItem(2, { generation_id: "cx-1" }),
      eItem(3),
      eItem(4),
      eItem(5, { status: "failed" }),
    ];
    const gens = [...done, ...readFail, ...declined, ...liveUnlinked];
    const plain = engine(items, gens);
    let r = engineRoutes((id) => okAnswer(id));
    await plain.core.runLoop();
    check("E plain run (auto-resume, Resume): only the never-sent photo (not the live unlinked one)", eq(r.sent, [items[4].id]), JSON.stringify(r.sent));
    const retry = engine(items, gens);
    r = engineRoutes((id) => okAnswer(id));
    await retry.core.runLoop({ retry: true });
    check("E Retry: + the photo whose reading failed — never one with a declined slide (its Retry is per slide), never the live one",
      eq([...r.sent].sort(), [items[1].id, items[4].id].sort()), JSON.stringify(r.sent));
  }
  // stops: no key, a refused key, the reader not configured, cancelled
  for (const [name, a, notice] of [
    ["428 (no active key)", { status: 428, body: { error: "no_atlas_key", noKey: true } }, WAN_NO_KEY_NOTICE],
    ["keyRefused", { status: 502, body: { error: KEY_WORDS, keyRefused: true, generationIds: ["x"] } }, KEY_WORDS],
    ["notConfigured", { status: 500, body: { error: "Carousels aren't set up on the server: OPENROUTER_API_KEY is not set", notConfigured: true } }, "Carousels aren't set up on the server: OPENROUTER_API_KEY is not set"],
  ] as const) {
    const items = Array.from({ length: 8 }, (_, i) => eItem(i));
    const { core } = engine(items);
    const r = engineRoutes(() => a as Answer);
    await core.runLoop();
    const s = core.getSnapshot();
    check(`E ${name}: stops with the notice, no photo blamed or linked, the rest never sent`, s.notice === notice &&
      s.items.every((it: Any) => it.error === null && it.generation_id === null) && r.sent.length <= CAROUSEL_SUBMIT_PARALLEL, `${s.notice} · ${r.sent.length} sent`);
  }
  {
    const items = Array.from({ length: 8 }, (_, i) => eItem(i));
    const { core } = engine(items);
    const r = engineRoutes(() => ({ status: 409, body: { error: "batch cancelled" } }));
    await core.runLoop();
    const s = core.getSnapshot();
    check("E 409 (cancelled in another tab): stops quietly", s.items.every((it: Any) => it.error === null) && s.notice === null && r.sent.length <= CAROUSEL_SUBMIT_PARALLEL);
  }
  // claimed / skipped / a reading refused
  {
    const items = [eItem(0), eItem(1), eItem(2)];
    const { core, db } = engine(items);
    const at = (id: string) => db.items.find((x) => x.id === id)!;
    engineRoutes((id) => {
      if (id === items[0].id) return { status: 200, body: { skipped: true, claimed: true } };
      if (id === items[1].id) {
        at(id).generation_id = "co-1";
        Object.assign(db.gens, asMap(slides("co", id, ["processing", "processing"])));
        return { status: 200, body: { generationId: "co-1", skipped: true } };
      }
      at(id).generation_id = "cr-1";
      at(id).error = `submit: ${READ_FAIL}`;
      Object.assign(db.gens, asMap(slides("cr", id, ["failed", "failed"], { error: () => READ_FAIL, sentence: false })));
      return { status: 422, body: { error: READ_FAIL, generationId: "cr-1" } };
    });
    await core.runLoop();
    const s = core.getSnapshot();
    const [a, b, c] = s.items as Any[];
    check("E claimed → left alone", a.generation_id === null && a.error === null);
    check("E skipped → linked, its carousel read back", b.generation_id === "co-1" && itemState(b, s.gens, {}) === "generating");
    check("E a reading refused → the item's error, its carousel failed", c.error === `submit: ${READ_FAIL}` && c.generation_id === "cr-1" &&
      itemState(c, s.gens, {}) === "failed");
  }
  stub = () => undefined;
}

// ═════════════════════════════════════════════════════════════════════════════
// F. a photo's state, the zip, cost / ETA, the view + seed, History
{
  const it0 = eItem(0, { generation_id: "c6-1" });
  const six = slides("c6", it0.id, ["completed", "completed", "completed", "processing", "completed", "completed", "completed", "pending"]);
  const v6 = carouselItemView(it0, asMap(six));
  check("F 6 of 8: running, \"6 of 8 slides\", the item generating", v6.state === "running" && v6.done === 6 && v6.of === 8 && v6.running === 2 &&
    slidesLine(v6) === "6 of 8 slides" && itemState(it0, asMap(six), {}) === "generating", JSON.stringify({ ...v6, slides: undefined }));
  const reading = slides("cr", it0.id, Array(8).fill("pending"), { sentence: false });
  const vr = carouselItemView({ ...it0, generation_id: "cr-1" }, asMap(reading));
  check("F every slide pending without its sentence: \"reading the photo\"", vr.state === "reading" && slidesLine(vr) === "reading the photo");
  const failedAll = slides("cf", it0.id, Array(8).fill("failed"), { error: () => READ_FAIL, sentence: false });
  const vf = carouselItemView({ ...it0, generation_id: "cf-1" }, asMap(failedAll));
  check("F every slide failed with the reading's words: the photo failed, its reason", vf.state === "failed" && vf.error === READ_FAIL &&
    itemState({ ...it0, generation_id: "cf-1" } as Any, asMap(failedAll), {}) === "failed");
  const died = slides("cz", it0.id, Array(4).fill("failed"), { error: () => "The server stopped before the slide reached Atlas", sentence: false });
  check("F every slide failed before any sentence (the function died at the reading): failed too",
    carouselItemView({ ...it0, generation_id: "cz-1" }, asMap(died)).state === "failed");
  const dec = slides("cx", it0.id, ["completed", "failed", "completed", "failed"], { error: (k) => (k === 2 ? "Content violates platform security policy and has been blocked" : "Atlas said 500") });
  const vd = carouselItemView({ ...it0, generation_id: "cx-1" }, asMap(dec));
  check("F one declined + one failed of a read photo: done, counted per photo", vd.state === "done" && vd.declined === 1 && vd.failed === 2 &&
    slidesLine(vd) === "2 slides · 1 declined · 1 failed" && itemState({ ...it0, generation_id: "cx-1" } as Any, asMap(dec), {}) === "done", slidesLine(vd));
  const allDeclined = slides("ca", it0.id, ["failed", "failed"], { error: () => "declined by the provider" });
  check("F every slide of a READ photo declined: done (per-slide Retry), not failed", carouselItemView({ ...it0, generation_id: "ca-1" }, asMap(allDeclined)).state === "done");
  const unlinked = slides("cu", it0.id, ["processing", "pending"]);
  check("F an unlinked live carousel (another tab's submit): the photo reads it", itemState({ ...it0, generation_id: null } as Any, asMap(unlinked), {}) === "generating" &&
    carouselItemView({ ...it0, generation_id: null }, asMap(unlinked)).unlinked === true);
  check("F an unsent photo: the generic rules (pending), a refusal before any row: failed",
    itemState(eItem(1) as Any, {}, {}) === "pending" && itemState(eItem(1, { error: "submit: x" }) as Any, {}, {}) === "failed");

  // the zip
  const items = [eItem(0, { generation_id: "z0-1", source_url: up("IMG_1.jpeg") }), eItem(1, { generation_id: "z1-1" }), eItem(2)];
  const zgens = asMap([...slides("z0", items[0].id, ["completed", "failed", "completed"]), ...slides("z1", items[1].id, ["processing"])]);
  const z = carouselZipEntries(items as Any, zgens);
  check("F the zip: per photo with a done slide — the original first, then <idx>-<style>_<n> by idx (the failed one left out)", eq(z.map((e) => e.name),
    ["001-original", "001-now_1", "001-big_1"]) && z[0].raw === up("IMG_1.jpeg") && z[1].raw.endsWith("/slide_1.jpg"), JSON.stringify(z));

  // cost
  const cItems = [eItem(0, { generation_id: "k0-1" }), eItem(1, { generation_id: "k1-1" }), eItem(2), eItem(3, { error: "submit: refused" })];
  const cg = asMap([...slides("k0", cItems[0].id, ["completed", "failed", "completed", "processing"]), ...slides("k1", cItems[1].id, Array(2).fill("failed"), { error: () => READ_FAIL, sentence: false })]);
  const counts = batchCounts(cItems as Any, cg, {});
  const c = batchCost(cItems as Any, cg, counts, 100, 500, false, false, null, null, { slides: 8 });
  check("F batchCost: Σ atlasUsd of the non-failed slides + 8 × $0.028 for the unsent photo; the readings Σ analysisUsd; no credits",
    near(c.carouselAtlasUsd, 3 * 0.028 + 8 * 0.028) && near(c.carouselReadUsd, 0.008) && near(c.carouselUsd, 11 * 0.028 + 0.008) && c.carouselSlides === 11 &&
    c.carouselEstimated === 1 && c.unit === 0 && c.spent === 0 && c.projected === 0 && c.balanceAfter === 500, JSON.stringify(c));
  const cc = batchCost(cItems as Any, cg, counts, 100, 500, true, false, null, null, { slides: 8 });
  check("F batchCost cancelled: the unsent photo is not priced", near(cc.carouselAtlasUsd, 3 * 0.028) && cc.carouselEstimated === 0);
  const plain = batchCost(cItems as Any, cg, counts, 100, 500, false, true);
  check("F batchCost without the carousel basis: unchanged (the Wan branch)", plain.carouselUsd === undefined && typeof plain.atlasUsd === "number");
  check("F counts are photos (done / running / queued / failed)", counts.total === 4 && counts.running === 1 && counts.failed === 2 && counts.queued === 1, JSON.stringify(counts));
  check("F one monitor row per photo (perItem)", groupBySource(cItems as Any, cg, {}, true).length === 4);
  const etaEst = carouselEtaSec(cItems as Any, cg, counts, { slides: 8 }, CAROUSEL_SUBMIT_PARALLEL);
  check("F ETA before a photo is done: ⌈8 ÷ 4⌉ × 100 s per photo × ⌈2 remaining ÷ 2⌉", etaEst === 200, String(etaEst));
  const doneG = asMap(slides("m0", cItems[0].id, ["completed", "completed"], { at: Date.now() - 300_000 }));
  const etaMeas = carouselEtaSec([eItem(0, { generation_id: "m0-1" }), eItem(2)] as Any, doneG, { done: 1, running: 0, queued: 1, failed: 0, total: 2 }, { slides: 8 }, 2);
  check("F ETA measured from a done photo (first insert → last completion)", etaMeas !== null && Math.abs(etaMeas - 90.001) < 0.01, String(etaMeas));

  // the view + the seed
  const view = carouselBatchView({ kind: "carousel", characterId: CHAR, characterName: "Elena", faceAssetId: FACE1, faceUrl: up("f.png"), plan: { styles: ["big", "pro"], perStyle: 3 }, costPerItem: 0, photos: 2 });
  check("F carouselBatchView reads the params (+ slides per photo)", eq(view, { characterId: CHAR, characterName: "Elena", faceAssetId: FACE1, faceUrl: up("f.png"),
    plan: { styles: ["big", "pro"], perStyle: 3 }, slides: 6, photos: 2 }), JSON.stringify(view));
  check("F carouselBatchView: defensive (the default plan) and null for another kind", eq(carouselBatchView({ kind: "carousel", plan: { styles: ["x"] } })?.plan, DEFAULT_PLAN) &&
    carouselBatchView({ kind: "carousel" })?.slides === 8 && carouselBatchView({ kind: "swap" }) === null && carouselBatchView(null) === null);
  const seed = carouselSeedOf(view!, [
    { source_url: up("a.jpg"), width: 1080, height: 1350, params: { name: "a.jpg", width: 1, height: 1 } },
    { source_url: up("b.jpg"), width: null, height: null, params: { width: 720, height: 1280 } },
  ]);
  check("F carouselSeedOf: the photos in order (sizes from the columns first) + character / face / plan", eq(seed, { carousel: { characterId: CHAR, faceAssetId: FACE1,
    plan: { styles: ["big", "pro"], perStyle: 3 }, photos: [{ url: up("a.jpg"), name: "a.jpg", width: 1080, height: 1350 }, { url: up("b.jpg"), width: 720, height: 1280 }] } }), JSON.stringify(seed));
  sendBulkSeed(seed);
  check("F the seed round trip (History's Reuse → Bulk)", eq(takeBulkSeed(), seed));
  // one count per style: batch params → view → seed → hand-off → the staging's plan → the batch body, counts kept
  const planC = { styles: ["now", "moment", "pro"], perStyle: 2, counts: { moment: 4, pro: 1 } };
  const viewC = carouselBatchView({ kind: "carousel", characterId: CHAR, characterName: "Elena", faceAssetId: FACE1, faceUrl: up("f.png"), plan: planC, costPerItem: 0, photos: 1 });
  check("F counts: carouselBatchView keeps the counts, 7 slides a photo", eq(viewC?.plan, planC) && viewC?.slides === 7, JSON.stringify(viewC));
  const seedC = carouselSeedOf(viewC!, [{ source_url: up("a.jpg"), width: 1080, height: 1350, params: {} }]);
  check("F counts: carouselSeedOf carries them", eq(seedC.carousel.plan, planC), JSON.stringify(seedC));
  sendBulkSeed(seedC);
  const backC = takeBulkSeed() as Any;
  const stagedC = toCarouselPlan(backC?.carousel?.plan);
  check("F counts: the seed round trip → the staging's plan (toCarouselPlan) = the plan, 7 slides", eq(backC, seedC) && eq(stagedC, planC) && slideCount(stagedC) === 7, JSON.stringify(stagedC));
  const bodyC = carouselBatchBody({ character: { id: CHAR, name: "Elena", assets: { face: [] } } as Any, face: null, plan: stagedC, photos: [{ url: up("a.jpg") }] as Any });
  check("F counts: … → carouselBatchBody sends the counts back", eq(bodyC.plan, planC), JSON.stringify(bodyC.plan));
  check("F counts: an old seed (no counts) reads as before", eq(toCarouselPlan({ styles: ["pro", "big"], perStyle: 3 }), { styles: ["big", "pro"], perStyle: 3 }));

  // History's aggregate: photos, not rows
  const row = (status: string, cid: string, item: string, extra: Obj = {}) => ({ batch_id: "b", status, image_urls: status === "completed" ? [up(`${cid}.jpg`)] : null,
    atlasUsd: 0.028, carouselId: cid, itemId: item, ...extra });
  const agg = aggregateGens([
    row("failed", "old", "i1", { analysisUsd: 0.004 }), row("failed", "old", "i1"),           // i1's first carousel: the reading failed
    row("completed", "new", "i1", { analysisUsd: 0.004 }), row("completed", "new", "i1"), row("failed", "new", "i1"), // i1 again: done, 2 slides
    row("processing", "c2", "i2"), row("completed", "c2", "i2"),                            // i2 running
    row("failed", "c3", "i3"), row("failed", "c3", "i3"),                                    // i3 failed
  ]).get("b");
  check("F History's aggregate: per photo its newest carousel — 1 done · 1 running · 1 failed, 3 done slides, $ over the non-failed slides",
    agg?.done === 1 && agg.running === 1 && agg.failed === 1 && agg.slides === 3 && near(agg.atlasUsd, 4 * 0.028) && near(agg.analysisUsd, 0.008) &&
    agg.thumbs.length === 3, JSON.stringify(agg));
  const other = aggregateGens([{ batch_id: "w", status: "completed", image_urls: [up("v.mp4")], atlasUsd: 0.5 }]).get("w");
  check("F History's aggregate: another batch's counts unchanged (rows), slides 0", other?.done === 1 && other.slides === 0);
}

// ═════════════════════════════════════════════════════════════════════════════
// G. the routes' wiring
{
  const root = fileURLToPath(new URL("../", import.meta.url));
  const gen = readFileSync(join(root, "src/app/api/bulk/generate-carousel/route.ts"), "utf8");
  const bat = readFileSync(join(root, "src/app/api/bulk/batch-carousel/route.ts"), "utf8");
  const max = Number(/export const maxDuration = (\d+)/.exec(gen)?.[1]);
  check("G generate-carousel: maxDuration = the claim's lifetime (GENERATE_CAROUSEL_MAX_DURATION_S), the budget 285 s", max === srv.GENERATE_CAROUSEL_MAX_DURATION_S &&
    max === 300 && /BUDGET_MS = 285_000/.test(gen));
  check("G the routes authenticate, then answer the cores' { status, body }", /requireUser\(\)/.test(gen) && /submitCarouselItem\(createAdminClient\(\), user\.id/.test(gen) &&
    /requireUser\(\)/.test(bat) && /createCarouselBatch\(createAdminClient\(\), user\.id/.test(bat));
  const engineSrc = readFileSync(join(root, "src/components/bulk/batchEngineCore.ts"), "utf8");
  check("G the engine posts /api/bulk/generate-carousel; the staging /api/bulk/batch-carousel", /"\/api\/bulk\/generate-carousel"/.test(engineSrc) &&
    /"\/api\/bulk\/batch-carousel"/.test(readFileSync(join(root, "src/components/bulk/useBulkCarousels.ts"), "utf8")));
}

console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log("FAILED:\n  " + fails.join("\n  "));
  process.exit(1);
}
