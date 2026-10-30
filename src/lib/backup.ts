import { gzipSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";

// The nightly database backup (docs/BACKUP.md; docs/HAIRLINE_PLAN.md E0 / D12, Daniel 2026-10-12: the Supabase org
// is on the Free plan — no backups, no PITR — so a dump must exist before the first Hairline migration and keep
// existing). The auth users (seven fields, no secrets) and every public table are read with the service role, written as gzipped JSON Lines to the PRIVATE bucket
// at backups/<YYYY-MM-DD>/<table>.jsonl.gz, then a manifest; dumps older than 14 days are pruned.
// Pure-ish: the reads go through the admin client handed in, the writes through a BackupStore handed in, the clock is
// injectable — so scripts/backup-golden.mts drives the whole run against fakes and pins the bytes.
// Page size (2026-10-30): a table may read smaller pages than the default 1,000 (`pageSize` below). The reason is the
// role's STATEMENT TIMEOUT, not memory or the run's time box: one PostgREST read is one statement, and a 1,000-row page of
// a table with big jsonb rows (workflow_runs' inputs / outputs / items) was cancelled by it ("canceling statement due to
// statement timeout" — the 2026-10-30 manifest skipped workflow_runs while the whole run took 48 s of its 280 s). Smaller
// pages = more, shorter statements; the keyset paging makes the rows and their order identical whatever the size.

/** A table, the column its rows are ordered (and keyset-paged) by — its primary key — and, for a table whose rows are
 *  heavy, its own page size (the statement timeout — see above; absent = the run's page size, 1,000 by default). */
export type BackupTable = { name: string; key: string; pageSize?: number };

/** The tables that read smaller pages (rows per PostgREST read): workflow_runs (big jsonb — its 1,000-row page hit the
 *  statement timeout on 2026-10-30) and workflow_steps (the largest table, 72.7 MB that night). */
const PAGE_SIZES: Record<string, number> = { workflow_runs: 100, workflow_steps: 250 };

/** Every public table, 2026-10-12, largest first (the brief's list). The key is each table's primary key from
 *  supabase/schema.sql + the phase files: `id` everywhere (atlas_keys moved user_id → id in phase-ai; renamed provider_keys in phase-bs) except
 *  app_settings (`key`). `_backup_profiles_pre_rescale` is skipped on purpose (a one-off copy from phase-c).
 *  A NEW table must be added here — the cron dumps only what is listed. */
export const BACKUP_TABLES: BackupTable[] = [
  "generations",
  "bulk_items",
  "workflow_steps",
  "workflow_runs",
  "carousel_slides",
  "carousels",
  "wardrobe_items",
  "bulk_batches",
  "workflows",
  "character_assets",
  "api_tokens",
  "profiles",
  "characters",
  "provider_keys",
  "templates",
  "workflow_presets",
  "credit_transactions",
  "app_settings",
  "credit_packs",
].map((name) => ({ name, key: name === "app_settings" ? "key" : "id", ...(PAGE_SIZES[name] ? { pageSize: PAGE_SIZES[name] } : {}) }));

/** The prefix every backup object lives under. The prune never looks or deletes outside it. */
export const BACKUP_PREFIX = "backups/";
/** Dated folders older than this many days are pruned (docs/BACKUP.md "Prune"). */
export const KEEP_DAYS = 14;

/** Thrown by dumpTable when the run's deadline passes mid-table: the table is skipped, never half-written. */
export class DumpTimeout extends Error {
  constructor(table: string) {
    super(`${table}: out of time`);
    this.name = "DumpTimeout";
  }
}

/**
 * Read every row of `table`, ordered by `key` ascending, `pageSize` at a time, and return them as JSON Lines
 * (`\n`-joined JSON.stringify(row), no trailing newline; "" for an empty table) + the row count.
 * Keyset paging (`key > last`) rather than offsets: each page is an index range scan, and a row inserted while the
 * dump runs can never shift a later page (no row read twice or skipped among those already there). PostgREST
 * clamps a read at max-rows (1,000) — the default page size is exactly that. Deterministic: the row order is the
 * key order, the column order is the table's (PostgREST's), so a golden can pin the bytes.
 * Before each page: past `deadlineMs` → DumpTimeout. A read error throws with the table name.
 */
export async function dumpTable(
  admin: SupabaseClient,
  table: string,
  opts: { key?: string; pageSize?: number; deadlineMs?: number; now?: () => number } = {},
): Promise<{ jsonl: string; rows: number }> {
  const key = opts.key ?? "id";
  const pageSize = opts.pageSize ?? 1000;
  const now = opts.now ?? Date.now;
  const lines: string[] = [];
  let last: unknown = undefined;
  for (;;) {
    if (opts.deadlineMs !== undefined && now() > opts.deadlineMs) throw new DumpTimeout(table);
    let q = admin.from(table).select("*").order(key, { ascending: true }).limit(pageSize);
    if (last !== undefined) q = q.gt(key, last as string);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    const page = (data ?? []) as Record<string, unknown>[];
    for (const row of page) lines.push(JSON.stringify(row));
    if (page.length < pageSize) break;
    last = page[page.length - 1][key];
    if (last === null || last === undefined) throw new Error(`${table}: a row without its ${key}`);
  }
  return { jsonl: lines.join("\n"), rows: lines.length };
}

/** The name auth users carry in the manifest, the answer and the object key (backups/<date>/auth_users.jsonl.gz). */
export const AUTH_USERS = "auth_users";
/** The ONLY fields kept per auth user, in this order (coordinator, 2026-10-12): enough to re-create each user with the
 *  same id so every `user_id` re-links. Never tokens, never password hashes, never identities (their provider tokens). */
export const AUTH_USER_FIELDS = ["id", "email", "created_at", "last_sign_in_at", "email_confirmed_at", "app_metadata", "user_metadata"] as const;

/**
 * Every auth user (the `auth` schema is not served by PostgREST, so the tables' reads never see it), through the
 * admin API, `perPage` (1000) a page until a short page, as JSON Lines of AUTH_USER_FIELDS only — a field the API
 * leaves out is written as null, so every line has the same seven keys in the same order. Users in the API's order
 * (created_at). Same time box as a table: past `deadlineMs` before a page → DumpTimeout; an error throws with the name.
 */
export async function dumpAuthUsers(
  admin: SupabaseClient,
  opts: { perPage?: number; deadlineMs?: number; now?: () => number } = {},
): Promise<{ jsonl: string; rows: number }> {
  const perPage = opts.perPage ?? 1000;
  const now = opts.now ?? Date.now;
  const lines: string[] = [];
  for (let page = 1; page < 10_000; page++) {
    if (opts.deadlineMs !== undefined && now() > opts.deadlineMs) throw new DumpTimeout(AUTH_USERS);
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`${AUTH_USERS}: ${error.message}`);
    const users = (data?.users ?? []) as unknown as Record<string, unknown>[];
    for (const u of users) {
      const row: Record<string, unknown> = {};
      for (const f of AUTH_USER_FIELDS) row[f] = u[f] ?? null;
      lines.push(JSON.stringify(row));
    }
    if (users.length < perPage) return { jsonl: lines.join("\n"), rows: lines.length };
  }
  throw new Error(`${AUTH_USERS}: the listing never ended`);
}

