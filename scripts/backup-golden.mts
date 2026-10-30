// Backup golden (opus5-changes/2026-10-12-hairline/e0, docs/BACKUP.md) — offline, free, NO network, NO database, NO
// bucket: every Supabase call goes to an in-memory fake that answers like PostgREST (order by the key, `key > last`,
// limit) and records each query; every write goes to an in-memory store; the clock is a counter.
//   A  dumpTable: the JSON Lines bytes for two small tables are pinned (keyset pages, the key order, an `app_settings`
//      ordered by `key`), the page queries, an empty table, exactly one page, a read error, the deadline
//   B  gzip: round trip + the same bytes twice
//   C  runBackup: the keys / content types written, the manifest pinned byte for byte, the answer's sums
//   D  the time box: a table that passes the deadline is skipped (and every one after it), partial + the names, no prune
//   E  the prune: keeps 14 days (today − 14 stays, today − 15 goes), never a key outside backups/ or an undated one;
//      a complete run deletes exactly the old dumps; deleteKeys refuses the public bucket
//   F  authorizedCron: the CRON_SECRET bearer (no secret, wrong, right, prefix)
//   G  BACKUP_TABLES (19, keys, the two smaller page sizes) + vercel.json (the second daily cron)
//   H  the auth users: the JSON Lines for two users pinned, exactly the seven fields (no token / hash / identity),
//      paging, errors, the deadline; first in a run, in the manifest and the counts, the same skip rules
//   I  a table's own pageSize (2026-10-30 — the statement timeout on workflow_runs) reaches the query: it wins over the
//      run's, the others keep the run's, the bytes are the same; the real list → limit 100 / 250 / 1000 per table
//   npx tsx scripts/backup-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";

const backup = await import("@/lib/backup");
const { authorizedCron } = await import("@/lib/cronAuth");
const { deleteKeys, R2_BUCKET, R2_BACKUP_BUCKET } = await import("@/lib/r2");
const { NextRequest } = await import("next/server");

type Row = Record<string, unknown>;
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
async function rejects(p: Promise<unknown>): Promise<Error | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return e as Error;
  }
}

// ── the fake admin client: PostgREST semantics for select * / order / gt / limit ─────────────────────────────
type Q = { table: string; cols?: string; order?: string; asc?: boolean; gt?: [string, unknown]; limit?: number };
function fakeDb(
  tables: Record<string, Row[]>,
  opts: { errorOn?: string; onQuery?: () => void; users?: Row[]; usersError?: string } = {},
): { db: SupabaseClient; log: Q[]; userPages: { page: number; perPage: number }[] } {
  const log: Q[] = [];
  const userPages: { page: number; perPage: number }[] = [];
  // auth.admin.listUsers({ page, perPage }) as GoTrue answers it: 1-based pages, users in created order
  const listUsers = async ({ page, perPage }: { page: number; perPage: number }) => {
    userPages.push({ page, perPage });
    opts.onQuery?.();
    if (opts.usersError) return { data: { users: [] }, error: { message: opts.usersError } };
    return { data: { users: (opts.users ?? []).slice((page - 1) * perPage, page * perPage), aud: "authenticated" }, error: null };
  };
  const from = (table: string) => {
    const q: Q = { table };
    const run = () => {
      log.push({ ...q });
      opts.onQuery?.();
      if (table === opts.errorOn) return { data: null, error: { message: "permission denied for table x" } };
      const rows = tables[table];
      if (!rows) return { data: null, error: { message: `relation "public.${table}" does not exist` } };
      const k = q.order ?? "";
      let out = [...rows].sort((a, b) => (String(a[k]) < String(b[k]) ? -1 : String(a[k]) > String(b[k]) ? 1 : 0));
      if (q.asc === false) out.reverse();
      if (q.gt) {
        const [c, v] = q.gt;
        out = out.filter((r) => String(r[c]) > String(v));
      }
      return { data: out.slice(0, Math.min(q.limit ?? 1000, 1000)), error: null };
    };
    const b: Any = {
      select: (cols: string) => ((q.cols = cols), b),
      order: (c: string, o?: { ascending?: boolean }) => ((q.order = c), (q.asc = o?.ascending ?? true), b),
      limit: (n: number) => ((q.limit = n), b),
      gt: (c: string, v: unknown) => ((q.gt = [c, v]), b),
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
    };
    return b;
  };
  return { db: { from, auth: { admin: { listUsers } } } as unknown as SupabaseClient, log, userPages };
}

