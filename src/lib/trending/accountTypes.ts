// Trending — the agency's ACCOUNT TYPES (AT1, 2026-10-16; opus5-changes/2026-10-16-account-types/BRIEF.md §2; the agency's
// spec docs/agency/ACCOUNT_TYPES_SPEC_2026-10-16.md; supabase/phase-bd-account-types.sql; docs/TRENDING.md "Account types
// (AT1)"). SERVER-ONLY (the readers and the plan are pure — the store golden runs them).
// An account type = the agency's category of accounts used as inspiration ("viral seedance reels", "Biker girl" …): its
// accounts + the models that use it. GET /api/v1/account-types answers the WHOLE list (≈ 20). The spec's sync rule: no
// webhook — poll the full list (no `since`) every 10 minutes, upsert by id, DELETE the ids a full answer no longer carries
// (the agency's own rule: these rows are a category list, no file hangs on them); also refresh when the user opens the
// section. Read-only toward the agency (GETs only, through agency.ts's one client: the key, the 15 s timeout, the words).
//   readAccountTypes   the answer, defensively (shape.ts's pattern): a type without a uuid id is skipped (one log line —
//                      phase-bd's pk is a uuid; Fable's call 2026-10-16: skip + log), an account without a usable handle
//                      is dropped from its type, every other field tolerated (defaults).
//   planAccountTypes   pure: the stored rows + a full answer → the rows to upsert, the ids to delete, new / changed counts.
//   syncAccountTypes   one GET, the plan written, one trending_sync row (kind account_types: items_seen = types listed,
//                      items_new / items_changed, cursor = { deleted, skipped, synced_at }; the words on a failure).
//   accountTypesFresh  what the section reads: the table; when its newest seen_at is older than 10 minutes, ONE sync first
//                      (one per server instance at a time, and none while another instance's started < 30 s ago); a failed
//                      sync answers the table as it is.
// The mirror (SY1, 2026-10-31 — docs/TRENDING.md "The mirror (SY1)"; supabase/phase-bv-trending-mirror.sql):
//   • the CRM ids: since the agency's CRM import, 152 of its 217 types (DE, IT, ES, NO, BR — empty placeholders today)
//     carry `crm:<country>:<hex>` ids, which the uuid rule skipped (the table held 65 = the uuid ones, US 34 + FR 31).
//     phase-bv widens the key to text; the reader takes any ACCOUNT_TYPE_ID_RE id (a uuid lower-cased, the rest as sent).
//     Before phase-bv the writer keeps to the uuid ids (the key would refuse the others).
//   • removals are SOFT (removed_at; a type listed again comes back) and wait for the 50 % guard — the AT1 spec's delete
//     is retired. Every reader of the table (storedAccountTypes: the section, the profiles' tags, the MCP) leaves out a
//     removed type.
//   • etag kept; the webhook's account_type.updated / .deleted write through upsertAccountType / removeAccountType.
//   • the 10-minute Trigger schedule `trending-account-types` is RETIRED (the agency now pushes account_type.* and the
//     hourly mirror reconciles them); the section's own refresh (accountTypesFresh) stays.

import type { SupabaseClient } from "@supabase/supabase-js";
import { agencyConfigured, agencyGet } from "@/lib/trending/agency";
import { ACCOUNT_TYPE_ID_RE, HANDLE_RE, NETWORK_RE, readEtag } from "@/lib/trending/shape";
import { guardBlocks, guardWords, isSy1Missing, sy1ColumnsMissing, sy1Read, sy1Write } from "@/lib/trending/store";
import type { AccountType, AccountTypeProfile } from "@/lib/trending/types";

export const ACCOUNT_TYPES_PATH = "/api/v1/account-types";
export const ACCOUNT_TYPES_MIGRATION = "run supabase/phase-bd-account-types.sql";
/** the spec: "within 10 minutes" — the schedule's period and the section's refresh age */
export const ACCOUNT_TYPES_MAX_AGE_MS = 10 * 60_000;
/** another instance's sync younger than this (unfinished) is left to finish — the section answers the table */
const SYNC_BUSY_MS = 30_000;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const isHttp = (u: string): boolean => /^https?:\/\//i.test(u);
const stamp = (v: unknown): string | null => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);
const count = (v: unknown): number => Math.max(0, Math.round(num(v) ?? 0));

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── the reader (pure) ────────────────────────────────────────────────────────────────────────────────────────────────