/** gzip (node:zlib, default level). Node writes mtime 0 in the header, so the same input → the same bytes. */
export function gzip(text: string): Buffer {
  return gzipSync(Buffer.from(text, "utf8"));
}

export type ManifestTable = { name: string; rows: number; bytes: number; gz_bytes: number; key: string };
export type SkippedTable = { name: string; reason: string };
export type BackupManifest = {
  date: string;
  startedAt: string;
  finishedAt: string;
  partial: boolean;
  /** the tables NOT in this dump and why ("out of time", a read / write error) — empty when complete */
  skipped: SkippedTable[];
  tables: ManifestTable[];
};

/** The manifest written last, at backups/<date>/manifest.json: what was dumped (rows, raw and stored bytes, the
 *  object key) and what was not. `partial` = anything skipped. */
export function backupManifest(m: {
  date: string;
  startedAt: string;
  finishedAt: string;
  tables: ManifestTable[];
  skipped: SkippedTable[];
}): BackupManifest {
  return {
    date: m.date,
    startedAt: m.startedAt,
    finishedAt: m.finishedAt,
    partial: m.skipped.length > 0,
    skipped: m.skipped,
    tables: m.tables,
  };
}

export const tableKey = (date: string, table: string) => `${BACKUP_PREFIX}${date}/${table}.jsonl.gz`;
export const manifestKey = (date: string) => `${BACKUP_PREFIX}${date}/manifest.json`;

const DATED = /^backups\/(\d{4})-(\d{2})-(\d{2})\//;
const DAY_MS = 86_400_000;

/**
 * Which keys the prune deletes (pure): only keys under backups/<YYYY-MM-DD>/ whose date is MORE than `keepDays`
 * days before `today` (today 2026-10-12, keep 14 → 2026-09-28 stays, 2026-09-27 goes: today + the 14 days before).
 * Anything else — a key outside backups/, an undated or unparseable folder, a date in the future — is never touched.
 */
export function prunePlan(keys: string[], today: string, keepDays = KEEP_DAYS): { keys: string[]; dates: string[] } {
  const t = Date.parse(`${today}T00:00:00.000Z`);
  if (!Number.isFinite(t)) return { keys: [], dates: [] };
  const out: string[] = [];
  const dates = new Set<string>();
  for (const k of keys) {
    const m = DATED.exec(k);
    if (!m) continue;
    const date = `${m[1]}-${m[2]}-${m[3]}`;
    const d = Date.parse(`${date}T00:00:00.000Z`);
    // a real calendar date only (2026-02-30 parses to March in some engines — compare back)
    if (!Number.isFinite(d) || new Date(d).toISOString().slice(0, 10) !== date) continue;
    if ((t - d) / DAY_MS > keepDays) {
      out.push(k);
      dates.add(date);
    }
  }
  return { keys: out, dates: [...dates].sort() };
}