// the fixtures: rows given OUT of key order (the dump must sort by the key, as the database does)
const CHARACTERS: Row[] = [
  { id: "c3", user_id: "u1", name: "Zoë «3»", meta: { tags: ["a", "b"] }, created_at: "2026-10-03T00:00:00+00:00" },
  { id: "c1", user_id: "u1", name: "Ana", meta: null, created_at: "2026-10-01T00:00:00+00:00" },
  { id: "c2", user_id: "u2", name: "Line\nbreak \"quoted\"", meta: {}, created_at: "2026-10-02T00:00:00+00:00" },
];
const APP_SETTINGS: Row[] = [
  { key: "usd_per_credit", value: 0.01 },
  { key: "signup_credits", value: 100 },
];
const CHARACTERS_JSONL =
  '{"id":"c1","user_id":"u1","name":"Ana","meta":null,"created_at":"2026-10-01T00:00:00+00:00"}\n' +
  '{"id":"c2","user_id":"u2","name":"Line\\nbreak \\"quoted\\"","meta":{},"created_at":"2026-10-02T00:00:00+00:00"}\n' +
  '{"id":"c3","user_id":"u1","name":"Zoë «3»","meta":{"tags":["a","b"]},"created_at":"2026-10-03T00:00:00+00:00"}';
const APP_SETTINGS_JSONL = '{"key":"signup_credits","value":100}\n{"key":"usd_per_credit","value":0.01}';

// ── A. dumpTable ─────────────────────────────────────────────────────────────────────────────────────────────
{
  const f = fakeDb({ characters: CHARACTERS, app_settings: APP_SETTINGS, empty: [], two: [{ id: "a" }, { id: "b" }] });
  const c = await backup.dumpTable(f.db, "characters", { pageSize: 2 });
  check("A1 characters: the JSON Lines bytes (key order, \\n-joined, no trailing newline)", c.jsonl === CHARACTERS_JSONL, JSON.stringify(c.jsonl));
  check("A2 characters: 3 rows", c.rows === 3);
  check(
    "A3 characters: two keyset pages — select *, order id asc, limit 2, then id > c2",
    eq(f.log, [
      { table: "characters", cols: "*", order: "id", asc: true, limit: 2 },
      { table: "characters", cols: "*", order: "id", asc: true, limit: 2, gt: ["id", "c2"] },
    ]),
    JSON.stringify(f.log),
  );
  f.log.length = 0;
  const s = await backup.dumpTable(f.db, "app_settings", { key: "key" });
  check("A4 app_settings ordered by `key`: the bytes", s.jsonl === APP_SETTINGS_JSONL && s.rows === 2, JSON.stringify(s.jsonl));
  check("A5 the default page = 1000 (PostgREST's max-rows), one query for a short table", eq(f.log, [{ table: "app_settings", cols: "*", order: "key", asc: true, limit: 1000 }]));
  f.log.length = 0;
  const e = await backup.dumpTable(f.db, "empty");
  check("A6 an empty table → \"\" and 0 rows, one query", e.jsonl === "" && e.rows === 0 && f.log.length === 1);
  f.log.length = 0;
  const t = await backup.dumpTable(f.db, "two", { pageSize: 2 });
  check("A7 exactly one full page → a second (empty) read, 2 rows", t.rows === 2 && f.log.length === 2 && eq(f.log[1].gt, ["id", "b"]));
  const err = await rejects(backup.dumpTable(fakeDb({ x: [] }, { errorOn: "x" }).db, "x"));
  check("A8 a read error throws with the table name", !!err && err.message === "x: permission denied for table x", String(err?.message));
  const late = await rejects(backup.dumpTable(f.db, "characters", { deadlineMs: 100, now: () => 101 }));
  check("A9 past the deadline → DumpTimeout (no read)", late instanceof backup.DumpTimeout && late.message === "characters: out of time");
  const noKey = await rejects(backup.dumpTable(fakeDb({ k: [{ id: "a" }, { name: "no id" }] }).db, "k", { pageSize: 2 }));
  check("A10 a full page whose last row lacks the key → throws (never loops)", !!noKey && /without its id/.test(noKey.message), String(noKey?.message));
  const big = Array.from({ length: 2500 }, (_, i) => ({ id: `r${String(i).padStart(5, "0")}` }));
  const bf = fakeDb({ big });
  const bd = await backup.dumpTable(bf.db, "big");
  check("A11 2,500 rows → 3 pages of ≤ 1000, every row once, in order", bd.rows === 2500 && bf.log.length === 3 && bd.jsonl.split("\n")[2499] === '{"id":"r02499"}' && new Set(bd.jsonl.split("\n")).size === 2500);
}