/** one account of a type, or null (no usable handle) */
export function readAccountTypeProfile(v: unknown): AccountTypeProfile | null {
  const o = obj(v);
  const handle = str(o.handle).trim().replace(/^@/, "");
  if (!HANDLE_RE.test(handle)) return null;
  const network = str(o.network).trim().toLowerCase();
  const avatar = str(o.avatar_url);
  return {
    handle,
    network: NETWORK_RE.test(network) ? network : "instagram",
    status: str(o.status).trim().toLowerCase() || "ready",
    // only an explicit false is "removed" (the spec: in_notion false = removed from the source page, kept in the type)
    in_notion: o.in_notion !== false,
    added_at: stamp(o.added_at),
    name: str(o.name).trim(),
    avatar_url: isHttp(avatar) ? avatar : null,
    reel_count: count(o.reel_count),
    post_count: count(o.post_count),
  };
}

/** one account type, or null with the reason (no usable id). SY1: a uuid (lower-cased, as before) or the agency's CRM id
 *  (`crm:DE:ce794d1a-cad` — kept as sent) */
export function readAccountType(v: unknown, skip?: (s: { id: string; reason: string }) => void): AccountType | null {
  const o = obj(v);
  const given = str(o.id).trim();
  const id = UUID_RE.test(given) ? given.toLowerCase() : given;
  if (!ACCOUNT_TYPE_ID_RE.test(id)) {
    skip?.({ id: id.slice(0, 100) || "(no id)", reason: "no usable id" });
    return null;
  }
  const seen = new Set<string>();
  const profiles: AccountTypeProfile[] = [];
  for (const raw of Array.isArray(o.profiles) ? o.profiles : []) {
    const p = readAccountTypeProfile(raw);
    // one account once per type (network + handle)
    if (!p || seen.has(`${p.network}:${p.handle.toLowerCase()}`)) continue;
    seen.add(`${p.network}:${p.handle.toLowerCase()}`);
    profiles.push(p);
  }
  const models: string[] = [];
  for (const m of Array.isArray(o.models) ? o.models : []) {
    const n = typeof m === "string" ? m.trim() : str(obj(m).name).trim() || str(obj(m).id).trim();
    if (n && n.length <= 80 && !models.some((x) => x.toLowerCase() === n.toLowerCase())) models.push(n);
  }
  const links = (Array.isArray(o.links_not_imported) ? o.links_not_imported : [])
    .map((l) => (typeof l === "string" ? l : str(obj(l).url)))
    .filter((l) => isHttp(l))
    .slice(0, 200);
  const notion = str(o.notion_url);
  const pos = num(o.position);
  return {
    id,
    name: str(o.name).trim() || "Untitled",
    country: str(o.country).trim().toUpperCase(),
    position: pos !== null ? Math.round(pos) : 0,
    models,
    notion_url: isHttp(notion) ? notion : null,
    profiles,
    links,
    created_at: stamp(o.created_at),
    updated_at: stamp(o.updated_at),
  };
}

export type ReadAccountTypes = {
  /** the readable ones, with the agency's row as received (kept in `raw`) */
  entries: { type: AccountType; raw: Obj }[];
  skipped: { id: string; reason: string }[];
  /** the agency's per-country stamps ({ US, FR }) */
  synced_at: Record<string, string>;
  /** false = the answer carried no `account_types` array — never a full answer (nothing is deleted on it) */
  full: boolean;
};

/** GET /api/v1/account-types' answer → the readable types (a repeated id: the first kept) */
export function readAccountTypes(data: unknown): ReadAccountTypes {
  const d = obj(data);
  const raw = d.account_types;
  const skipped: { id: string; reason: string }[] = [];
  const entries: { type: AccountType; raw: Obj }[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    const type = readAccountType(r, (s) => skipped.push(s));
    if (!type) continue;
    if (entries.some((e) => e.type.id === type.id)) {
      skipped.push({ id: type.id, reason: "a repeated id" });
      continue;
    }
    entries.push({ type, raw: obj(r) });
  }
  const synced: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(d.synced_at))) if (/^[A-Za-z]{2}$/.test(k) && stamp(v)) synced[k.toUpperCase()] = v as string;
  return { entries, skipped, synced_at: synced, full: Array.isArray(raw) };
}

