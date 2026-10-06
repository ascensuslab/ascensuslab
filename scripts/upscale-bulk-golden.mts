// Bulk › Upscale golden (docs/BULK_UPSCALE.md, 2026-09-30) — offline, free, NO network: every fetch is
// answered by a stub below (a call nobody stubbed fails the test), the database is an in-memory fake of
// supabase-js's builder, and no Atlas call is ever made (the "submit" is the stub capturing what WOULD be
// sent). The real cores run: createUpscaleBatch / submitUpscaleItem (src/lib/bulkUpscaleServer.ts) over
// the real startUpscaleJob (src/lib/upscaleStart.ts, real ffmpeg on generated clips), and the engine's
// real runUpscale (EngineCore, its reads swapped for the fake's).
//   A  the kind, the cost line before the run, the seed hand-off (bulk-handoff's `upscale`)
//   B  create's pure parts: the clips (own files, 60 s by the client's measure, twice), a HEAD's verdict,
//      the fingerprint, the oldest twin; submit's pure parts: the belt's liveness, the key-refusal words
//   C  createUpscaleBatch: the rows as the contract says, every refusal before any write (428 without a
//      key), the double Queue (two racing creates = one batch; a replay within a minute = the same one)
//   D  submitUpscaleItem: the row's batch link, ONE Atlas submit per clip (two tabs racing, a retry while
//      the first is in flight, an orphan adopted, stale / fresh claims), a dead key blaming no clip, a
//      61 s clip, the same clip already upscaling (never 409), a cancelled batch, a stamp that fails
//   E  the engine (runUpscale): 8 in flight, only what is due, a key that dies mid-batch (the rest wait,
//      none failed), keyRefused, cancelled, claimed / skipped, a row settled before the answer
//   F  derive / data: batchCost's upscaleUsd, one row per clip, the view + the seed (Reuse), History's
//      aggregate
//   G  the routes' wiring
//   npx tsx scripts/upscale-bulk-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { execFileSync } from "node:child_process";
import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";

// the key store decrypts the stub key rows with this throwaway secret (nothing here touches a real key)
process.env.ATLAS_KEY_SECRET = "upscale-bulk-golden-throwaway-secret";
delete process.env.ATLAS_WEBHOOK_BASE_URL; // local: no webhook_url

const kinds = await import("@/lib/bulkKind");
const { MAX_UPSCALE_CLIPS, estUpscaleBatch } = await import("@/lib/bulkUpscale");
const srv = await import("@/lib/bulkUpscaleServer");
const { upscaleRequestBody } = await import("@/lib/atlas");
const { sendBulkSeed, takeBulkSeed } = await import("@/lib/bulk-handoff");
const { EngineCore, UPSCALE_SUBMIT_PARALLEL, WAN_NO_KEY_NOTICE } = await import("@/components/bulk/batchEngineCore");
const { batchCost, batchCounts, groupBySource } = await import("@/components/bulk/bulkDerive");
const { aggregateGens, upscaleBatchView, upscaleSeedOf } = await import("@/components/bulk/batchData");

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
const S = "https://storage.realstagram.ai";
const up = (name: string, user = UID) => `${S}/uploads/${user}/${name}`;

// ── the fetch stub ────────────────────────────────────────────────────────────
type Stub = (url: string, init: RequestInit | undefined) => Response | undefined | Promise<Response | undefined>;
let stub: Stub = () => undefined;
const calls: { url: string; method: string; body: string | null }[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  calls.push({ url, method: init?.method ?? "GET", body: typeof init?.body === "string" ? init.body : null });
  const r = await stub(url, init);
  if (!r) throw new Error(`unstubbed fetch: ${init?.method ?? "GET"} ${url}`);
  return r;
}) as typeof fetch;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const GEN_URL = "https://api.atlascloud.ai/api/v1/model/generateVideo";

// localStorage for the seed hand-off
const store = new Map<string, string>();
(globalThis as Any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
};

// ── the fake database (supabase-js's builder, the parts these paths use) ─────
type Row = Obj;
/** a column or a JSON path: params->bulk->>itemId (->> = text) */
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
  // "params->>submitClaim.is.null,params->>submitClaim.lt.\"2026-…Z\""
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
  tables: Record<string, Row[]> = { generations: [], atlas_keys: [], bulk_batches: [], bulk_items: [] };
  clock = Date.now();
  failUpdate: (table: string, patch: Obj) => boolean = () => false;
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
      const fail = this.db.failInsert(this.table);
      if (fail) return { data: null, error: fail };
      const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
      if (rows.some((p) => p.id && t.some((r) => r.id === p.id))) return { data: null, error: { code: "23505", message: "duplicate key" } };
      const made = rows.map((p) => {
        this.db.clock += 1; // every insert a millisecond later: created_at orders them
        const base: Row = this.table === "generations"
          ? { provider_job_id: null, image_urls: null, error: null, completed_at: null, archived_at: null, character_id: null, batch_id: null }
          : this.table === "bulk_items" ? { error: null, generation_id: null } : {};
        const row = { id: randomUUID(), ...base, created_at: new Date(this.db.clock).toISOString(), ...clone(p) };
        t.push(row);
        return row;
      });
      const out = made.map(clone);
      return { data: this.want === "many" ? out : out[0], error: null };
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      if (this.db.failUpdate(this.table, this.payload as Obj)) return { data: null, error: { message: "stub: the database said no" } };
      for (const r of hit) Object.assign(r, clone(this.payload));
      return { data: hit.map(clone), error: null };
    }
    if (this.op === "delete") {
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      if (this.table === "bulk_batches") {
        const ids = new Set(hit.map((r) => r.id));
        this.db.tables.bulk_items = this.db.tables.bulk_items.filter((r) => !ids.has(r.batch_id)); // on delete cascade
        for (const g of this.db.tables.generations) if (ids.has(g.batch_id)) g.batch_id = null; // on delete set null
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
    out = out.slice(0, this.lim);
    if (this.want === "many") return { data: out, error: null };
    if (this.want === "single" && out.length !== 1) return { data: null, error: { message: `${out.length} rows` } };
    return { data: out[0] ?? null, error: null };
  }
}
/** a key row as atlasKeyStore stores it (v1:base64(iv|tag|ct), AES-256-GCM on sha256(ATLAS_KEY_SECRET)) */
function keyRow(userId: string, id: string, plain: string): Row {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.ATLAS_KEY_SECRET!).digest(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return { id, user_id: userId, name: "Test key", key_last4: plain.slice(-4), active: true, created_at: "2026-09-01T00:00:00Z", deleted_at: null,
    key_ciphertext: `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")}` };
}
const KEY_ID = "44444444-4444-4444-8444-444444444444";
const asAdmin = (db: FakeDb) => db as unknown as Parameters<typeof srv.createUpscaleBatch>[0];
const freshDb = (withKey = true) => {
  const db = new FakeDb();
  if (withKey) db.tables.atlas_keys.push(keyRow(UID, KEY_ID, "stub-key-bulk-1234"));
  return db;
};