// ── B. gzip ────────────────────────────────────────────────────────────────────────────────────────────────
{
  const g1 = backup.gzip(CHARACTERS_JSONL);
  const g2 = backup.gzip(CHARACTERS_JSONL);
  check("B1 gunzip(gzip(x)) = x (utf-8 kept)", gunzipSync(g1).toString("utf8") === CHARACTERS_JSONL);
  check("B2 the same input → the same bytes", g1.equals(g2));
  check("B3 a gzip header (1f 8b)", g1[0] === 0x1f && g1[1] === 0x8b);
}

// ── a store + a clock ───────────────────────────────────────────────────────────────────────────────────────
type Stored = { bytes: Buffer; contentType: string };
function fakeStore(initial: string[] = []) {
  const objects = new Map<string, Stored>(initial.map((k) => [k, { bytes: Buffer.from("old"), contentType: "application/gzip" }]));
  const calls: string[] = [];
  const store: import("@/lib/backup").BackupStore = {
    put: async (key, bytes, contentType) => {
      calls.push(`put ${key}`);
      objects.set(key, { bytes, contentType });
    },
    list: async (prefix) => {
      calls.push(`list ${prefix}`);
      return [...objects.keys()].filter((k) => k.startsWith(prefix)).sort();
    },
    del: async (keys) => {
      calls.push(`del ${keys.length}`);
      for (const k of keys) objects.delete(k);
      return keys.length;
    },
  };
  return { store, objects, calls };
}
const T0 = Date.parse("2026-10-12T03:30:00.000Z");
const quiet = { log: () => {}, logError: () => {}, authUsers: false };