/** the section's order: the countries US, FR first (as drawn), then by code; `position` ascending within; then the name */
export function sortAccountTypes<T extends Pick<AccountType, "country" | "position" | "name">>(list: readonly T[]): T[] {
  const order = ["US", "FR"];
  const rank = (c: string) => order.indexOf(c) + 1 || 99;
  return [...list].sort((a, b) => rank(a.country) - rank(b.country) || a.country.localeCompare(b.country) || a.position - b.position || a.name.localeCompare(b.name));
}

// ── the rows (pure) ──────────────────────────────────────────────────────────────────────────────────────────────────

export const ACCOUNT_TYPE_COLS = "id, name, country, position, models, notion_url, profiles, links, agency_created_at, agency_updated_at, seen_at, etag, removed_at";
export type AccountTypeRow = {
  id: string;
  name: string;
  country: string;
  position: number;
  models: string[];
  notion_url: string | null;
  profiles: AccountTypeProfile[];
  links: string[];
  agency_created_at: string | null;
  agency_updated_at: string | null;
  seen_at: string;
  /** SY1 (phase-bv) — undefined when not read (the migration not applied) */
  etag?: string | null;
  removed_at?: string | null;
};

export function accountTypeColumns(t: AccountType, raw: Obj) {
  return {
    id: t.id,
    name: t.name,
    country: t.country,
    position: t.position,
    models: t.models,
    notion_url: t.notion_url,
    profiles: t.profiles,
    links: t.links,
    agency_created_at: t.created_at,
    agency_updated_at: t.updated_at,
    // SY1: the agency's etag; a written type is live (one listed again comes back)
    etag: readEtag(raw.etag),
    removed_at: null,
    raw,
  };
}

/** a stored row as the section answers it */
export const accountTypeOf = (r: AccountTypeRow): AccountType => ({
  id: r.id,
  name: r.name,
  country: r.country,
  position: r.position,
  models: Array.isArray(r.models) ? r.models : [],
  notion_url: r.notion_url,
  profiles: Array.isArray(r.profiles) ? r.profiles : [],
  links: Array.isArray(r.links) ? r.links : [],
  created_at: r.agency_created_at,
  updated_at: r.agency_updated_at,
});

/** SY1: key order aside — Postgres' jsonb hands objects back with their keys reordered, so a plain stringify called every
 *  stored type with accounts "changed" (28 of the 65 on 2026-10-31, nothing had changed) */
const stable = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Obj).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));
const same = (a: unknown, b: unknown): boolean => stable(a) === stable(b);
/** the stamps as Postgres answers them ("…+00:00") and as the agency sends them ("…Z") compare as instants */
const sameStamp = (a: string | null, b: string | null): boolean => (a && b ? Date.parse(a) === Date.parse(b) : a === b);

export type AccountTypesPlan = {
  /** every listed type, its seen_at bumped (first_seen_at on a new one), removed_at cleared */
  upserts: (ReturnType<typeof accountTypeColumns> & { seen_at: string; first_seen_at?: string })[];
  /** SY1: the LIVE stored ids a full answer no longer carries — removed_at (soft; empty under the guard) */
  removeIds: string[];
  new: number;
  changed: number;
  unchanged: number;
  /** removed types listed again */
  revived: number;
  /** the guard's words when it held the removals back */
  guard: string | null;
};

/** The rule, pure: upsert every listed type by id (a rename keeps its row; a removed one comes back), REMOVE (soft —
 *  SY1; the AT1 spec deleted) the live ids a FULL answer no longer carries, unless the answer holds under half of the
 *  live ones (the 50 % guard). `full: false` (no array in the answer) removes nothing. */
export function planAccountTypes(prev: readonly AccountTypeRow[], read: Pick<ReadAccountTypes, "entries" | "full">, nowIso: string): AccountTypesPlan {
  const had = new Map(prev.map((r) => [r.id, r]));
  const listed = new Set(read.entries.map((e) => e.type.id));
  let n = 0;
  let changed = 0;
  let unchanged = 0;
  let revived = 0;
  const upserts = read.entries.map(({ type, raw }) => {
    const cols = accountTypeColumns(type, raw);
    const p = had.get(type.id);
    if (p?.removed_at) revived++;
    if (!p) n++;
    else if (
      p.name === cols.name &&
      p.country === cols.country &&
      p.position === cols.position &&
      p.notion_url === cols.notion_url &&
      sameStamp(p.agency_updated_at, cols.agency_updated_at) &&
      same(p.models, cols.models) &&
      same(p.profiles, cols.profiles) &&
      same(p.links, cols.links) &&
      !p.removed_at &&
      // SY1: a changed etag is a change (a first one, or none read before phase-bv, is not)
      (p.etag == null || cols.etag === null || p.etag === cols.etag)
    )
      unchanged++;
    else changed++;
    return { ...cols, seen_at: nowIso, ...(p ? {} : { first_seen_at: nowIso }) };
  });
  const live = prev.filter((r) => !r.removed_at);
  const gone = read.full ? live.filter((r) => !listed.has(r.id)).map((r) => r.id) : [];
  const guard = gone.length > 0 && (read.entries.length === 0 || guardBlocks(read.entries.length, live.length)) ? guardWords("account types", read.entries.length, live.length) : null;
  return { upserts, removeIds: guard ? [] : gone, new: n, changed, unchanged, revived, guard };
}