// the clips: real files ffmpeg measures (2 s, 61 s) + HEAD answers
const tmp = mkdtempSync(join(tmpdir(), "upscale-bulk-golden-"));
const ff = (args: string[]) => execFileSync(ffmpegPath as unknown as string, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
ff(["-f", "lavfi", "-i", "testsrc=size=64x114:rate=10", "-t", "2", "-c:v", "mpeg4", "-pix_fmt", "yuv420p", join(tmp, "clip.mp4")]);
ff(["-f", "lavfi", "-i", "testsrc=size=32x58:rate=1", "-t", "61", "-c:v", "mpeg4", "-pix_fmt", "yuv420p", join(tmp, "long.mp4")]);
const CLIP = readFileSync(join(tmp, "clip.mp4"));
const LONG = readFileSync(join(tmp, "long.mp4"));
rmSync(tmp, { recursive: true, force: true });
const files: Record<string, Buffer> = {
  [up("a.mp4")]: CLIP, [up("b.mp4")]: CLIP, [up("c.mp4")]: CLIP, [up("d.mp4")]: CLIP, [up("long.mp4")]: LONG,
};
/** HEAD answers that differ from "the file as it is" */
const headOverride: Record<string, Response | "throw"> = {};
let submits: Obj[] = [];
let genAnswer: () => Response | Promise<Response> = () => json(200, { data: { id: `pred-${submits.length}` } });
const storageStub: Stub = (url, init) => {
  if (url === GEN_URL) {
    submits.push(JSON.parse(String(init?.body)));
    return genAnswer();
  }
  if (init?.method === "HEAD") {
    const o = headOverride[url];
    if (o === "throw") throw new Error("stub: network down");
    if (o) return o;
    const f = files[url];
    return f
      ? new Response(null, { status: 200, headers: { "content-type": "video/mp4", "content-length": String(f.length) } })
      : new Response(null, { status: 404 });
  }
  const f = files[url];
  if (f) return new Response(new Uint8Array(f), { status: 200, headers: { "content-type": "video/mp4", "content-length": String(f.length) } });
  if (url.startsWith(S + "/")) return new Response("missing", { status: 404 });
  return undefined;
};
stub = storageStub;

// ═════════════════════════════════════════════════════════════════════════════
// A. the kind, the estimate, the seed
{
  check("A isUpscaleBatch: kind upscale", kinds.isUpscaleBatch({ kind: "upscale" }) && !kinds.isUpscaleBatch({ kind: "swap" }) &&
    !kinds.isUpscaleBatch({ kind: "wan" }) && !kinds.isUpscaleBatch(null) && !kinds.isUpscaleBatch([]));
  check("A an upscale batch is not a video / wan / swap batch (its own monitor)", !kinds.isVideoBatch({ kind: "upscale" }) &&
    !kinds.isWanBatch({ kind: "upscale" }) && !kinds.isSwapBatch({ kind: "upscale" }));
  const e = estUpscaleBatch([{ seconds: 10 }, { seconds: 5.5 }, {}, { seconds: 0 }, { seconds: -1 }, { seconds: NaN }, { seconds: null }]);
  check("A estUpscaleBatch: Σ known seconds × $0.003, the rest counted unknown", near(e.usd, 15.5 * 0.003) && e.seconds === 15.5 && e.unknown === 5, JSON.stringify(e));
  check("A estUpscaleBatch at another rate", near(estUpscaleBatch([{ seconds: 10 }], 0.01).usd, 0.1));
  check("A MAX_UPSCALE_CLIPS = 50", MAX_UPSCALE_CLIPS === 50);
  const seed = { upscale: { clips: [{ url: up("a.mp4"), name: "a.mp4", seconds: 2 }], resolution: "1080p" as const } };
  sendBulkSeed(seed);
  check("A the seed hand-off: an upscale seed comes back whole, once", eq(takeBulkSeed(), seed) && takeBulkSeed() === null);
  store.set("realstagram.bulk.seed", JSON.stringify({ upscale: { resolution: "720p" } }));
  check("A an upscale seed without a clips list is dropped", takeBulkSeed() === null);
  sendBulkSeed({ wan: { clips: [] } });
  check("A a wan seed still reads as a wan seed", eq(takeBulkSeed(), { wan: { clips: [] } }));
}

// ═════════════════════════════════════════════════════════════════════════════
// B. the pure parts
{
  const r = (clips: unknown) => srv.readUpscaleClips(clips, UID);
  const err = (clips: unknown) => { const x = r(clips); return x.ok ? "(ok)" : x.error; };
  check("B no clips", err([]) === "An upscale batch needs at least one clip." && err(undefined) === "An upscale batch needs at least one clip.");
  check("B 51 clips", err(Array.from({ length: 51 }, (_, i) => ({ url: up(`${i}.mp4`) }))) === "Upscale batches take at most 50 clips.");
  check("B 50 clips go", r(Array.from({ length: 50 }, (_, i) => ({ url: up(`${i}.mp4`) }))).ok);
  check("B another user's upload, named", err([{ url: up("a.mp4") }, { url: up("b.mp4", OTHER), name: "b.mp4" }]) === "\"b.mp4\" must be one of your own files.");
  check("B another host / a path trick / not a string, by number", err([{ url: `https://example.com/uploads/${UID}/x.mp4` }]) === "Clip 1 must be one of your own files." &&
    err([{ url: `${S}/uploads/${UID}/..%2F${OTHER}/x.mp4` }]) === "Clip 1 must be one of your own files." &&
    err([{ url: up("a.mp4") }, { url: 42 }]) === "Clip 2 must be one of your own files.");
  check("B a clip over 60 s by the client's measure, named", err([{ url: up("long.mp4"), name: "long.mp4", seconds: 61 }]) ===
    "\"long.mp4\" is 61.0 s. Upscale takes at most 60 s — trim it first.");
  check("B 60.04 s goes (the 0.05 s grace)", r([{ url: up("a.mp4"), seconds: 60.04 }]).ok);
  check("B the same clip twice, named", err([{ url: up("a.mp4") }, { url: up("b.mp4") }, { url: up("a.mp4"), name: "again.mp4" }]) ===
    "\"again.mp4\" is in the batch twice (clips 1 and 3) — each clip is upscaled once.");
  const ok = r([{ url: ` ${up("a.mp4")} `, name: "x".repeat(300), seconds: "3", width: 480.4, height: 853.6 }, { url: up("b.mp4"), name: "  ", seconds: 4.5, width: -1 }]);
  check("B the clips as kept: trimmed url, name ≤ 200, sizes rounded, bad values dropped", ok.ok &&
    eq(ok.clips, [{ url: up("a.mp4"), name: "x".repeat(200), width: 480, height: 854 }, { url: up("b.mp4"), seconds: 4.5 }]), JSON.stringify(ok));

  const v = (h: Parameters<typeof srv.clipHeadRefusal>[1]) => srv.clipHeadRefusal("\"a.mp4\"", h);
  check("B HEAD: none made → go on", v(null) === null);
  check("B HEAD: 404 / 403 / 410 → gone, named", v({ status: 404, bytes: null, type: "" }) === "\"a.mp4\" could not be found (HTTP 404) — upload it again." &&
    /HTTP 403/.test(v({ status: 403, bytes: null, type: "" }) ?? "") && /HTTP 410/.test(v({ status: 410, bytes: null, type: "" }) ?? ""));
  check("B HEAD: another error status → go on (the submit measures)", v({ status: 500, bytes: null, type: "" }) === null && v({ status: 302, bytes: null, type: "" }) === null);
  check("B HEAD: over 200 MB → named", v({ status: 200, bytes: 200 * 1024 * 1024 + 1, type: "video/mp4" }) === "\"a.mp4\" is more than 200.0 MB." &&
    v({ status: 200, bytes: 200 * 1024 * 1024, type: "video/mp4" }) === null);
  check("B HEAD: a picture / text → not a video", v({ status: 200, bytes: 10, type: "image/png" }) === "\"a.mp4\" isn't a video — only videos can be upscaled." &&
    v({ status: 200, bytes: 10, type: "text/html" }) !== null && v({ status: 200, bytes: 10, type: "application/octet-stream" }) === null);

  const f1 = srv.upscaleFingerprint("720p", [up("a.mp4"), up("b.mp4")]);
  check("B fingerprint: stable, 64 hex", f1 === srv.upscaleFingerprint("720p", [up("a.mp4"), up("b.mp4")]) && /^[0-9a-f]{64}$/.test(f1));
  check("B fingerprint: order- and resolution-sensitive", f1 !== srv.upscaleFingerprint("720p", [up("b.mp4"), up("a.mp4")]) &&
    f1 !== srv.upscaleFingerprint("1080p", [up("a.mp4"), up("b.mp4")]));
  check("B oldestBatch: created_at, then id", srv.oldestBatch([
    { id: "b", created_at: "2026-09-30T10:00:01Z" }, { id: "c", created_at: "2026-09-30T10:00:00Z" }, { id: "a", created_at: "2026-09-30T10:00:01Z" },
  ]) === "c" && srv.oldestBatch([{ id: "b", created_at: "2026-09-30T10:00:00Z" }, { id: "a", created_at: "2026-09-30T10:00:00Z" }]) === "a" &&
    srv.oldestBatch([]) === null);

  const now = Date.parse("2026-09-30T12:00:00Z");
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();
  const L = (id: string, min: number, stamped: boolean) => ({ id, created_at: ago(min), provider_job_id: stamped ? `atlas:${id}` : null });
  check("B belt: a stamped row ≤ 45 min is live, the newest first", srv.liveItemRow([L("old", 44, true), L("new", 1, true)], now)?.id === "new");
  check("B belt: stamped > 45 min / unstamped > 15 min are not (the settle fails them)", srv.liveItemRow([L("x", 46, true), L("y", 16, false)], now) === null);
  check("B belt: unstamped ≤ 15 min is live", srv.liveItemRow([L("y", 14, false)], now)?.id === "y");
  check("B the key-refusal words (and the older words still on stored rows)", srv.isKeyRefusal('The key "Test key" was refused (HTTP 401); nothing was generated. Check it under Costs › Keys.') &&
    srv.isKeyRefusal('Atlas refused the key "Test key" (HTTP 401); nothing was generated. Check it under Costs › Keys.') &&
    !srv.isKeyRefusal("no_atlas_key") && !srv.isKeyRefusal("Atlas said 500"));
}

// ═════════════════════════════════════════════════════════════════════════════
// C. createUpscaleBatch
const create = (db: FakeDb, body: unknown) => srv.createUpscaleBatch(asAdmin(db), UID, body);
{
  // happy path
  {
    const db = freshDb();
    const a = await create(db, { resolution: "1080p", clips: [{ url: up("a.mp4"), name: "a.mp4", seconds: 2, width: 480, height: 854 }, { url: up("b.mp4") }] });
    const b = db.tables.bulk_batches[0] as Any;
    const items = db.tables.bulk_items as Any[];
    check("C ok: 200 { batchId, total }", a.status === 200 && a.body.batchId === b?.id && a.body.total === 2 && !("existing" in a.body), JSON.stringify(a));
    check("C the batch row: the user's, preparing, named, total", b.user_id === UID && b.status === "preparing" && b.name === "2 clips · 1080p" && b.total === 2);
    check("C the batch params: the contract, v1's fixed settings frozen, the fingerprint", eq(b.params, {
      kind: "upscale", resolution: "1080p", fps: 60, engine: "byteplus", toolVersion: "standard", bitrate: "high", scene: "common",
      usdPerSecond: 0.003, costPerItem: 0, clips: 2, fingerprint: srv.upscaleFingerprint("1080p", [up("a.mp4"), up("b.mp4")]),
    }), JSON.stringify(b.params));
    check("C one item per clip: idx, source, captioned, no prompt, the clip's params and sizes", items.length === 2 &&
      eq(items.map((i) => [i.batch_id, i.user_id, i.idx, i.source_url, i.status, i.prompt, i.width, i.height, i.params]), [
        [b.id, UID, 0, up("a.mp4"), "captioned", null, 480, 854, { name: "a.mp4", seconds: 2, width: 480, height: 854 }],
        [b.id, UID, 1, up("b.mp4"), "captioned", null, null, null, {}],
      ]), JSON.stringify(items));
    check("C one HEAD per clip, nothing sent to Atlas", calls.filter((c) => c.method === "HEAD").length === 2 && submits.length === 0);
  }
  {
    const db = freshDb();
    await create(db, { resolution: "720p", clips: [{ url: up("a.mp4"), name: "a.mp4" }] });
    check("C one named clip: the batch is named after it", (db.tables.bulk_batches[0] as Any)?.name === "a.mp4 · 720p");
  }
  // refusals: nothing written
  const refused = async (name: string, body: unknown, status: number, words: RegExp | string, db = freshDb(), noFetch = true) => {
    calls.length = 0;
    const before = JSON.stringify(db.tables);
    const a = await create(db, body);
    const w = String(a.body.error ?? "");
    check(`C refuses ${name} → ${status}`, a.status === status && (typeof words === "string" ? w === words : words.test(w)) &&
      JSON.stringify(db.tables) === before && (!noFetch || calls.length === 0), JSON.stringify(a));
  };
  await refused("a body that is not an object", null, 400, "Resolution must be 720p or 1080p.");
  await refused("resolution 4k", { resolution: "4k", clips: [{ url: up("a.mp4") }] }, 400, "Resolution must be 720p or 1080p.");
  await refused("no clips", { resolution: "720p", clips: [] }, 400, "An upscale batch needs at least one clip.");
  await refused("51 clips", { resolution: "720p", clips: Array.from({ length: 51 }, (_, i) => ({ url: up(`${i}.mp4`) })) }, 400, /at most 50 clips/);
  await refused("another user's clip", { resolution: "720p", clips: [{ url: up("a.mp4", OTHER), name: "a.mp4" }] }, 400, "\"a.mp4\" must be one of your own files.");
  await refused("a clip over 60 s (the client's measure)", { resolution: "720p", clips: [{ url: up("long.mp4"), name: "long.mp4", seconds: 75 }] }, 400, /"long\.mp4" is 75\.0 s\. Upscale takes at most 60 s/);
  await refused("the same clip twice", { resolution: "720p", clips: [{ url: up("a.mp4") }, { url: up("a.mp4") }] }, 400, /Clip 2 is in the batch twice \(clips 1 and 2\)/);
  await refused("no Atlas key (before any HEAD)", { resolution: "720p", clips: [{ url: up("a.mp4") }] }, 428, "no_atlas_key", freshDb(false));
  await refused("a clip that is gone (HEAD 404), named", { resolution: "720p", clips: [{ url: up("a.mp4") }, { url: up("gone.mp4"), name: "gone.mp4" }] }, 400,
    "\"gone.mp4\" could not be found (HTTP 404) — upload it again.", freshDb(), false);
  headOverride[up("c.mp4")] = new Response(null, { status: 200, headers: { "content-type": "video/mp4", "content-length": String(250 * 1024 * 1024) } });
  await refused("a clip over 200 MB (HEAD), named", { resolution: "720p", clips: [{ url: up("c.mp4"), name: "big.mp4" }] }, 400, "\"big.mp4\" is more than 200.0 MB.", freshDb(), false);
  headOverride[up("c.mp4")] = new Response(null, { status: 200, headers: { "content-type": "image/jpeg", "content-length": "1000" } });
  await refused("a picture dressed as a clip (HEAD), named by number", { resolution: "720p", clips: [{ url: up("a.mp4") }, { url: up("c.mp4") }] }, 400,
    "Clip 2 isn't a video — only videos can be upscaled.", freshDb(), false);
  delete headOverride[up("c.mp4")];
  // a HEAD that cannot be made: the batch is made (the submit measures)
  {
    const db = freshDb();
    headOverride[up("d.mp4")] = "throw";
    const a = await create(db, { resolution: "720p", clips: [{ url: up("d.mp4") }] });
    delete headOverride[up("d.mp4")];
    check("C a HEAD that fails on the network does not refuse the batch", a.status === 200 && db.tables.bulk_batches.length === 1, JSON.stringify(a));
  }
  // the double Queue
  {
    const db = freshDb();
    const body = { resolution: "720p", clips: [{ url: up("a.mp4") }, { url: up("b.mp4") }] };
    const [x, y] = await Promise.all([create(db, body), create(db, body)]);
    const left = db.tables.bulk_batches as Any[];
    check("C double Queue (two racing creates): ONE batch left, both answers name it, one says existing", left.length === 1 &&
      x.status === 200 && y.status === 200 && x.body.batchId === left[0].id && y.body.batchId === left[0].id &&
      [x, y].filter((a) => a.body.existing === true).length === 1, JSON.stringify({ x, y, left: left.map((b) => b.id) }));
    check("C double Queue: only the survivor's items remain", db.tables.bulk_items.length === 2 && db.tables.bulk_items.every((i) => i.batch_id === left[0].id));
    const z = await create(db, body);
    check("C a replay within a minute: the same batch (existing), nothing left behind", z.status === 200 && z.body.batchId === left[0].id && z.body.existing === true &&
      db.tables.bulk_batches.length === 1 && db.tables.bulk_items.length === 2, JSON.stringify(z));
    const other = await create(db, { ...body, resolution: "1080p" });
    check("C the same clips at the other resolution: a batch of its own", other.status === 200 && other.body.batchId !== left[0].id && !other.body.existing &&
      db.tables.bulk_batches.length === 2);
    (db.tables.bulk_batches.find((b) => b.id === left[0].id) as Any).status = "cancelled";
    const again = await create(db, body);
    check("C after the first was cancelled: a new batch", again.status === 200 && again.body.batchId !== left[0].id && !again.body.existing);
    const db2 = freshDb();
    const first = await create(db2, body);
    (db2.tables.bulk_batches[0] as Any).created_at = new Date(Date.now() - 61_000).toISOString();
    const later = await create(db2, body);
    check("C a minute later: a new batch", later.status === 200 && later.body.batchId !== first.body.batchId && db2.tables.bulk_batches.length === 2);
  }
  // the items insert fails: no batch left
  {
    const db = freshDb();
    db.failInsert = (t) => (t === "bulk_items" ? { code: "PGRST204", message: "column params does not exist" } : null);
    const a = await create(db, { resolution: "720p", clips: [{ url: up("a.mp4") }] });
    check("C bulk_items.params missing → 500 \"run supabase/phase-ac-bulk-wan.sql\", the batch removed", a.status === 500 &&
      a.body.error === "run supabase/phase-ac-bulk-wan.sql" && db.tables.bulk_batches.length === 0, JSON.stringify(a));
    db.failInsert = (t) => (t === "bulk_items" ? { code: "XX000", message: "boom" } : null);
    let threw = "";
    try {
      await create(db, { resolution: "720p", clips: [{ url: up("a.mp4") }] });
    } catch (e) {
      threw = (e as Error).message;
    }
    check("C another items error → thrown (the route's 500), the batch removed", /bulk_items insert: boom/.test(threw) && db.tables.bulk_batches.length === 0);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// D. submitUpscaleItem
const DEADLINE = () => Date.now() + 280_000;
const submit = (db: FakeDb, body: unknown) => srv.submitUpscaleItem(asAdmin(db), UID, body, { deadlineMs: DEADLINE() });
/** a fresh db with one 720p batch of the given clips (made by the real createUpscaleBatch) */
async function batchOf(clips: Obj[], resolution = "720p") {
  const db = freshDb();
  const a = await create(db, { resolution, clips });
  if (a.status !== 200) throw new Error(`setup: ${JSON.stringify(a)}`);
  const batchId = a.body.batchId as string;
  const items = () => (db.tables.bulk_items as Any[]).filter((i) => i.batch_id === batchId).sort((x, y) => x.idx - y.idx);
  return { db, batchId, items, item: (i: number) => items()[i] };
}
const upscaleRows = (db: FakeDb) => db.tables.generations.filter((r) => r.mode === "upscale") as Any[];
{
  // happy path
  {
    const { db, batchId, item } = await batchOf([{ url: up("a.mp4"), name: "a.mp4", seconds: 1.9 }, { url: up("b.mp4") }]);
    submits = [];
    const it0 = item(0);
    const a = await submit(db, { batchId, itemId: it0.id });
    const g = upscaleRows(db)[0];
    check("D ok: { generationId, jobRef, usd, seconds } — the measured length", a.status === 200 && a.body.generationId === g?.id &&
      a.body.jobRef === "atlas:pred-1" && a.body.usd === 0.006 && a.body.seconds === 2, JSON.stringify(a));
    check("D the row: an upscale row linked to its batch (batch_id + params.bulk)", g && g.batch_id === batchId && eq(g.params.bulk, { batchId, itemId: it0.id, idx: 0 }) &&
      g.mode === "upscale" && g.status === "processing" && g.provider_job_id === "atlas:pred-1" && g.params.upscale.resolution === "720p" &&
      g.params.upscale.sourceUrl === up("a.mp4") && g.r2_prefix === `generations/${UID}/${g.id}`, JSON.stringify(g));
    check("D ONE Atlas submit, the golden body for this clip", submits.length === 1 && eq(submits[0], upscaleRequestBody(up("a.mp4"), "720p")), JSON.stringify(submits));
    const after = item(0);
    check("D the item: linked, no error, the server's length stored, no claim left", after.generation_id === g.id && after.error === null &&
      eq(after.params, { name: "a.mp4", seconds: 2 }), JSON.stringify(after));
    check("D the batch: preparing → running", (db.tables.bulk_batches[0] as Any).status === "running");
    const again = await submit(db, { itemId: it0.id });
    check("D a re-run: skipped, nothing sent again", again.status === 200 && again.body.skipped === true && again.body.generationId === g.id && submits.length === 1);
    const it1 = item(1);
    const b = await submit(db, { itemId: it1.id });
    check("D the second clip (no batchId in the body): its own row and submit", b.status === 200 && submits.length === 2 && upscaleRows(db).length === 2 &&
      item(1).generation_id === b.body.generationId);
  }
  // the lookup's refusals
  {
    const { db, batchId, item } = await batchOf([{ url: up("a.mp4") }]);
    const x = item(0);
    const r = async (name: string, body: unknown, status: number, words: string) => {
      const a = await submit(db, body);
      check(`D refuses ${name} → ${status}`, a.status === status && a.body.error === words, JSON.stringify(a));
    };
    await r("a bad itemId", { itemId: "abc" }, 400, "bad itemId");
    await r("a bad batchId", { itemId: x.id, batchId: "abc" }, 400, "bad batchId");
    await r("an unknown item", { itemId: randomUUID() }, 404, "item not found");
    await r("an item of another batch than named", { itemId: x.id, batchId: randomUUID() }, 404, "item not found");
    db.tables.bulk_batches.push({ id: "b2b2b2b2-0000-4000-8000-000000000002", user_id: UID, status: "running", params: { kind: "swap" }, created_at: new Date().toISOString() });
    db.tables.bulk_items.push({ id: "c2c2c2c2-0000-4000-8000-000000000002", batch_id: "b2b2b2b2-0000-4000-8000-000000000002", user_id: UID, idx: 0,
      source_url: up("a.mp4"), status: "captioned", error: null, generation_id: null, params: {} });
    await r("a photos batch's item", { itemId: "c2c2c2c2-0000-4000-8000-000000000002" }, 404, "not an upscale batch item");
    const foreign = await srv.submitUpscaleItem(asAdmin(db), OTHER, { itemId: x.id }, { deadlineMs: DEADLINE() });
    check("D another user's item → 404", foreign.status === 404 && foreign.body.error === "item not found");
    (db.tables.bulk_batches.find((b) => b.id === batchId) as Any).status = "cancelled";
    submits = [];
    await r("a cancelled batch", { itemId: x.id }, 409, "batch cancelled");
    check("D the refusals sent nothing and wrote no row", submits.length === 0 && upscaleRows(db).length === 0);
  }
  // a 61 s clip (the client never measured it): refused at the submit, with words, claim released
  {
    const { db, item } = await batchOf([{ url: up("long.mp4"), name: "long.mp4" }]);
    submits = [];
    const a = await submit(db, { itemId: item(0).id });
    const x = item(0);
    check("D a 61 s clip → 400, the item's error in words, no row, no submit, the claim gone", a.status === 400 &&
      a.body.error === "The video is 61.0 s. Upscale takes at most 60 s — trim it first." &&
      x.error === "submit: The video is 61.0 s. Upscale takes at most 60 s — trim it first." && x.generation_id === null &&
      !("submitClaim" in (x.params ?? {})) && upscaleRows(db).length === 0 && submits.length === 0, JSON.stringify({ a, x }));
  }
  // the key dies mid-batch: no key → 428 before the claim, nothing written, nothing blamed
  {
    const { db, item } = await batchOf([{ url: up("a.mp4") }]);
    db.tables.atlas_keys = [];
    submits = [];
    const before = JSON.stringify(item(0));
    const a = await submit(db, { itemId: item(0).id });
    check("D no key → 428 no_atlas_key before the claim: the item untouched, no row, no submit", a.status === 428 && a.body.error === "no_atlas_key" &&
      JSON.stringify(item(0)) === before && upscaleRows(db).length === 0 && submits.length === 0, JSON.stringify(a));
  }
  // a key Atlas refuses: the row fails with words, the clip is NOT blamed and NOT linked, the claim released
  {
    const { db, item } = await batchOf([{ url: up("a.mp4") }]);
    submits = [];
    genAnswer = () => json(401, { code: 401, message: "invalid api key" });
    const a = await submit(db, { itemId: item(0).id });
    genAnswer = () => json(200, { data: { id: `pred-${submits.length}` } });
    const g = upscaleRows(db)[0];
    const x = item(0);
    check("D a refused key → 502 keyRefused with startUpscaleJob's words (isKeyRefusal pinned)", a.status === 502 && a.body.keyRefused === true &&
      /^The key "Test key" was refused \(HTTP 401\)/.test(String(a.body.error)) && a.body.generationId === g?.id && g.status === "failed", JSON.stringify(a));
    check("D …the clip waits: no error, not linked, no claim", x.error === null && x.generation_id === null && !("submitClaim" in (x.params ?? {})), JSON.stringify(x));
  }
  // two tabs submitting the same clip at once: ONE Atlas submit
  {
    const { db, item } = await batchOf([{ url: up("a.mp4") }]);
    submits = [];
    const id = item(0).id;
    const [x, y] = await Promise.all([submit(db, { itemId: id }), submit(db, { itemId: id })]);
    const oks = [x, y].filter((a) => a.status === 200 && !a.body.skipped);
    const others = [x, y].filter((a) => a.status === 200 && a.body.skipped === true);
    check("D two tabs racing: ONE submit, one row, the other skipped / claimed", submits.length === 1 && upscaleRows(db).length === 1 &&
      oks.length === 1 && others.length === 1 && item(0).generation_id === oks[0].body.generationId, JSON.stringify({ x, y }));
  }
  // a retry while the first submit is in flight: the belt (a live row of this clip, not linked yet)
  {
    const { db, batchId, item } = await batchOf([{ url: up("a.mp4") }, { url: up("b.mp4") }]);
    submits = [];
    const young = randomUUID();
    db.tables.generations.push({ id: young, user_id: UID, status: "pending", mode: "upscale", batch_id: batchId, provider_job_id: null,
      created_at: new Date(Date.now() - 10_000).toISOString(), params: { upscale: { sourceUrl: up("a.mp4"), resolution: "720p" }, bulk: { batchId, itemId: item(0).id, idx: 0 } } });
    const a = await submit(db, { itemId: item(0).id });
    check("D a retry while the first is in flight (its row 10 s old): skipped on that row, nothing sent, not linked here",
      a.status === 200 && a.body.skipped === true && a.body.generationId === young && !a.body.adopted && submits.length === 0 && item(0).generation_id === null, JSON.stringify(a));
    const orphan = randomUUID();
    db.tables.generations.push({ id: orphan, user_id: UID, status: "processing", mode: "upscale", batch_id: batchId, provider_job_id: "atlas:orphan",
      created_at: new Date(Date.now() - 6 * 60_000).toISOString(), params: { upscale: { sourceUrl: up("b.mp4"), resolution: "720p" }, bulk: { batchId, itemId: item(1).id, idx: 1 } } });
    const b = await submit(db, { itemId: item(1).id });
    check("D an orphan (its request died after the submit, 6 min ago): adopted — linked, skipped, nothing sent", b.status === 200 && b.body.adopted === true &&
      b.body.generationId === orphan && item(1).generation_id === orphan && submits.length === 0 && (db.tables.bulk_batches[0] as Any).status === "running", JSON.stringify(b));
    const stale = randomUUID();
    db.tables.generations.push({ id: stale, user_id: UID, status: "pending", mode: "upscale", batch_id: batchId, provider_job_id: null,
      created_at: new Date(Date.now() - 20 * 60_000).toISOString(), params: { upscale: { sourceUrl: up("a.mp4"), resolution: "720p" }, bulk: { batchId, itemId: item(0).id, idx: 0 } } });
    const young2 = db.tables.generations.find((g) => g.id === young) as Any;
    young2.status = "failed";
    const c = await submit(db, { itemId: item(0).id });
    check("D a row the settle is about to fail (no prediction, 20 min) holds nothing: the clip is sent", c.status === 200 && !c.body.skipped && submits.length === 1, JSON.stringify(c));
  }
  // claims: a stale one is taken over, a fresh one is respected
  {
    const { db, item } = await batchOf([{ url: up("a.mp4") }, { url: up("b.mp4") }]);
    submits = [];
    (db.tables.bulk_items.find((i) => i.id === item(0).id) as Any).params = { submitClaim: new Date(Date.now() - 10_000).toISOString() };
    const a = await submit(db, { itemId: item(0).id });
    check("D a fresh claim (another request, 10 s ago) → { skipped, claimed }, nothing sent", a.status === 200 && a.body.skipped === true && a.body.claimed === true && submits.length === 0);
    (db.tables.bulk_items.find((i) => i.id === item(1).id) as Any).params = { submitClaim: new Date(Date.now() - 7 * 60_000).toISOString() };
    const b = await submit(db, { itemId: item(1).id });
    check("D a stale claim (7 min — a dead request's) is taken over: sent, the claim gone", b.status === 200 && !b.body.skipped && submits.length === 1 &&
      !("submitClaim" in (item(1).params ?? {})), JSON.stringify(b));
  }
  // Retry of a failed clip: a new submit, the link replaced
  {
    const { db, batchId, item } = await batchOf([{ url: up("a.mp4") }]);
    const dead = randomUUID();
    db.tables.generations.push({ id: dead, user_id: UID, status: "failed", mode: "upscale", batch_id: batchId, provider_job_id: "atlas:dead",
      created_at: new Date(Date.now() - 60_000).toISOString(), params: { upscale: { sourceUrl: up("a.mp4"), resolution: "720p" }, bulk: { batchId, itemId: item(0).id, idx: 0 } } });
    const x = db.tables.bulk_items.find((i) => i.id === item(0).id) as Any;
    x.generation_id = dead;
    x.error = "submit: earlier";
    submits = [];
    const a = await submit(db, { itemId: x.id });
    check("D Retry of a failed clip: a new submit, the link replaced, the error cleared", a.status === 200 && submits.length === 1 &&
      item(0).generation_id === a.body.generationId && a.body.generationId !== dead && item(0).error === null, JSON.stringify(a));
  }
  // the same clip already being upscaled at this resolution (the Studio): 502, never 409
  {
    const { db, item } = await batchOf([{ url: up("a.mp4") }], "720p");
    db.tables.generations.push({ id: randomUUID(), user_id: UID, status: "processing", mode: "upscale", provider_job_id: "atlas:studio",
      created_at: new Date(Date.now() - 30_000).toISOString(), params: { upscale: { sourceUrl: up("a.mp4"), resolution: "720p" } } });
    submits = [];
    const a = await submit(db, { itemId: item(0).id });
    check("D the clip already upscaling elsewhere → 502 (409 is \"cancelled\" to the engine) + the item's words, nothing sent",
      a.status === 502 && /already being upscaled to 720p/.test(String(a.body.error)) && /^submit: This video is already being upscaled to 720p/.test(item(0).error) &&
      submits.length === 0 && !("submitClaim" in (item(0).params ?? {})), JSON.stringify(a));
  }
  // the stamp fails: the prediction runs (billed) — linked so it is never sent again
  {
    const { db, item } = await batchOf([{ url: up("a.mp4") }]);
    submits = [];
    db.failUpdate = (t, p) => t === "generations" && "provider_job_id" in p;
    const a = await submit(db, { itemId: item(0).id });
    db.failUpdate = () => false;
    const g = upscaleRows(db)[0];
    check("D a stamp that fails → 500 naming the prediction; the item linked to the running row", a.status === 500 && /prediction pred-1/.test(String(a.body.error)) &&
      g?.status === "pending" && item(0).generation_id === g.id && /^submit: /.test(item(0).error), JSON.stringify(a));
    const again = await submit(db, { itemId: item(0).id });
    check("D …and a re-run never sends it again", again.status === 200 && again.body.skipped === true && submits.length === 1);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// E. the engine: runUpscale
type GenRow = Parameters<InstanceType<typeof EngineCore>["mergeGen"]>[0];
type ItemRowT = { id: string; idx: number; source_url: string; width: number | null; height: number | null; prompt: string | null; status: string;
  error: string | null; generation_id: string | null; pair_url: string | null; fps: number | null; max_seconds: number | null; params?: Obj | null };
const EB = "e0e0e0e0-0000-4000-8000-000000000001";
const eItem = (i: number, p: Partial<ItemRowT> = {}): ItemRowT => ({ id: `e0e0e0e0-0000-4000-8000-1000000000${String(i).padStart(2, "0")}`, idx: i,
  source_url: up(`clip${i}.mp4`), width: null, height: null, prompt: null, status: "captioned", error: null, generation_id: null, pair_url: null,
  fps: null, max_seconds: null, params: { seconds: 10 }, ...p });
const eGen = (id: string, status: string, itemId: string | null, extra: Obj = {}): GenRow => ({ id, batch_id: EB, status, prompt: null, image_urls: null,
  error: null, created_at: new Date().toISOString(), completed_at: null, params: { upscale: { resolution: "720p" }, ...(itemId ? { bulk: { batchId: EB, itemId } } : {}), ...extra } });
/** an EngineCore over a fixed database: its reads swapped for the rows below */
function engine(items: ItemRowT[], gens: GenRow[] = [], status = "running") {
  const core = new EngineCore(EB) as Any;
  const db = { items: items.map((x) => ({ ...x })), gens: Object.fromEntries(gens.map((g) => [g.id, { ...g }])) as Record<string, GenRow>,
    batch: { id: EB, name: "n clips · 720p", total: items.length, status, created_at: new Date().toISOString(),
      params: { kind: "upscale", resolution: "720p", fps: 60, engine: "byteplus", toolVersion: "standard", bitrate: "high", scene: "common", usdPerSecond: 0.003, costPerItem: 0, clips: items.length } } };
  core.fetchAll = async () => {
    const merged = { ...core.getSnapshot().gens };
    for (const g of Object.values(db.gens)) merged[g.id] = { ...merged[g.id], ...g };
    core.patch({ batch: { ...db.batch }, items: db.items.map((x) => ({ ...x })), gens: merged });
    return { items: db.items.map((x) => ({ ...x })), gens: { ...db.gens } };
  };
  return { core, db };
}
type Answer = { status: number; body: Obj; delay?: number };
/** the engine's routes: /api/bulk/generate-upscale answered by `answer(itemId, n)`, the batch PATCH recorded */
function engineRoutes(answer: (itemId: string, n: number) => Answer) {
  const sent: string[] = [];
  const bodies: Obj[] = [];
  const patches: Obj[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  stub = async (url, init) => {
    if (url === "/api/bulk/generate-upscale") {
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
const genIdFor = (itemId: string) => `9e9e9e9e-${itemId.slice(9)}`;
{
  // a plain run over 12 clips: 8 at a time, every clip sent once, linked, the optimistic row
  {
    const items = Array.from({ length: 12 }, (_, i) => eItem(i));
    const { core } = engine(items);
    const r = engineRoutes((id) => ({ status: 200, body: { generationId: genIdFor(id), jobRef: "atlas:x", usd: 0.03, seconds: 10 }, delay: 15 }));
    await core.runLoop();
    const s = core.getSnapshot();
    check("E plain run: every clip sent once, 8 in flight at most", r.sent.length === 12 && new Set(r.sent).size === 12 && r.max() === UPSCALE_SUBMIT_PARALLEL && UPSCALE_SUBMIT_PARALLEL === 8,
      `${r.sent.length} sent, max ${r.max()}`);
    check("E the body is { batchId, itemId }", eq(r.bodies[0], { batchId: EB, itemId: items[0].id }));
    check("E every clip linked, its measured length kept, no transient left, not running", s.items.every((it: Any) => it.generation_id === genIdFor(it.id) && it.params.seconds === 10) &&
      Object.keys(s.transient).length === 0 && s.running === false && s.notice === null);
    const g = s.gens[genIdFor(items[3].id)];
    check("E the optimistic row: processing, params.upscale + atlasUsd + bulk", g?.status === "processing" && g.params.upscale.resolution === "720p" &&
      g.params.upscale.sourceUrl === items[3].source_url && g.params.upscale.sourceSeconds === 10 && g.params.atlasUsd === 0.03 &&
      eq(g.params.bulk, { batchId: EB, itemId: items[3].id, idx: 3 }), JSON.stringify(g));
  }
  // what is due: a plain run vs Retry
  {
    const items = [
      eItem(0, { generation_id: "g-done" }),       // completed
      eItem(1, { generation_id: "g-failed" }),     // its latest failed
      eItem(2),                                    // a live row not linked yet (a submit in flight elsewhere)
      eItem(3),                                    // never sent
      eItem(4, { status: "failed" }),              // an item the create marked failed (never sent)
    ];
    const gens = [eGen("g-done", "completed", items[0].id), eGen("g-failed", "failed", items[1].id), eGen("g-live", "pending", items[2].id)];
    const plain = engine(items, gens);
    let r = engineRoutes((id) => ({ status: 200, body: { generationId: genIdFor(id), usd: 0.03, seconds: 10 } }));
    await plain.core.runLoop();
    check("E plain run (auto-resume, Resume): only the never-sent clip", eq(r.sent, [items[3].id]), JSON.stringify(r.sent));
    const retry = engine(items, gens);
    r = engineRoutes((id) => ({ status: 200, body: { generationId: genIdFor(id), usd: 0.03, seconds: 10 } }));
    await retry.core.runLoop({ retry: true });
    check("E Retry: the failed clip too — never the live one, never the done one", eq([...r.sent].sort(), [items[1].id, items[3].id].sort()), JSON.stringify(r.sent));
  }
  // the key dies mid-batch: 428 — the clips after it wait, none failed for it
  {
    const items = Array.from({ length: 12 }, (_, i) => eItem(i));
    const { core } = engine(items);
    const r = engineRoutes((_id, n) => (n <= 2
      ? { status: 200, body: { generationId: genIdFor(_id), usd: 0.03, seconds: 10 }, delay: 30 }
      : { status: 428, body: { error: "no_atlas_key" }, delay: 5 }));
    await core.runLoop();
    const s = core.getSnapshot();
    check("E the key dies mid-batch: the run stops with the key notice", s.notice === WAN_NO_KEY_NOTICE && s.running === false, String(s.notice));
    check("E …the clips after it wait: not all sent, none failed, none linked but the two that went", r.sent.length < 12 &&
      s.items.every((it: Any) => it.error === null) && s.items.filter((it: Any) => it.generation_id).length === 2, `${r.sent.length} sent`);
  }
  // Atlas refused the key: stop with its words, blame no clip
  {
    const items = Array.from({ length: 10 }, (_, i) => eItem(i));
    const { core } = engine(items);
    const words = 'The key "Main" was refused (HTTP 401); nothing was generated. Check it under Costs › Keys.';
    const r = engineRoutes((id) => ({ status: 502, body: { error: words, keyRefused: true, generationId: genIdFor(id) } }));
    await core.runLoop();
    const s = core.getSnapshot();
    check("E keyRefused: the notice is the key's words, no clip blamed or linked, the rest never sent", s.notice === words &&
      s.items.every((it: Any) => it.error === null && it.generation_id === null) && r.sent.length <= UPSCALE_SUBMIT_PARALLEL, `${r.sent.length} sent`);
  }
  // cancelled elsewhere: 409 stops quietly
  {
    const items = Array.from({ length: 12 }, (_, i) => eItem(i));
    const { core } = engine(items);
    const r = engineRoutes(() => ({ status: 409, body: { error: "batch cancelled" } }));
    await core.runLoop();
    const s = core.getSnapshot();
    check("E 409 (cancelled in another tab): stops quietly — no error stamped, the rest never sent", s.items.every((it: Any) => it.error === null) &&
      s.notice === null && r.sent.length <= UPSCALE_SUBMIT_PARALLEL);
  }
  // claimed / skipped / refused (the route stub writes what the server writes: the refusal's error, the
  // link of a clip whose own row is live — the engine's refetch after the phase reads them back)
  {
    const items = [eItem(0), eItem(1), eItem(2)];
    const { core, db } = engine(items);
    const words = "The video is 61.0 s. Upscale takes at most 60 s — trim it first.";
    const at = (id: string) => db.items.find((x) => x.id === id)!;
    engineRoutes((id) => {
      if (id === items[0].id) return { status: 200, body: { skipped: true, claimed: true } };
      if (id === items[1].id) {
        at(id).generation_id = "g-other";
        db.gens["g-other"] = eGen("g-other", "processing", id);
        return { status: 200, body: { generationId: "g-other", skipped: true } };
      }
      at(id).error = `submit: ${words}`;
      return { status: 400, body: { error: words } };
    });
    let refetched = 0;
    const read = core.fetchAll;
    core.fetchAll = async () => {
      refetched++;
      return read();
    };
    await core.runLoop();
    const s = core.getSnapshot();
    const [a, b, c] = s.items as Any[];
    check("E claimed → left alone (another request links it)", a.generation_id === null && a.error === null);
    check("E skipped → linked to that row, and the batch read again after the phase", b.generation_id === "g-other" && b.error === null &&
      s.gens["g-other"]?.status === "processing" && refetched === 2, `refetched ${refetched}`);
    check("E refused → the item's error \"submit: …\"", c.error === `submit: ${words}` && c.generation_id === null);
  }
  // a row that settled before the answer landed: never downgraded, never doubled
  {
    const items = [eItem(0)];
    const { core } = engine(items);
    const gid = genIdFor(items[0].id);
    engineRoutes((id) => {
      // Realtime brings the finished row while the request is still answering
      core.mergeGen({ ...eGen(gid, "completed", id), image_urls: [`${S}/generations/${UID}/${gid}/upscaled_720p_60fps.mp4`] });
      return { status: 200, body: { generationId: gid, usd: 0.03, seconds: 10 } };
    });
    await core.runLoop();
    const s = core.getSnapshot();
    check("E a row settled before the engine saw the answer: stays completed, one row, linked", s.gens[gid]?.status === "completed" &&
      Object.keys(s.gens).length === 1 && s.items[0].generation_id === gid);
  }
  // a done batch with a failed clip + Retry: running again first
  {
    const items = [eItem(0, { generation_id: "g-f" })];
    const { core } = engine(items, [eGen("g-f", "failed", eItem(0).id)], "done");
    const r = engineRoutes((id) => ({ status: 200, body: { generationId: genIdFor(id), usd: 0.03, seconds: 10 } }));
    await core.runLoop({ retry: true });
    check("E Retry on a done batch: PATCH running first, then the resend", eq(r.patches, [{ batchId: EB, status: "running" }]) && r.sent.length === 1 &&
      core.getSnapshot().batch.status === "running");
  }
  stub = storageStub;
}

// ═════════════════════════════════════════════════════════════════════════════
// F. derive / data
{
  const items = [
    eItem(0, { generation_id: "g0", params: { seconds: 9 } }),  // done, the server's price
    eItem(1, { generation_id: "g1", params: { seconds: 5 } }),  // running, the row's seconds only
    eItem(2, { params: { seconds: 20 } }),                      // not sent, the client's measure
    eItem(3, { params: {} }),                                   // not sent, unmeasured
    eItem(4, { generation_id: "g4", params: { seconds: 30 } }), // its row failed
    eItem(5, { error: "submit: refused", params: { seconds: 40 } }), // refused before any row
  ];
  const gens: Record<string, GenRow> = {
    g0: { ...eGen("g0", "completed", items[0].id), params: { upscale: { resolution: "720p", sourceSeconds: 10, usdPerSecond: 0.003 }, atlasUsd: 0.03 } },
    g1: { ...eGen("g1", "processing", items[1].id), params: { upscale: { resolution: "720p", sourceSeconds: 5, usdPerSecond: 0.003 } } },
    g4: { ...eGen("g4", "failed", items[4].id), params: { upscale: { resolution: "720p", sourceSeconds: 30 }, atlasUsd: 0.09 } },
  };
  const counts = batchCounts(items as Any, gens, {});
  const c = batchCost(items as Any, gens, counts, 100, 500, false, false, null, { usdPerSecond: 0.003 });
  check("F batchCost: upscaleUsd = the row's atlasUsd · the row's seconds × rate · the clip's measure × rate; failed / refused = 0",
    near(c.upscaleUsd, 0.03 + 0.015 + 0.06) && c.upscaleSeconds === 35 && c.upscaleEstimated === 2, JSON.stringify(c));
  check("F batchCost: no credits on an upscale batch", c.unit === 0 && c.spent === 0 && c.projected === 0 && c.refunded === 0 && c.balanceAfter === 500 &&
    c.atlasUsd === undefined && c.swapUsd === undefined);
  const cc = batchCost(items as Any, gens, counts, 100, 500, true, false, null, { usdPerSecond: 0.003 });
  check("F batchCost cancelled: what was never sent is not priced", near(cc.upscaleUsd, 0.045) && cc.upscaleEstimated === 0, JSON.stringify(cc));
  const plain = batchCost(items as Any, gens, counts, 100, 500, false, true);
  check("F batchCost without the upscale basis: unchanged (the Wan branch)", plain.upscaleUsd === undefined && typeof plain.atlasUsd === "number");
  check("F one monitor row per clip (perItem)", groupBySource(items as Any, gens, {}, true).length === items.length);

  const view = upscaleBatchView({ kind: "upscale", resolution: "1080p", fps: 60, engine: "byteplus", toolVersion: "standard", bitrate: "high", scene: "common", usdPerSecond: 0.003, costPerItem: 0, clips: 3 });
  check("F upscaleBatchView reads the params", eq(view, { resolution: "1080p", fps: 60, engine: "byteplus", toolVersion: "standard", bitrate: "high", scene: "common", usdPerSecond: 0.003, clips: 3 }), JSON.stringify(view));
  check("F upscaleBatchView: defensive (defaults) and null for another kind", eq(upscaleBatchView({ kind: "upscale", resolution: "4k" }),
    { resolution: "720p", fps: 60, engine: "byteplus", toolVersion: "standard", bitrate: "high", scene: "common", usdPerSecond: 0.003, clips: 0 }) &&
    upscaleBatchView({ kind: "swap" }) === null && upscaleBatchView(null) === null);
  const seed = upscaleSeedOf(view!, [
    { source_url: up("a.mp4"), width: 480, height: 854, params: { name: "a.mp4", seconds: 2.02, width: 1, height: 1 } },
    { source_url: up("b.mp4"), width: null, height: null, params: { width: 720, height: 1280 } },
  ]);
  check("F upscaleSeedOf: the clips in order (name, the measured length, sizes from the columns first) + the resolution", eq(seed, { upscale: {
    clips: [{ url: up("a.mp4"), name: "a.mp4", seconds: 2.02, width: 480, height: 854 }, { url: up("b.mp4"), width: 720, height: 1280 }], resolution: "1080p" } }), JSON.stringify(seed));
  sendBulkSeed(seed);
  check("F the seed round trip (History's Reuse → Bulk)", eq(takeBulkSeed(), seed));

  const agg = aggregateGens([
    { batch_id: "u", status: "completed", image_urls: [`${S}/generations/${UID}/x/upscaled_720p_60fps.mp4`], atlasUsd: 0.03 },
    { batch_id: "u", status: "processing", image_urls: null, atlasUsd: 0.015 },
    { batch_id: "u", status: "failed", image_urls: null, atlasUsd: 0.09 },
  ]).get("u");
  check("F History's aggregate: n done · $ on the Atlas key over the non-failed rows (no swap figures)", agg?.done === 1 && agg.running === 1 && agg.failed === 1 &&
    near(agg.atlasUsd, 0.045) && agg.images === 0 && agg.swapUsd === 0 && agg.thumbs.length === 1, JSON.stringify(agg));
}

// ═════════════════════════════════════════════════════════════════════════════
// G. the routes' wiring
{
  const root = fileURLToPath(new URL("../", import.meta.url));
  const gen = readFileSync(join(root, "src/app/api/bulk/generate-upscale/route.ts"), "utf8");
  const bat = readFileSync(join(root, "src/app/api/bulk/batch-upscale/route.ts"), "utf8");
  const max = Number(/export const maxDuration = (\d+)/.exec(gen)?.[1]);
  check("G generate-upscale: maxDuration = the claim's lifetime (GENERATE_UPSCALE_MAX_DURATION_S)", max === srv.GENERATE_UPSCALE_MAX_DURATION_S && max === 300);
  check("G batch-upscale: maxDuration = BATCH_UPSCALE_MAX_DURATION_S", Number(/export const maxDuration = (\d+)/.exec(bat)?.[1]) === srv.BATCH_UPSCALE_MAX_DURATION_S);
  check("G the routes authenticate, then answer the cores' { status, body }", /requireUser\(\)/.test(gen) && /submitUpscaleItem\(createAdminClient\(\), user\.id/.test(gen) &&
    /requireUser\(\)/.test(bat) && /createUpscaleBatch\(createAdminClient\(\), user\.id/.test(bat));
}

console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log("FAILED:\n  " + fails.join("\n  "));
  process.exit(1);
}
