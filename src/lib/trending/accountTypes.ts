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

import type { SupabaseClient } from "@supabase/supabase-js";
import { agencyConfigured, agencyGet } from "@/lib/trending/agency";
import { HANDLE_RE, NETWORK_RE } from "@/lib/trending/shape";
import type { AccountType, AccountTypeProfile } from "@/lib/trending/types";

export const ACCOUNT_TYPES_PATH = "/api/v1/account-types";
export const ACCOUNT_TYPES_TASK_ID = "trending-account-types";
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

/** one account type, or null with the reason (no uuid id) */
export function readAccountType(v: unknown, skip?: (s: { id: string; reason: string }) => void): AccountType | null {
  const o = obj(v);
  const id = str(o.id).trim().toLowerCase();
  if (!UUID_RE.test(id)) {
    skip?.({ id: id || "(no id)", reason: "no uuid id" });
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

export const ACCOUNT_TYPE_COLS = "id, name, country, position, models, notion_url, profiles, links, agency_created_at, agency_updated_at, seen_at";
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

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** the stamps as Postgres answers them ("…+00:00") and as the agency sends them ("…Z") compare as instants */
const sameStamp = (a: string | null, b: string | null): boolean => (a && b ? Date.parse(a) === Date.parse(b) : a === b);

export type AccountTypesPlan = {
  /** every listed type, its seen_at bumped (first_seen_at on a new one) */
  upserts: (ReturnType<typeof accountTypeColumns> & { seen_at: string; first_seen_at?: string })[];
  /** the stored ids the answer no longer carries — deleted (the spec) */
  deleteIds: string[];
  new: number;
  changed: number;
  unchanged: number;
};

/** The spec's rule, pure: upsert every listed type by id (a rename keeps its row), delete the stored ids a FULL answer no
 *  longer carries. `full: false` (no array in the answer) deletes nothing. */
export function planAccountTypes(prev: readonly AccountTypeRow[], read: Pick<ReadAccountTypes, "entries" | "full">, nowIso: string): AccountTypesPlan {
  const had = new Map(prev.map((r) => [r.id, r]));
  const listed = new Set(read.entries.map((e) => e.type.id));
  let n = 0;
  let changed = 0;
  let unchanged = 0;
  const upserts = read.entries.map(({ type, raw }) => {
    const cols = accountTypeColumns(type, raw);
    const p = had.get(type.id);
    if (!p) n++;
    else if (
      p.name === cols.name &&
      p.country === cols.country &&
      p.position === cols.position &&
      p.notion_url === cols.notion_url &&
      sameStamp(p.agency_updated_at, cols.agency_updated_at) &&
      same(p.models, cols.models) &&
      same(p.profiles, cols.profiles) &&
      same(p.links, cols.links)
    )
      unchanged++;
    else changed++;
    return { ...cols, seen_at: nowIso, ...(p ? {} : { first_seen_at: nowIso }) };
  });
  const deleteIds = read.full ? prev.filter((r) => !listed.has(r.id)).map((r) => r.id) : [];
  return { upserts, deleteIds, new: n, changed, unchanged };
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
  deleted: number;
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
  const res: AccountTypesSync = { syncId: null, seen: 0, new: 0, changed: 0, deleted: 0, skipped: 0, ms: 0, error: null };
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
    const { data: prev, error } = await admin.from("trending_account_types").select(ACCOUNT_TYPE_COLS);
    if (error) throw fail(error, "read");
    const nowIso = new Date(d.now()).toISOString();
    const plan = planAccountTypes((prev ?? []) as AccountTypeRow[], read, nowIso);
    // new rows carry first_seen_at, the others leave it alone — two upserts, like the profiles walk
    for (const part of [plan.upserts.filter((r) => "first_seen_at" in r), plan.upserts.filter((r) => !("first_seen_at" in r))]) {
      if (!part.length) continue;
      const { error: e } = await admin.from("trending_account_types").upsert(part, { onConflict: "id" });
      if (e) throw fail(e, "write");
    }
    if (plan.deleteIds.length) {
      const { error: e } = await admin.from("trending_account_types").delete().in("id", plan.deleteIds);
      if (e) throw fail(e, "delete");
    }
    Object.assign(res, { seen: read.entries.length, new: plan.new, changed: plan.changed, deleted: plan.deleteIds.length, skipped: read.skipped.length });
    await close({ cursor: { deleted: plan.deleteIds, skipped: read.skipped.length, synced_at: read.synced_at } });
    d.log(`account types: ${res.seen} listed · ${res.new} new · ${res.changed} changed · ${res.deleted} deleted · ${res.skipped} skipped (${res.ms} ms)`);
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
  const { data, error } = await admin.from("trending_account_types").select(ACCOUNT_TYPE_COLS).order("country", { ascending: true }).order("position", { ascending: true });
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