/** what we hold of the account types (removed ones included) — SY1's columns when phase-bv is applied */
export async function readAccountTypeRows(admin: SupabaseClient): Promise<AccountTypeRow[]> {
  const { data, error } = await sy1Read("trending_account_types", ACCOUNT_TYPE_COLS, (cols) => admin.from("trending_account_types").select(cols));
  if (error) throw fail(error, "read");
  return (data ?? []) as unknown as AccountTypeRow[];
}

/** An account-types plan written (the section's refresh, the mirror): new rows apart (first_seen_at), the others; then
 *  removed_at. Before phase-bv (no etag / removed_at column): only the uuid ids are written (the key is still a uuid) and
 *  nothing is removed — one log line each. → what was written and removed. */
export async function writeAccountTypes(admin: SupabaseClient, plan: AccountTypesPlan, nowIso: string, log: (line: string) => void = (l) => console.info(l)): Promise<{ written: number; removed: number }> {
  let rows = plan.upserts;
  const legacy = sy1ColumnsMissing("trending_account_types");
  if (legacy) {
    const uuid = rows.filter((r) => UUID_RE.test(r.id));
    if (uuid.length < rows.length) log(`account types: ${rows.length - uuid.length} non-uuid ids not written (the key is a uuid until supabase/phase-bv-trending-mirror.sql)`);
    rows = uuid;
  }
  for (const part of [rows.filter((r) => "first_seen_at" in r), rows.filter((r) => !("first_seen_at" in r))]) {
    if (!part.length) continue;
    const { error: e } = await sy1Write("trending_account_types", part, (r) => admin.from("trending_account_types").upsert(r, { onConflict: "id" }));
    if (e) throw fail(e, "write");
  }
  if (!plan.removeIds.length) return { written: rows.length, removed: 0 };
  if (sy1ColumnsMissing("trending_account_types")) {
    log(`account types: ${plan.removeIds.length} no longer listed, not removed (no removed_at until supabase/phase-bv-trending-mirror.sql)`);
    return { written: rows.length, removed: 0 };
  }
  const { data, error: e } = await admin.from("trending_account_types").update({ removed_at: nowIso }).in("id", plan.removeIds).is("removed_at", null).select("id");
  if (e) throw fail(e, "remove");
  return { written: rows.length, removed: data?.length ?? 0 };
}

/** account_type.updated (the webhook, SY1): one type upserted (a removed one comes back). → null when the body is not a
 *  readable type. */
export async function upsertAccountType(admin: SupabaseClient, raw: unknown, nowIso = new Date().toISOString()): Promise<{ created: boolean } | null> {
  const t = readAccountType(raw);
  if (!t) return null;
  const { data, error } = await sy1Read("trending_account_types", "id, etag", (cols) => admin.from("trending_account_types").select(cols).eq("id", t.id).limit(1));
  if (error) throw fail(error, "read");
  if (sy1ColumnsMissing("trending_account_types") && !UUID_RE.test(t.id)) throw new Error(`account types: ${t.id} is not a uuid — the key is a uuid until supabase/phase-bv-trending-mirror.sql`);
  const created = !(data ?? []).length;
  const row = { ...accountTypeColumns(t, obj(raw)), seen_at: nowIso, ...(created ? { first_seen_at: nowIso } : {}) };
  const { error: e } = await sy1Write("trending_account_types", [row], ([r]) => admin.from("trending_account_types").upsert(r, { onConflict: "id" }));
  if (e) throw fail(e, "write");
  return { created };
}

/** account_type.deleted (the webhook, SY1): removed_at (the row stays). → whether a row was marked (before phase-bv:
 *  false — no column yet; the hourly mirror removes it once phase-bv is there) */