// ── C. runBackup ───────────────────────────────────────────────────────────────────────────────────────────
{
  const f = fakeDb({ characters: CHARACTERS, app_settings: APP_SETTINGS });
  const s = fakeStore();
  let clock = T0;
  const now = () => (clock += 250); // every read of the clock = 250 ms later
  const tables = [{ name: "characters", key: "id" }, { name: "app_settings", key: "key" }];
  const r = await backup.runBackup(f.db, s.store, { tables, deadlineMs: T0 + 280_000, now, ...quiet });
  check(
    "C1 the writes, in order: each table, the manifest, then the prune's listing",
    eq(s.calls, ["put backups/2026-10-12/characters.jsonl.gz", "put backups/2026-10-12/app_settings.jsonl.gz", "put backups/2026-10-12/manifest.json", "list backups/"]),
    JSON.stringify(s.calls),
  );
  const ch = s.objects.get("backups/2026-10-12/characters.jsonl.gz");
  check("C2 characters.jsonl.gz: application/gzip, gunzips to the pinned bytes", !!ch && ch.contentType === "application/gzip" && gunzipSync(ch.bytes).toString("utf8") === CHARACTERS_JSONL);
  const st = s.objects.get("backups/2026-10-12/app_settings.jsonl.gz");
  check("C3 app_settings.jsonl.gz gunzips to the pinned bytes", !!st && gunzipSync(st.bytes).toString("utf8") === APP_SETTINGS_JSONL);
  const man = s.objects.get("backups/2026-10-12/manifest.json");
  const chGz = backup.gzip(CHARACTERS_JSONL).length;
  const stGz = backup.gzip(APP_SETTINGS_JSONL).length;
  const MANIFEST = JSON.stringify(
    {
      date: "2026-10-12",
      startedAt: "2026-10-12T03:30:00.250Z",
      finishedAt: "2026-10-12T03:30:02.000Z",
      partial: false,
      skipped: [],
      tables: [
        { name: "characters", rows: 3, bytes: Buffer.byteLength(CHARACTERS_JSONL), gz_bytes: chGz, key: "backups/2026-10-12/characters.jsonl.gz" },
        { name: "app_settings", rows: 2, bytes: 74, gz_bytes: stGz, key: "backups/2026-10-12/app_settings.jsonl.gz" },
      ],
    },
    null,
    2,
  );
  check("C4 manifest.json: application/json, the bytes pinned", !!man && man.contentType === "application/json" && man.bytes.toString("utf8") === MANIFEST, man?.bytes.toString("utf8"));
  check("C5 characters raw bytes = 316 = 313 characters + 3 (utf-8: ë « » are 2 bytes each)", Buffer.byteLength(CHARACTERS_JSONL) === 316 && CHARACTERS_JSONL.length === 313, String(Buffer.byteLength(CHARACTERS_JSONL)));
  check(
    "C6 the answer: 2 tables, 5 rows, the byte sums, complete, nothing pruned",
    r.date === "2026-10-12" && r.tables === 2 && r.rows === 5 && r.bytes === 390 && r.gz_bytes === chGz + stGz && !r.partial && eq(r.skipped, []) && eq(r.pruned, []),
    JSON.stringify({ ...r, manifest: undefined }),
  );
  const lines: string[] = [];
  await backup.runBackup(f.db, fakeStore().store, { tables, authUsers: false, deadlineMs: Infinity, log: (l) => lines.push(l), logError: (l) => lines.push(l) });
  check("C7 one log line per table, with its name", lines.length === 2 && lines[0].startsWith("[backup] characters rows=3 bytes=316 gz=") && lines[1].startsWith("[backup] app_settings rows=2"), lines.join(" | "));
  const errLines: string[] = [];
  const re = await backup.runBackup(fakeDb({ characters: CHARACTERS, app_settings: APP_SETTINGS }, { errorOn: "characters" }).db, fakeStore().store, {
    tables, authUsers: false, deadlineMs: Infinity, log: () => {}, logError: (l) => errLines.push(l),
  });
  check(
    "C8 a read error skips that table only (named, with the reason), the rest is written, partial",
    re.partial && eq(re.skipped, ["characters"]) && re.tables === 1 && re.manifest.skipped[0].reason === "characters: permission denied for table x" && errLines[0] === "[backup] characters skipped: characters: permission denied for table x",
    JSON.stringify(re.manifest.skipped) + errLines.join(" | "),
  );
}