/** Where a backup is written: the route hands in the private R2 bucket, the golden a Map. */
export type BackupStore = {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
  del(keys: string[]): Promise<number>;
};

export type BackupResult = {
  date: string;
  /** tables written */
  tables: number;
  rows: number;
  /** raw JSON Lines bytes, all tables */
  bytes: number;
  /** stored (gzipped) bytes, all tables */
  gz_bytes: number;
  partial: boolean;
  skipped: string[];
  /** the dated folders the prune deleted */
  pruned: string[];
  manifest: BackupManifest;
};

/**
 * One backup run: the auth users (dumpAuthUsers, as `auth_users`), then each table in order → dump → gzip → put;
 * then the manifest; then the prune. The auth users follow every rule a table follows below.
 * Time box: a table whose dump passes `deadlineMs` is skipped (DumpTimeout), and so is every table after it (the
 * check runs before each page, so they fail at once); a read or write error skips that table only. Skipped tables
 * make the manifest `partial`.
 * The prune runs ONLY after a complete dump: a night that fails (or keeps timing out) never deletes the older good
 * ones — the failure mode is a bucket that grows, not a bucket that empties.
 */
export async function runBackup(
  admin: SupabaseClient,
  store: BackupStore,
  opts: {
    tables?: BackupTable[];
    /** dump the auth users first (default true; the golden's table-only runs pass false) */
    authUsers?: boolean;
    deadlineMs: number;
    now?: () => number;
    pageSize?: number;
    log?: (line: string) => void;
    logError?: (line: string) => void;
  },
): Promise<BackupResult> {
  const now = opts.now ?? Date.now;
  const log = opts.log ?? ((l: string) => console.log(l));
  const logError = opts.logError ?? ((l: string) => console.error(l));
  const startedAt = new Date(now()).toISOString();
  const date = startedAt.slice(0, 10); // the UTC day — the cron runs at 03:30 UTC
  const tables: ManifestTable[] = [];
  const skipped: SkippedTable[] = [];

  // the auth users first (the tables' user_id point at them), then every table — one dump, one entry each
  const jobs: { name: string; dump: () => Promise<{ jsonl: string; rows: number }> }[] = [
    ...(opts.authUsers === false ? [] : [{ name: AUTH_USERS, dump: () => dumpAuthUsers(admin, { deadlineMs: opts.deadlineMs, now }) }]),
    ...(opts.tables ?? BACKUP_TABLES).map((t) => ({
      name: t.name,
      dump: () => dumpTable(admin, t.name, { key: t.key, pageSize: t.pageSize ?? opts.pageSize, deadlineMs: opts.deadlineMs, now }),
    })),
  ];
  for (const t of jobs) {
    const t0 = now();
    try {
      const { jsonl, rows } = await t.dump();
      const gz = gzip(jsonl);
      const key = tableKey(date, t.name);
      await store.put(key, gz, "application/gzip");
      const entry = { name: t.name, rows, bytes: Buffer.byteLength(jsonl, "utf8"), gz_bytes: gz.length, key };
      tables.push(entry);
      log(`[backup] ${t.name} rows=${rows} bytes=${entry.bytes} gz=${entry.gz_bytes} ${now() - t0}ms`);
    } catch (e) {
      const reason = e instanceof DumpTimeout ? "out of time" : e instanceof Error ? e.message : String(e);
      skipped.push({ name: t.name, reason });
      logError(`[backup] ${t.name} skipped: ${reason}`);
    }
  }

  const manifest = backupManifest({ date, startedAt, finishedAt: new Date(now()).toISOString(), tables, skipped });
  await store.put(manifestKey(date), Buffer.from(JSON.stringify(manifest, null, 2), "utf8"), "application/json");

  let pruned: string[] = [];
  if (!manifest.partial) {
    const plan = prunePlan(await store.list(BACKUP_PREFIX), date);
    // belt and braces: prunePlan only returns dated backups/ keys; never hand anything else to a delete
    const keys = plan.keys.filter((k) => k.startsWith(BACKUP_PREFIX));
    if (keys.length) {
      await store.del(keys);
      log(`[backup] pruned ${plan.dates.join(", ")} (${keys.length} objects)`);
    }
    pruned = plan.dates;
  }

  return {
    date,
    tables: tables.length,
    rows: tables.reduce((s, t) => s + t.rows, 0),
    bytes: tables.reduce((s, t) => s + t.bytes, 0),
    gz_bytes: tables.reduce((s, t) => s + t.gz_bytes, 0),
    partial: manifest.partial,
    skipped: skipped.map((s) => s.name),
    pruned,
    manifest,
  };
}