export async function removeAccountType(admin: SupabaseClient, id: string, nowIso = new Date().toISOString()): Promise<boolean> {
  const key = UUID_RE.test(id) ? id.toLowerCase() : id;
  if (sy1ColumnsMissing("trending_account_types")) return false;
  const { data, error } = await admin.from("trending_account_types").update({ removed_at: nowIso }).eq("id", key).is("removed_at", null).select("id");
  if (error) {
    if (isSy1Missing("trending_account_types", error)) return false;
    throw fail(error, "remove");
  }
  return !!data?.length;
}

// ── the sync ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
const fail = (e: { code?: string | null; message: string }, what: string): Error =>
  new Error(MISSING.has(e.code ?? "") ? `account types: ${ACCOUNT_TYPES_MIGRATION}` : `account types ${what}: ${e.message}`);

export type AccountTypesSync = {
  syncId: string | null;
  seen: number;
  new: number;
  changed: number;
  /** SY1: removed (soft) — the AT1 spec's delete retired */
  removed: number;
  skipped: number;
  ms: number;
  error: string | null;
};
export type AccountTypesSyncDeps = { get: (path: string) => Promise<unknown | null>; now: () => number; log: (line: string) => void };
// lazy references: agency.ts imports this file's reader (its live accountTypes()), so the two modules form a cycle — nothing
// of agency.ts is touched while the modules load
const realDeps: AccountTypesSyncDeps = { get: (path) => agencyGet(path), now: () => Date.now(), log: (l) => console.info(l) };

/** One sync: GET the full list, the plan written, the trending_sync row. Throws (after the row has the words) on a failed
 *  read or write — the schedule's retry / the section's fallback decide what follows. */
export async function syncAccountTypes(admin: SupabaseClient, deps: Partial<AccountTypesSyncDeps> = {}): Promise<AccountTypesSync> {
  const d = { ...realDeps, ...deps };
  const t0 = d.now();
  const res: AccountTypesSync = { syncId: null, seen: 0, new: 0, changed: 0, removed: 0, skipped: 0, ms: 0, error: null };
  const ins = await admin.from("trending_sync").insert({ kind: "account_types" }).select("id").single();
  if (ins.error) throw fail(ins.error, "sync write");
  res.syncId = (ins.data as { id: string }).id;
  const close = async (extra: Obj) => {
    res.ms = d.now() - t0;
    const { error } = await admin
      .from("trending_sync")
      .update({ finished_at: new Date(d.now()).toISOString(), items_seen: res.seen, items_new: res.new, items_changed: res.changed, copies_queued: 0, ...extra })
      .eq("id", res.syncId!);
    if (error) d.log(`account types: the sync row was not written (${error.message})`);
  };
  try {
    const data = await d.get(ACCOUNT_TYPES_PATH);
    if (data === null) throw new Error(`the agency answered ${ACCOUNT_TYPES_PATH} with 404`);
    const read = readAccountTypes(data);
    if (!read.full) throw new Error("the agency's answer carried no account_types list");
    if (read.skipped.length) d.log(`account types: skipped ${read.skipped.length} of ${read.skipped.length + read.entries.length} (${[...new Set(read.skipped.map((s) => s.reason))].join(", ")}: ${read.skipped.map((s) => s.id).slice(0, 5).join(", ")})`);
    const prev = await readAccountTypeRows(admin);
    const nowIso = new Date(d.now()).toISOString();
    const plan = planAccountTypes(prev, read, nowIso);
    if (plan.guard) d.log(plan.guard);
    const w = await writeAccountTypes(admin, plan, nowIso, d.log);
    Object.assign(res, { seen: read.entries.length, new: plan.new, changed: plan.changed, removed: w.removed, skipped: read.skipped.length });
    await close({ cursor: { removed: plan.removeIds, skipped: read.skipped.length, synced_at: read.synced_at, ...(plan.guard ? { guard: plan.guard } : {}) } });
    d.log(`account types: ${res.seen} listed · ${res.new} new · ${res.changed} changed · ${res.removed} removed · ${res.skipped} skipped (${res.ms} ms)`);
    return res;
  } catch (e) {
    res.error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    await close({ error: res.error });
    throw e;
  }
}

/** the table, in the section's order, and when it was last read from the agency (its newest seen_at; an empty table: the
 *  last sync that went through) */