// ── D. the time box ────────────────────────────────────────────────────────────────────────────────────────
{
  const many = Array.from({ length: 5 }, (_, i) => ({ id: `b${i}` }));
  let clock = T0;
  // each READ costs 60 s of the clock; the deadline lets the first table's one page in and stops the second's 2nd page
  const f = fakeDb({ characters: CHARACTERS, bulk_items: many, app_settings: APP_SETTINGS }, { onQuery: () => (clock += 60_000) });
  const old = ["backups/2026-09-01/characters.jsonl.gz", "backups/2026-09-01/manifest.json"];
  const s = fakeStore(old);
  const r = await backup.runBackup(f.db, s.store, {
    tables: [{ name: "characters", key: "id" }, { name: "bulk_items", key: "id" }, { name: "app_settings", key: "key" }],
    deadlineMs: T0 + 130_000,
    now: () => clock,
    pageSize: 3,
    ...quiet,
  });
  check("D1 the first table fits and is written", s.objects.has("backups/2026-10-12/characters.jsonl.gz") && r.tables === 1);
  check("D2 the table that passes the deadline mid-dump is NOT written (never half a table)", !s.objects.has("backups/2026-10-12/bulk_items.jsonl.gz"));
  check("D3 every table after it is skipped too, without a read", !s.objects.has("backups/2026-10-12/app_settings.jsonl.gz") && f.log.filter((q) => q.table === "app_settings").length === 0);
  check(
    "D4 partial: true with the names and the reason, in the manifest and the answer",
    r.partial && eq(r.skipped, ["bulk_items", "app_settings"]) && r.manifest.partial && eq(r.manifest.skipped, [{ name: "bulk_items", reason: "out of time" }, { name: "app_settings", reason: "out of time" }]),
    JSON.stringify(r.manifest.skipped),
  );
  check("D5 the manifest is still written", s.objects.has("backups/2026-10-12/manifest.json"));
  check("D6 a partial night never prunes (no listing, the 2026-09-01 dump is kept)", !s.calls.some((c) => c.startsWith("list") || c.startsWith("del")) && old.every((k) => s.objects.has(k)) && eq(r.pruned, []));
}

// ── E. the prune ───────────────────────────────────────────────────────────────────────────────────────────
{
  const day = (n: number) => new Date(Date.parse("2026-10-12T00:00:00Z") - n * 86_400_000).toISOString().slice(0, 10);
  const dated = Array.from({ length: 31 }, (_, n) => [`backups/${day(n)}/characters.jsonl.gz`, `backups/${day(n)}/manifest.json`]).flat();
  const others = [
    "backups/README.txt",
    "backups/not-a-date/x.gz",
    "backups/2026-02-30/x.jsonl.gz", // not a calendar day
    "backups/2026-10-13/x.jsonl.gz", // the future
    "characters/u1/2025-01-01/video.mp4",
    "originals/backups/2020-01-01/x.gz",
    "backups2020-01-01/x.gz",
  ];
  const p = backup.prunePlan([...dated, ...others], "2026-10-12");
  const kept = new Set(dated.filter((k) => !p.keys.includes(k)).map((k) => k.slice(8, 18)));
  check("E1 keeps today and the 14 days before (2026-09-28 … 2026-10-12)", kept.size === 15 && kept.has("2026-09-28") && kept.has("2026-10-12") && !kept.has("2026-09-27"), [...kept].sort().join(","));
  check("E2 deletes every object of the older folders (2026-09-12 … 2026-09-27: 16 days × 2)", p.keys.length === 32 && p.dates.length === 16 && p.dates[0] === "2026-09-12" && p.dates[15] === "2026-09-27");
  check("E3 never a key outside a dated backups/ folder (undated, bad date, future, other roots)", others.every((k) => !p.keys.includes(k)));
  check("E4 a bad `today` deletes nothing", backup.prunePlan(dated, "garbage").keys.length === 0);

  const s = fakeStore([...dated, ...others]);
  const r = await backup.runBackup(fakeDb({ characters: CHARACTERS }).db, s.store, { tables: [{ name: "characters", key: "id" }], deadlineMs: Infinity, now: () => T0, ...quiet });
  check("E5 a complete run deletes exactly the 32 old objects, once", s.calls.filter((c) => c.startsWith("del")).join() === "del 32" && eq(r.pruned, p.dates));
  check("E6 …and keeps everything else (the 15 dated folders, the 7 others, today's new dump)", others.every((k) => s.objects.has(k)) && dated.filter((k) => !p.keys.includes(k)).every((k) => s.objects.has(k)) && s.objects.has("backups/2026-10-12/manifest.json"));
  const s2 = fakeStore(["backups/2026-10-11/manifest.json"]);
  const r2 = await backup.runBackup(fakeDb({ characters: CHARACTERS }).db, s2.store, { tables: [{ name: "characters", key: "id" }], deadlineMs: Infinity, now: () => T0, ...quiet });
  check("E7 nothing old → no delete call, pruned []", !s2.calls.some((c) => c.startsWith("del")) && eq(r2.pruned, []));
  const refused = await rejects(deleteKeys(R2_BUCKET(), ["backups/2026-01-01/x.gz"]));
  check("E8 deleteKeys refuses the public bucket (originals are sacred), before any request", !!refused && /refuses the public bucket/.test(refused.message));
  check("E9 the backup bucket defaults to realstagram-internal, not the public one", (process.env.R2_BACKUP_BUCKET ? true : R2_BACKUP_BUCKET() === "realstagram-internal") && R2_BACKUP_BUCKET() !== R2_BUCKET());
}

// ── F. authorizedCron ──────────────────────────────────────────────────────────────────────────────────────
{
  const req = (auth?: string) => new NextRequest("http://localhost/api/cron/backup", { headers: auth ? { authorization: auth } : {} });
  const saved = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  check("F1 no CRON_SECRET → never authorized (even 'Bearer ')", !authorizedCron(req("Bearer ")) && !authorizedCron(req("Bearer undefined")));
  process.env.CRON_SECRET = "golden-secret-1234";
  check("F2 the right bearer → authorized", authorizedCron(req("Bearer golden-secret-1234")));
  check("F3 no header → refused", !authorizedCron(req()));
  check("F4 wrong secret, same length → refused", !authorizedCron(req("Bearer golden-secret-1235")));
  check("F5 a prefix / longer / no 'Bearer ' → refused", !authorizedCron(req("Bearer golden-secret-123")) && !authorizedCron(req("Bearer golden-secret-12345")) && !authorizedCron(req("golden-secret-1234")));
  if (saved === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = saved;
}

// ── G. the table list + the cron ───────────────────────────────────────────────────────────────────────────
{
  const T = backup.BACKUP_TABLES;
  check("G1 19 tables, all different, generations first", T.length === 19 && new Set(T.map((t) => t.name)).size === 19 && T[0].name === "generations");
  check("G2 _backup_profiles_pre_rescale is not dumped", !T.some((t) => t.name.startsWith("_backup")));
  check("G3 every key is id except app_settings (key)", T.every((t) => t.key === (t.name === "app_settings" ? "key" : "id")));
  check(
    "G5 page sizes: workflow_runs 100, workflow_steps 250, every other table none (the run's 1,000)",
    eq(T.filter((t) => t.pageSize !== undefined).map((t) => [t.name, t.pageSize]), [["workflow_steps", 250], ["workflow_runs", 100]]),
    JSON.stringify(T.filter((t) => t.pageSize !== undefined)),
  );
  const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as { crons: { path: string; schedule: string }[] };
  check(
    "G4 vercel.json: two daily crons, the backup at 30 3 * * *, reconcile unchanged",
    vercel.crons.length === 2 && eq(vercel.crons.find((c) => c.path === "/api/cron/backup"), { path: "/api/cron/backup", schedule: "30 3 * * *" }) && eq(vercel.crons.find((c) => c.path === "/api/cron/reconcile"), { path: "/api/cron/reconcile", schedule: "0 4 * * *" }),
  );
}

// ── H. the auth users ──────────────────────────────────────────────────────────────────────────────────────
{
  // two fake users as the admin API returns them — with every secret-ish field the dump must DROP
  const USERS: Row[] = [
    {
      id: "u1", aud: "authenticated", role: "authenticated", email: "ana@example.com", phone: "",
      email_confirmed_at: "2026-08-01T10:00:00Z", confirmation_sent_at: "2026-08-01T09:59:00Z", last_sign_in_at: "2026-10-11T08:00:00Z",
      app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { username: "ana" },
      identities: [{ identity_id: "i1", provider: "email", identity_data: { sub: "u1" }, provider_token: "SECRET-provider-token" }],
      created_at: "2026-08-01T09:59:00Z", updated_at: "2026-10-11T08:00:00Z", is_anonymous: false,
      encrypted_password: "SECRET-hash", recovery_token: "SECRET-recovery", confirmation_token: "SECRET-confirm",
      factors: [{ id: "f1", secret: "SECRET-totp" }],
    },
    // a user who never signed in nor confirmed: the API leaves those fields out → null
    { id: "u2", email: "bo@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-09-02T00:00:00Z", identities: [] },
  ];
  const AUTH_JSONL =
    '{"id":"u1","email":"ana@example.com","created_at":"2026-08-01T09:59:00Z","last_sign_in_at":"2026-10-11T08:00:00Z","email_confirmed_at":"2026-08-01T10:00:00Z","app_metadata":{"provider":"email","providers":["email"]},"user_metadata":{"username":"ana"}}\n' +
    '{"id":"u2","email":"bo@example.com","created_at":"2026-09-02T00:00:00Z","last_sign_in_at":null,"email_confirmed_at":null,"app_metadata":{},"user_metadata":{}}';
  const SEVEN = ["id", "email", "created_at", "last_sign_in_at", "email_confirmed_at", "app_metadata", "user_metadata"];

  const f = fakeDb({}, { users: USERS });
  const a = await backup.dumpAuthUsers(f.db);
  check("H1 auth_users: the JSON Lines bytes for two users pinned", a.jsonl === AUTH_JSONL && a.rows === 2, JSON.stringify(a.jsonl));
  check("H2 AUTH_USER_FIELDS is exactly the seven keys, in order", eq([...backup.AUTH_USER_FIELDS], SEVEN));
  check("H3 every line has exactly those seven keys, in order", a.jsonl.split("\n").every((l) => eq(Object.keys(JSON.parse(l)), SEVEN)));
  check("H4 no secret survives (tokens, hashes, identities, factors, phone)", !/SECRET|identities|encrypted_password|_token|factors|phone/.test(a.jsonl));
  check("H5 one listUsers call, page 1, perPage 1000", eq(f.userPages, [{ page: 1, perPage: 1000 }]));
  const many = Array.from({ length: 5 }, (_, i) => ({ id: `m${i}`, email: `m${i}@x`, created_at: "t" }));
  const pf = fakeDb({}, { users: many });
  const pd = await backup.dumpAuthUsers(pf.db, { perPage: 2 });
  check("H6 pages until a short page (5 users, perPage 2 → pages 1, 2, 3), every user once", pd.rows === 5 && eq(pf.userPages.map((p) => p.page), [1, 2, 3]) && new Set(pd.jsonl.split("\n")).size === 5);
  const ue = await rejects(backup.dumpAuthUsers(fakeDb({}, { usersError: "User not allowed" }).db));
  check("H7 an API error throws with the name", !!ue && ue.message === "auth_users: User not allowed", String(ue?.message));
  const ul = await rejects(backup.dumpAuthUsers(f.db, { deadlineMs: 1, now: () => 2 }));
  check("H8 past the deadline → DumpTimeout, no call", ul instanceof backup.DumpTimeout && ul.message === "auth_users: out of time");

  // a full run: auth_users is FIRST, in the manifest's tables and in the answer's counts
  const s = fakeStore();
  let clock = T0;
  const r = await backup.runBackup(fakeDb({ characters: CHARACTERS }, { users: USERS }).db, s.store, {
    tables: [{ name: "characters", key: "id" }], deadlineMs: Infinity, now: () => (clock += 250), log: () => {}, logError: () => {},
  });
  check("H9 the run puts auth_users.jsonl.gz first, then the tables, then the manifest", eq(s.calls.slice(0, 3), ["put backups/2026-10-12/auth_users.jsonl.gz", "put backups/2026-10-12/characters.jsonl.gz", "put backups/2026-10-12/manifest.json"]), JSON.stringify(s.calls));
  const au = s.objects.get("backups/2026-10-12/auth_users.jsonl.gz");
  check("H10 auth_users.jsonl.gz: application/gzip, gunzips to the pinned bytes", !!au && au.contentType === "application/gzip" && gunzipSync(au.bytes).toString("utf8") === AUTH_JSONL);
  const m0 = r.manifest.tables[0];
  check(
    "H11 the manifest's first entry is auth_users with its rows / bytes / key; the answer counts it",
    m0.name === "auth_users" && m0.rows === 2 && m0.bytes === Buffer.byteLength(AUTH_JSONL) && m0.key === "backups/2026-10-12/auth_users.jsonl.gz" && r.tables === 2 && r.rows === 5 && r.bytes === Buffer.byteLength(AUTH_JSONL) + 316,
    JSON.stringify(r.manifest.tables),
  );
  const s2 = fakeStore();
  const r2 = await backup.runBackup(fakeDb({ characters: CHARACTERS }, { usersError: "boom" }).db, s2.store, {
    tables: [{ name: "characters", key: "id" }], deadlineMs: Infinity, now: () => T0, log: () => {}, logError: () => {},
  });
  check("H12 an auth error skips auth_users only: partial with the name, the tables still written, no prune", r2.partial && eq(r2.skipped, ["auth_users"]) && r2.tables === 1 && s2.objects.has("backups/2026-10-12/characters.jsonl.gz") && !s2.calls.some((c) => c.startsWith("list")));
  let c3 = T0;
  const r3 = await backup.runBackup(fakeDb({ characters: CHARACTERS }, { users: USERS, onQuery: () => (c3 += 60_000) }).db, fakeStore().store, {
    tables: [{ name: "characters", key: "id" }], deadlineMs: T0 + 30_000, now: () => c3, log: () => {}, logError: () => {},
  });
  check("H13 the time box: auth_users fits (one page), the table after it is skipped (out of time)", r3.tables === 1 && r3.manifest.tables[0].name === "auth_users" && eq(r3.manifest.skipped, [{ name: "characters", reason: "out of time" }]));
}

// ── I. a table's own page size ─────────────────────────────────────────────────────────────────────────────
{
  const f = fakeDb({ characters: CHARACTERS, app_settings: APP_SETTINGS });
  const s = fakeStore();
  const r = await backup.runBackup(f.db, s.store, {
    tables: [{ name: "characters", key: "id", pageSize: 2 }, { name: "app_settings", key: "key" }],
    deadlineMs: Infinity,
    now: () => T0,
    pageSize: 5,
    ...quiet,
  });
  check(
    "I1 the table's own pageSize reaches the query (characters: limit 2, two keyset pages) and wins over the run's (5)",
    eq(f.log.filter((q) => q.table === "characters"), [
      { table: "characters", cols: "*", order: "id", asc: true, limit: 2 },
      { table: "characters", cols: "*", order: "id", asc: true, limit: 2, gt: ["id", "c2"] },
    ]),
    JSON.stringify(f.log),
  );
  check("I2 a table without one keeps the run's pageSize (app_settings: limit 5, one query)", eq(f.log.filter((q) => q.table === "app_settings"), [{ table: "app_settings", cols: "*", order: "key", asc: true, limit: 5 }]), JSON.stringify(f.log));
  const ch = s.objects.get("backups/2026-10-12/characters.jsonl.gz");
  check("I3 a smaller page changes no byte: characters gunzips to the pinned JSON Lines, complete", !!ch && gunzipSync(ch.bytes).toString("utf8") === CHARACTERS_JSONL && !r.partial && r.rows === 5);

  // the real list, end to end: every BACKUP_TABLES table exists (empty) → one query each, at its own limit
  const all = fakeDb(Object.fromEntries(backup.BACKUP_TABLES.map((t) => [t.name, [] as Row[]])));
  const ra = await backup.runBackup(all.db, fakeStore().store, { deadlineMs: Infinity, now: () => T0, ...quiet });
  const limits = Object.fromEntries(all.log.map((q) => [q.table, q.limit]));
  check(
    "I4 BACKUP_TABLES → workflow_runs limit 100, workflow_steps limit 250, the other 17 limit 1000 (no run pageSize given)",
    !ra.partial && all.log.length === 19 && limits.workflow_runs === 100 && limits.workflow_steps === 250 &&
      backup.BACKUP_TABLES.filter((t) => !["workflow_runs", "workflow_steps"].includes(t.name)).every((t) => limits[t.name] === 1000),
    JSON.stringify(limits),
  );
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