export async function storedAccountTypes(admin: SupabaseClient): Promise<{ types: AccountType[]; as_of: string | null }> {
  // SY1: a removed type (removed_at) is never answered — the section, the profiles' tags, the MCP
  const { data: got, error } = await sy1Read("trending_account_types", ACCOUNT_TYPE_COLS, (cols, sy1) => {
    const q = admin.from("trending_account_types").select(cols);
    return (sy1 ? q.is("removed_at", null) : q).order("country", { ascending: true }).order("position", { ascending: true });
  });
  const data = got as unknown as AccountTypeRow[] | null;
  if (error) throw fail(error, "read");
  const rows = (data ?? []) as AccountTypeRow[];
  let asOf = rows.reduce<string | null>((m, r) => (!m || Date.parse(r.seen_at) > Date.parse(m) ? r.seen_at : m), null);
  if (!rows.length) {
    const s = await admin.from("trending_sync").select("finished_at").eq("kind", "account_types").is("error", null).not("finished_at", "is", null).order("started_at", { ascending: false }).limit(1);
    asOf = ((s.data ?? [])[0] as { finished_at: string } | undefined)?.finished_at ?? null;
  }
  return { types: sortAccountTypes(rows.map(accountTypeOf)), as_of: asOf };
}

const G = globalThis as typeof globalThis & { __rsAccountTypesSync?: Promise<AccountTypesSync | null> | null };

/** is a sync of another instance running (started < 30 s ago, not finished)? */
async function busyElsewhere(admin: SupabaseClient, nowMs: number): Promise<boolean> {
  const { data, error } = await admin
    .from("trending_sync")
    .select("id")
    .eq("kind", "account_types")
    .is("finished_at", null)
    .gte("started_at", new Date(nowMs - SYNC_BUSY_MS).toISOString())
    .limit(1);
  return !error && (data ?? []).length > 0;
}

/** What the section reads ("refresh it when the user opens the Account types section" — the spec): the table, synced
 *  first when older than `maxAgeMs`. One sync per instance at a time (a second caller waits on the first); a failed sync
 *  is logged and the table answered as it is. */
export async function accountTypesFresh(
  admin: SupabaseClient,
  opts: { maxAgeMs?: number; now?: () => number; sync?: (admin: SupabaseClient) => Promise<AccountTypesSync>; canSync?: () => boolean } = {},
): Promise<{ types: AccountType[]; as_of: string | null; synced: boolean }> {
  const now = opts.now ?? Date.now;
  const maxAge = opts.maxAgeMs ?? ACCOUNT_TYPES_MAX_AGE_MS;
  const got = await storedAccountTypes(admin);
  const age = got.as_of ? now() - Date.parse(got.as_of) : Infinity;
  if (age <= maxAge || !(opts.canSync ?? (() => agencyConfigured()))()) return { ...got, synced: false };
  try {
    // the in-flight promise is set before any await, so a second caller always joins the first
    G.__rsAccountTypesSync ??= (async () => ((await busyElsewhere(admin, now())) ? null : (opts.sync ?? ((a) => syncAccountTypes(a)))(admin)))().finally(() => {
      G.__rsAccountTypesSync = null;
    });
    if (!(await G.__rsAccountTypesSync)) return { ...got, synced: false };
    return { ...(await storedAccountTypes(admin)), synced: true };
  } catch (e) {
    console.warn(`account types: the refresh failed (${e instanceof Error ? e.message : String(e)}) — the table as it is`);
    return { ...got, synced: false };
  }
}

// ── the profiles' tags ───────────────────────────────────────────────────────────────────────────────────────────────

/** A profile's account types as the Profiles cards show them: every type whose account list holds it (network + handle —
 *  the table, ≤ 10 minutes old, so a rename or a delete shows here as fast as in the section) ∪ the ones /profiles named
 *  (`own`) that the table still has, by the table's name. An empty table → `own` as sent. In the list's order. Pure. */
export function profileTypesOf(p: { handle: string; network: string; account_types?: { id: string; name: string }[] }, types: readonly AccountType[]): { id: string; name: string }[] | undefined {
  if (!types.length) return p.account_types;
  const h = p.handle.toLowerCase();
  const own = new Set((p.account_types ?? []).map((r) => r.id));
  const out = types.filter((t) => own.has(t.id) || t.profiles.some((x) => x.network === p.network && x.handle.toLowerCase() === h)).map((t) => ({ id: t.id, name: t.name }));
  return out.length || p.account_types ? out : undefined;
}
