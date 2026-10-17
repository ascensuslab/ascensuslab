// Trending — the agency feed STORED at Realstagram: the writer (T1, 2026-10-14; BRIEF §2; supabase/phase-az-trending-store.sql;
// docs/TRENDING.md "Stored (T1)"). SERVER-ONLY.
// Daniel, 2026-10-14: "we should automatically store them once they arrive". One shared row per agency item (the feed is
// agency-wide — never a copy per user), written by the webhook (/api/trending/webhook) and the walks (reconcile.ts);
// the copies are made behind it by the Trigger.dev task trending-copy (storeCopy.ts). Every agency row is read with
// shape.ts first (the one reader); this file only maps the read item to columns and decides what changes.
//
// The rules (pure — planItem / planHighlight, the store golden runs them):
//   • newer-or-equal wins: a write whose agency_updated_at is OLDER than the row's only bumps seen_at (an old webhook
//     never overwrites a newer reconcile; the same id read from /profiles/{h}/reels after /trending — the library's
//     copy is older — leaves the trend in place). An equal stamp with nothing changed is a "seen" too.
//   • copy_status: unchanged media[].url → it stays what it was (done stays done); changed → pending (attempts 0 —
//     the copier puts the new files under NEW key indexes, the old keys stay: originals are sacred); no readable file
//     (`media: []`) or an unavailable_reason → skipped.
//   • profile_handle is kept once known: a profile reel re-posted on Telegram (source flips to telegram, profile null)
//     stays in its library (docs/TRENDING.md "The source rule" — the agency answers it from both endpoints).
//   • any read that returns an item clears deleted_at (the agency listing it is the truth); markDeleted sets it (the row
//     and its files stay).
// Writes under races: an existing row is updated conditionally (`agency_updated_at <= mine`), a new one inserted with
// ON CONFLICT DO NOTHING — two writers never put an older version over a newer one.
// enqueueCopies → tasks.trigger("trending-copy", …) in chunks of 25 through the app's one trigger wrapper
// (workflows/worker.ts triggerTask), idempotencyKey = a hash of the chunk + the hour: the same ids twice in an hour = one
// task. Never throws; with no TRIGGER_SECRET_KEY here (a dev box) it queues nothing and says so — the daily walk queues
// every pending trend copy anyway.
// Copies on demand (CP1, 2026-10-17 — docs/TRENDING.md "Copies on demand (CP1)"; supabase/phase-bf-copies-on-demand.sql):
// the agency pushed ≈ 48 000 library items on 10-16 and one trending-copy run per item burned Trigger.dev's credit. Now
//   • eager: a trend (source <> 'profile'), a highlight, an avatar — copy_status `pending`, queued by the webhook (trends
//     only) and the walk;
//   • on demand: a library item (source = 'profile') is written `lazy` (dueStatus) and copied when it is displayed in a
//     library page, read by id (selected / sent / Do manually / the MCP — stored.ts) or used by the Copy sheet's run
//     (copyRun.ts → storeCopy.copyStoredNow): askCopies flips lazy → pending and queues it. Before phase-bf is applied the
//     database refuses `lazy` (the check) — the writer then writes `pending` (once per process, one log line) and every
//     reader treats a pending LIBRARY row as lazy (copyDemand; the walk never queues one).
//   • a cap: enqueueCopies asks for at most COPY_DAILY_CAP trending-copy runs per UTC day (phase-bf's
//     trending_copy_reserve counts them in trending_sync, one `copy_cap` row the day it is hit; without the function, this
//     process counts alone). Past it: nothing queued, one log line — the rows stay pending / lazy for the next ask.

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readItemExtras, readProfile } from "@/lib/trending/shape";
import type { TrendingHighlight, TrendingHighlightMedia, TrendingItem, TrendingMedia, TrendingProfile } from "@/lib/trending/types";
import { triggerTask } from "@/lib/workflows/worker";

export const STORE_MIGRATION = "run supabase/phase-az-trending-store.sql";
export const COPY_TASK_ID = "trending-copy";
export const RECONCILE_TASK_ID = "trending-reconcile";
/** ids per copy task (BRIEF §2) */
export const COPY_CHUNK = 25;
/** a failed copy is tried again until it has failed this often (BRIEF §4) */
export const MAX_COPY_ATTEMPTS = 3;

/** at most this many trending-copy runs are asked for per UTC day (CP1 — the 10-16 burst asked 23 874): past it,
 *  enqueueCopies queues nothing more that day, logs it, and phase-bf writes one trending_sync `copy_cap` row */
export const COPY_DAILY_CAP = 2000;

/** `lazy` (CP1, phase-bf): a library item whose copy waits until it is displayed / used */
export type CopyStatus = "pending" | "done" | "failed" | "skipped" | "lazy";
export type CopyKind = "items" | "highlights" | "avatars";
/** what trending-copy takes: item ids, highlight ids, and profiles as "network:handle" (≤ 25 in all) */
export type CopyPayload = { ids?: string[]; highlights?: string[]; avatars?: string[] };

/** one of OUR copies, per media position (`n` = the key's index, `src` = the agency URL it was copied from) */
export type StoredFile = { n: number; key: string; url: string; poster_url: string | null; bytes: number | null; content_type: string; src: string };

/** where a row was read: the context for what the item itself leaves out (no `source` → a trend from /trending, a
 *  library's from its profile) */
export type ReadContext = { source?: "telegram" | "profile"; handle?: string };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
export const dbError = (e: { code?: string | null; message: string }, what: string): Error =>
  new Error(MISSING.has(e.code ?? "") ? `trending store: ${STORE_MIGRATION}` : `trending store ${what}: ${e.message}`);

// ── the items: the mapping (pure) ────────────────────────────────────────────────────────────────────────────────────

/** the columns the writer reads back to decide (planItem's `prev`) */
export const ITEM_STATE_COLS =
  "id, agency_updated_at, media, copy_status, copy_attempts, profile_handle, source, status, models, models_done, tags, caption, unavailable_reason, profile_models, deleted_at";
export type ItemState = {
  id: string;
  agency_updated_at: string;
  media: TrendingMedia[];
  copy_status: CopyStatus;
  copy_attempts: number;
  profile_handle: string | null;
  source: string;
  status: string;
  models: string[];
  models_done: string[];
  tags: string[];
  caption: string | null;
  unavailable_reason: string | null;
  profile_models: string[] | null;
  deleted_at: string | null;
};

/** the read item → its columns (the copy fields and the stamps of our own come from planItem) */
export function itemColumns(item: TrendingItem, raw: unknown, ctx: ReadContext = {}) {
  const extras = readItemExtras(raw);
  return {
    id: item.id,
    type: item.type,
    network: item.network,
    country: item.country,
    source: item.source ?? ctx.source ?? "telegram",
    status: item.status,
    profile_handle: item.profile?.handle ?? ctx.handle ?? null,
    author_handle: item.author_handle,
    original_url: item.original_url,
    caption: item.caption,
    notes: extras.notes,
    tags: item.tags,
    models: item.models,
    models_done: item.models_done,
    profile_models: item.profile_models ?? null,
    added_by: item.added_by.id,
    unavailable_reason: extras.unavailable_reason,
    agency_created_at: item.created_at,
    agency_updated_at: item.updated_at,
    media: item.media,
    media_count: item.media.length,
    raw: raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {},
  };
}
export type ItemColumns = ReturnType<typeof itemColumns>;

export const mediaUrls = (media: readonly Pick<TrendingMedia, "url">[] | null | undefined): string[] => (Array.isArray(media) ? media.map((m) => m?.url ?? "") : []);
const sameList = (a: readonly unknown[] | null | undefined, b: readonly unknown[] | null | undefined): boolean => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

/** what the copier has to do for these columns: nothing to copy → skipped */
const skipsCopy = (c: Pick<ItemColumns, "media_count" | "unavailable_reason">): boolean => c.media_count === 0 || !!c.unavailable_reason;

// ── CP1: which copies are eager, which wait (pure — the store golden runs them) ──────────────────────────────────────

/** the status a copy that has to be made gets: a trend's is copied now (pending), a library item's waits to be asked
 *  for (lazy) */
export const dueStatus = (source: string): CopyStatus => (source === "profile" ? "lazy" : "pending");

/** phase-bf's backfill, row by row: a waiting LIBRARY row (pending) → lazy; anything else as it is */
export const backfillStatus = (r: { source: string; copy_status: CopyStatus }): CopyStatus => (r.source === "profile" && r.copy_status === "pending" ? "lazy" : r.copy_status);

/** a copy an ASK should queue (a library page displayed, an item read by id or used): a lazy row, or a library row that
 *  is pending (before phase-bf every waiting library row is pending — read as lazy) or failed with attempts left. A
 *  trend's copy is the eager path's (the webhook + the walk) — never asked for here. */
export const copyDemand = (r: { source: string; copy_status: CopyStatus | string; copy_attempts?: number | null }): boolean =>
  r.copy_status === "lazy" ||
  (r.source === "profile" && (r.copy_status === "pending" || (r.copy_status === "failed" && (r.copy_attempts ?? 0) < MAX_COPY_ATTEMPTS)));

export type ItemPlan =
  | { kind: "insert"; row: ItemColumns & { copy_status: CopyStatus; copy_attempts: number; first_seen_at: string; seen_at: string; deleted_at: null } }
  | { kind: "update"; row: ItemColumns & { copy_status: CopyStatus; copy_attempts?: number; copy_error?: null; seen_at: string; deleted_at: null }; mediaChanged: boolean }
  /** older or the same version: only seen_at (+ deleted_at cleared, + profile_handle when this read is the first to know it) */
  | { kind: "seen"; older: boolean; profile_handle?: string };

/** Decide one write (see the header). Pure. */
export function planItem(prev: ItemState | null, item: TrendingItem, raw: unknown, ctx: ReadContext, nowIso: string): ItemPlan {
  const cols = itemColumns(item, raw, ctx);
  if (!prev) {
    return { kind: "insert", row: { ...cols, copy_status: skipsCopy(cols) ? "skipped" : dueStatus(cols.source), copy_attempts: 0, first_seen_at: nowIso, seen_at: nowIso, deleted_at: null } };
  }
  const mine = Date.parse(cols.agency_updated_at);
  const theirs = Date.parse(prev.agency_updated_at);
  const handle = cols.profile_handle && !prev.profile_handle ? { profile_handle: cols.profile_handle } : {};
  if (Number.isFinite(theirs) && mine < theirs) return { kind: "seen", older: true, ...handle };
  const mediaChanged = !sameList(mediaUrls(prev.media), mediaUrls(cols.media));
  const same =
    mine === theirs &&
    !mediaChanged &&
    prev.source === cols.source &&
    prev.status === cols.status &&
    prev.caption === cols.caption &&
    (prev.unavailable_reason ?? null) === cols.unavailable_reason &&
    sameList(prev.models, cols.models) &&
    sameList(prev.models_done, cols.models_done) &&
    sameList(prev.tags, cols.tags) &&
    sameList(prev.profile_models, cols.profile_models) &&
    (!cols.profile_handle || cols.profile_handle === prev.profile_handle);
  if (same) return { kind: "seen", older: false, ...handle };
  const row = { ...cols, profile_handle: cols.profile_handle ?? prev.profile_handle, seen_at: nowIso, deleted_at: null as null };
  if (skipsCopy(cols)) return { kind: "update", row: { ...row, copy_status: "skipped" }, mediaChanged };
  if (mediaChanged) return { kind: "update", row: { ...row, copy_status: dueStatus(cols.source), copy_attempts: 0, copy_error: null }, mediaChanged };
  // the same files: the copy stands as it was (a skipped row whose files came back is due again — a trend's now, a
  // library item's when asked; a lazy library item that became a trend is copied now)
  const status: CopyStatus =
    prev.copy_status === "skipped" ? dueStatus(cols.source) : prev.copy_status === "lazy" && cols.source !== "profile" ? "pending" : prev.copy_status;
  return { kind: "update", row: { ...row, copy_status: status }, mediaChanged };
}

/** the copy status a plan leaves the row in (null = untouched) */
export const plannedCopyStatus = (p: ItemPlan): CopyStatus | null => (p.kind === "seen" ? null : p.row.copy_status);

// ── the items: the writes ────────────────────────────────────────────────────────────────────────────────────────────

export type UpsertCounts = {
  /** rows read in this call */
  seen: number;
  new: number;
  changed: number;
  /** read and already known as is (seen only — older or the same version) */
  unchanged: number;
  /** ids whose copy is pending after this write */
  pending: string[];
};

const chunks = <T,>(list: readonly T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
};

/** phase-bf not applied yet: the database's check refuses `lazy` — learnt on the first refusal, once per process */
let lazyRefused = false;
type DbAnswer = { error: { code?: string | null; message: string } | null };
/** a write of rows that may carry copy_status `lazy`: before phase-bf (the check refuses it — 23514) the same rows are
 *  written `pending` instead, and every later write of this process too. A pending LIBRARY row is read as lazy
 *  everywhere (copyDemand; the walk never queues one), so nothing is copied that was not asked for. */
async function lazyTolerant(rows: Obj[], write: (rows: Obj[]) => PromiseLike<DbAnswer>): Promise<DbAnswer> {
  const asPending = (list: Obj[]) => list.map((r) => (r.copy_status === "lazy" ? { ...r, copy_status: "pending" } : r));
  if (lazyRefused) return write(asPending(rows));
  const first = await write(rows);
  if (!first.error || first.error.code !== "23514" || !/copy_status/.test(first.error.message) || !rows.some((r) => r.copy_status === "lazy")) return first;
  lazyRefused = true;
  console.info("trending store: the database refuses copy_status 'lazy' (run supabase/phase-bf-copies-on-demand.sql) — library rows are written 'pending' and read as lazy until then");
  return write(asPending(rows));
}

/** Several read items at once (a walk's page). → the counts. Throws on a database error (the walk records it). */
export async function upsertItems(admin: SupabaseClient, entries: { item: TrendingItem; raw: unknown }[], ctx: ReadContext = {}, nowIso = new Date().toISOString()): Promise<UpsertCounts> {
  // one entry per id — the newest (a page never repeats an id; a caller's list might)
  const byId = new Map<string, { item: TrendingItem; raw: unknown }>();
  for (const e of entries) {
    const had = byId.get(e.item.id);
    if (!had || Date.parse(e.item.updated_at) >= Date.parse(had.item.updated_at)) byId.set(e.item.id, e);
  }
  const list = [...byId.values()];
  const out: UpsertCounts = { seen: list.length, new: 0, changed: 0, unchanged: 0, pending: [] };
  if (!list.length) return out;
  const prev = new Map<string, ItemState>();
  for (const ids of chunks(list.map((e) => e.item.id), 200)) {
    const { data, error } = await admin.from("trending_items").select(ITEM_STATE_COLS).in("id", ids);
    if (error) throw dbError(error, "read");
    for (const r of (data ?? []) as ItemState[]) prev.set(r.id, r);
  }
  const inserts: Obj[] = [];
  const updates: { id: string; at: string; row: Obj }[] = [];
  const seenIds: string[] = [];
  const handles: { id: string; handle: string }[] = [];
  for (const { item, raw } of list) {
    const p = planItem(prev.get(item.id) ?? null, item, raw, ctx, nowIso);
    if (p.kind === "insert") {
      inserts.push(p.row);
      out.new++;
    } else if (p.kind === "update") {
      updates.push({ id: item.id, at: p.row.agency_updated_at, row: p.row });
      out.changed++;
    } else {
      out.unchanged++;
      if (p.profile_handle) handles.push({ id: item.id, handle: p.profile_handle });
      else seenIds.push(item.id);
    }
    if (plannedCopyStatus(p) === "pending") out.pending.push(item.id);
  }
  for (const rows of chunks(inserts, 200)) {
    const { error } = await lazyTolerant(rows, (r) => admin.from("trending_items").upsert(r, { onConflict: "id", ignoreDuplicates: true }));
    if (error) throw dbError(error, "insert");
  }
  for (const u of updates) {
    // conditional: a newer version written meanwhile (another writer) is never overwritten
    const { error } = await lazyTolerant([u.row], ([r]) => admin.from("trending_items").update(r).eq("id", u.id).lte("agency_updated_at", u.at));
    if (error) throw dbError(error, "update");
  }
  for (const h of handles) {
    const { error } = await admin.from("trending_items").update({ seen_at: nowIso, deleted_at: null, profile_handle: h.handle }).eq("id", h.id);
    if (error) throw dbError(error, "seen");
  }
  for (const ids of chunks(seenIds, 200)) {
    const { error } = await admin.from("trending_items").update({ seen_at: nowIso, deleted_at: null }).in("id", ids);
    if (error) throw dbError(error, "seen");
  }
  return out;
}

/** One read item (the webhook's). → what happened and whether its copy is pending now. */
export async function upsertItem(admin: SupabaseClient, item: TrendingItem, raw: unknown, ctx: ReadContext = {}): Promise<{ action: "new" | "changed" | "unchanged"; pending: boolean }> {
  const c = await upsertItems(admin, [{ item, raw }], ctx);
  return { action: c.new ? "new" : c.changed ? "changed" : "unchanged", pending: c.pending.includes(item.id) };
}

/** item.deleted (or nothing else — a full walk marks in bulk, reconcile.ts): the row and its files stay, hidden. → whether a row was marked */
export async function markDeleted(admin: SupabaseClient, id: string, nowIso = new Date().toISOString()): Promise<boolean> {
  const { data, error } = await admin.from("trending_items").update({ deleted_at: nowIso }).eq("id", id).is("deleted_at", null).select("id");
  if (error) throw dbError(error, "delete");
  return !!data?.length;
}

// ── the profiles ─────────────────────────────────────────────────────────────────────────────────────────────────────

const stamp = (v: unknown): string | null => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);

/** the read profile → its columns (raw = the agency's row; the avatar copy is reset when the agency's avatar moved) */
export function profileColumns(p: TrendingProfile, raw: unknown) {
  const o = obj(raw);
  return {
    handle: p.handle,
    network: p.network,
    name: p.name,
    avatar_url: p.avatar_url,
    country: p.country,
    reel_count: p.reel_count,
    post_count: p.post_count,
    last_check_at: p.last_check_at,
    status: p.status,
    models: p.models ?? null,
    // AT1 (phase-bd): [{ id, name }] as /profiles sends; null = the answer did not carry it
    account_types: p.account_types ?? null,
    models_updated_at: stamp(o.models_updated_at),
    agency_updated_at: stamp(o.updated_at),
    raw: o,
  };
}

const PROFILE_STATE_COLS = "handle, network, avatar_url, avatar_key, raw, position";
type ProfileState = { handle: string; network: string; avatar_url: string | null; avatar_key: string | null; raw: Obj; position: number };

/** The /api/v1/profiles walk: every profile listed (position = its place), removed_at for one no longer listed (only
 *  when the answer listed any — an empty answer is not trusted to remove 51 profiles). → how many are new. */
export async function upsertProfiles(admin: SupabaseClient, listed: { profile: TrendingProfile; raw: unknown }[], nowIso = new Date().toISOString()): Promise<{ new: number; removed: number }> {
  const { data, error } = await admin.from("trending_profiles").select(PROFILE_STATE_COLS);
  if (error) throw dbError(error, "profiles read");
  const prev = new Map(((data ?? []) as ProfileState[]).map((r) => [`${r.network}:${r.handle}`, r]));
  const rows = listed.map(({ profile, raw }, i) => {
    const had = prev.get(`${profile.network}:${profile.handle}`);
    const cols = profileColumns(profile, raw);
    return { ...cols, position: i, seen_at: nowIso, removed_at: null, ...(had && had.avatar_url !== cols.avatar_url ? { avatar_key: null } : {}) };
  });
  // two upserts: rows that reset the avatar copy carry the column, the rest leave it alone
  const withKey = rows.filter((r) => "avatar_key" in r);
  const rest = rows.filter((r) => !("avatar_key" in r));
  for (const part of [withKey, rest]) {
    if (!part.length) continue;
    const { error: e } = await admin.from("trending_profiles").upsert(part, { onConflict: "handle,network" });
    if (e) throw dbError(e, "profiles write");
  }
  const listedKeys = new Set(rows.map((r) => `${r.network}:${r.handle}`));
  let removed = 0;
  if (rows.length) {
    for (const r of prev.values()) {
      if (listedKeys.has(`${r.network}:${r.handle}`)) continue;
      const { data: d, error: e } = await admin.from("trending_profiles").update({ removed_at: nowIso }).eq("handle", r.handle).eq("network", r.network).is("removed_at", null).select("handle");
      if (e) throw dbError(e, "profiles remove");
      removed += d?.length ?? 0;
    }
  }
  return { new: rows.filter((r) => !prev.has(`${r.network}:${r.handle}`)).length, removed };
}

/** profile.updated (the webhook — E4: { handle, network, models, … }, maybe not every field): merged over the stored
 *  agency row, read with shape.readProfile, written. A profile new to us is added (its library comes with the next
 *  walk — never walked inside the webhook). → null when the body is not a readable profile. */
export async function upsertProfile(admin: SupabaseClient, raw: unknown, nowIso = new Date().toISOString()): Promise<{ created: boolean; profile: TrendingProfile } | null> {
  const o = obj(raw);
  const handle = String(o.handle ?? "").trim().replace(/^@/, "");
  const network = typeof o.network === "string" ? o.network.trim().toLowerCase() : "";
  let q = admin.from("trending_profiles").select(PROFILE_STATE_COLS).eq("handle", handle);
  if (network) q = q.eq("network", network);
  const { data, error } = await q.order("position", { ascending: true }).limit(1);
  if (error) throw dbError(error, "profile read");
  const had = ((data ?? []) as ProfileState[])[0] ?? null;
  const merged = { ...(had?.raw ?? {}), ...o };
  const p = readProfile(merged);
  if (!p) return null;
  const cols = profileColumns(p, merged);
  const row = { ...cols, seen_at: nowIso, removed_at: null, ...(had ? {} : { position: 9999, first_seen_at: nowIso }), ...(had && had.avatar_url !== cols.avatar_url ? { avatar_key: null } : {}) };
  const { error: e } = await admin.from("trending_profiles").upsert(row, { onConflict: "handle,network" });
  if (e) throw dbError(e, "profile write");
  return { created: !had, profile: p };
}

// ── the highlights ───────────────────────────────────────────────────────────────────────────────────────────────────

export type HighlightState = { id: string; handle: string; network: string; media: TrendingHighlightMedia[]; cover_url: string | null; scraped_at: string | null; copy_status: CopyStatus; copy_attempts: number; removed_at: string | null };
const HL_STATE_COLS = "id, handle, network, media, cover_url, scraped_at, copy_status, copy_attempts, removed_at";

/** One highlight's row (pure): a re-scrape (the files moved) → pending, attempts 0; the same files → the copy stands. */
export function planHighlight(prev: HighlightState | null, h: TrendingHighlight, p: { handle: string; network: string }, position: number, nowIso: string) {
  const cols = {
    id: h.id,
    handle: p.handle,
    network: p.network,
    title: h.title,
    cover_url: h.cover_url,
    original_url: h.original_url,
    scraped_at: h.scraped_at || null,
    scraped_by: h.scraped_by,
    media: h.media,
    position,
    seen_at: nowIso,
    removed_at: null,
  };
  if (!prev) return { ...cols, first_seen_at: nowIso, copy_status: "pending" as CopyStatus, copy_attempts: 0 };
  const moved = !sameList(mediaUrls(prev.media), mediaUrls(h.media));
  return {
    ...cols,
    ...(prev.cover_url !== h.cover_url ? { cover_key: null } : {}),
    ...(moved ? { copy_status: "pending" as CopyStatus, copy_attempts: 0, copy_error: null } : { copy_status: prev.copy_status }),
  };
}

/** A profile's highlights as the agency answered them (all at once — no cursor): each written, the ones gone from the
 *  answer get removed_at. → the counts and the ids whose copy is pending. */
export async function upsertHighlights(
  admin: SupabaseClient,
  profile: { handle: string; network: string },
  highlights: TrendingHighlight[],
  nowIso = new Date().toISOString(),
): Promise<{ new: number; changed: number; removed: number; pending: string[] }> {
  const { data, error } = await admin.from("trending_highlights").select(HL_STATE_COLS).eq("handle", profile.handle).eq("network", profile.network);
  if (error) throw dbError(error, "highlights read");
  const prev = new Map(((data ?? []) as HighlightState[]).map((r) => [r.id, r]));
  // ids already stored under another profile are read too (an id is unique; the agency would not move one, but a row must not be duplicated)
  const others = highlights.map((h) => h.id).filter((id) => !prev.has(id));
  if (others.length) {
    const { data: d, error: e } = await admin.from("trending_highlights").select(HL_STATE_COLS).in("id", others);
    if (e) throw dbError(e, "highlights read");
    for (const r of (d ?? []) as HighlightState[]) prev.set(r.id, r);
  }
  const out = { new: 0, changed: 0, removed: 0, pending: [] as string[] };
  const rows = highlights.map((h, i) => {
    const had = prev.get(h.id) ?? null;
    const row = planHighlight(had, h, profile, i, nowIso);
    if (!had) out.new++;
    else if (!sameList(mediaUrls(had.media), mediaUrls(h.media))) out.changed++;
    if (row.copy_status === "pending" || (row.copy_status === "failed" && (had?.copy_attempts ?? 0) < MAX_COPY_ATTEMPTS)) out.pending.push(h.id);
    return row;
  });
  // rows that reset cover_key / the copy fields carry those columns; PostgREST wants one shape per upsert
  const shapes = new Map<string, Obj[]>();
  for (const r of rows) {
    const k = Object.keys(r).sort().join(",");
    shapes.set(k, [...(shapes.get(k) ?? []), r]);
  }
  for (const part of shapes.values()) {
    const { error: e } = await admin.from("trending_highlights").upsert(part, { onConflict: "id" });
    if (e) throw dbError(e, "highlights write");
  }
  const listed = new Set(highlights.map((h) => h.id));
  for (const r of prev.values()) {
    if (listed.has(r.id) || r.removed_at || r.handle !== profile.handle) continue;
    const { error: e } = await admin.from("trending_highlights").update({ removed_at: nowIso }).eq("id", r.id);
    if (e) throw dbError(e, "highlights remove");
    out.removed++;
  }
  return out;
}

// ── the copies' queue ────────────────────────────────────────────────────────────────────────────────────────────────

/** what a reservation of trending-copy runs answered: how many of the wanted were granted, today's total after it, and
 *  whether this call was the one that hit the cap first today */
export type Reservation = { granted: number; used: number; cap_hit_now: boolean };

type StoreDeps = {
  trigger: (taskId: string, payload: unknown, options: Record<string, unknown>) => Promise<{ id: string }>;
  canTrigger: () => boolean;
  now: () => number;
  /** reserve `want` runs of today's `cap` (phase-bf's trending_copy_reserve; this process's own count without it) */
  reserve: (admin: SupabaseClient | null, want: number, cap: number) => Promise<Reservation>;
  log: (line: string) => void;
};
let override: Partial<StoreDeps> | null = null;
/** The golden: a fake trigger / clock / reservation. null = the real ones. */
export function setStoreDeps(d: Partial<StoreDeps> | null): void {
  override = d;
}
const deps = (): StoreDeps => ({
  trigger: triggerTask,
  canTrigger: () => !!process.env.TRIGGER_SECRET_KEY,
  now: () => Date.now(),
  reserve: reserveRuns,
  log: (l) => console.info(l),
  ...(override ?? {}),
});

/** the idempotency key of one chunk: its kind, a hash of its ids (sorted) and the hour — the same ids twice in an hour =
 *  one task (Trigger.dev answers the first one) */
export function copyKey(kind: CopyKind, ids: readonly string[], nowMs: number): string {
  const h = createHash("sha1").update([...ids].sort().join("\n")).digest("hex").slice(0, 20);
  return `trending-copy:${kind}:${h}:${Math.floor(nowMs / 3_600_000)}`;
}

/** how many runs of `want` fit under the cap with `used` already asked today (pure) */
export const grantOf = (used: number, want: number, cap: number): number => Math.max(0, Math.min(want, cap - used));

/** this process's own count per UTC day — the fallback when phase-bf's function is not there / the database failed */
const local = { day: "", used: 0, capped: false };
/** the local count (pure in its state: the golden drives it with a clock) */
export function reserveLocal(want: number, cap: number, nowMs: number): Reservation {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  if (local.day !== day) Object.assign(local, { day, used: 0, capped: false });
  const granted = grantOf(local.used, want, cap);
  local.used += granted;
  const first = granted < want && !local.capped;
  if (granted < want) local.capped = true;
  return { granted, used: local.used, cap_hit_now: first };
}
/** the golden: a fresh local count */
export const resetLocalReservations = (): void => void Object.assign(local, { day: "", used: 0, capped: false });

const NO_FUNCTION = new Set(["PGRST202", "42883"]);
let reserveMissing = false;
/** phase-bf's atomic counter (trending_sync kind `copies`, one row per UTC day; the `copy_cap` row on the first refusal);
 *  without the function / with no client / on a database error → this process's own count (one log line). */
async function reserveRuns(admin: SupabaseClient | null, want: number, cap: number): Promise<Reservation> {
  if (admin && !reserveMissing) {
    try {
      const { data, error } = await admin.rpc("trending_copy_reserve", { p_want: want, p_cap: cap });
      if (!error && data && typeof data === "object") {
        const o = data as Obj;
        return { granted: Number(o.granted) || 0, used: Number(o.used) || 0, cap_hit_now: o.cap_hit_now === true };
      }
      if (error && NO_FUNCTION.has(error.code ?? "")) {
        reserveMissing = true;
        console.info("trending store: no trending_copy_reserve (run supabase/phase-bf-copies-on-demand.sql) — the daily copy cap is counted per process until then");
      } else console.warn(`trending store: the copy cap's counter failed (${error?.message ?? "no answer"}) — counted in this process`);
    } catch (e) {
      console.warn(`trending store: the copy cap's counter failed (${e instanceof Error ? e.message : String(e)}) — counted in this process`);
    }
  }
  return reserveLocal(want, cap, Date.now());
}

let warned = false;
/** Queue the copies of these ids (items by default) — trending-copy tasks of ≤ 25 ids (⌈n / 25⌉ runs), under the daily
 *  cap (COPY_DAILY_CAP runs per UTC day, reserved before the first trigger: the chunks past it are not asked for, one
 *  log line says so). → how many tasks were asked for. Never throws (a failed trigger is logged; the daily walk queues
 *  every pending TREND copy again, the next view asks a library item's again). `admin` = the counter's client (null →
 *  this process counts alone). */
export async function enqueueCopies(admin: SupabaseClient | null, ids: readonly string[], kind: CopyKind = "items"): Promise<number> {
  const d = deps();
  const list = [...new Set(ids.filter((s) => typeof s === "string" && s.length > 0))];
  if (!list.length) return 0;
  if (!d.canTrigger()) {
    if (!warned) console.info(`trending store: no TRIGGER_SECRET_KEY here — ${list.length} ${kind} copies left pending (the daily walk queues them)`);
    warned = true;
    return 0;
  }
  const parts = chunks(list, COPY_CHUNK);
  const r = await d.reserve(admin, parts.length, COPY_DAILY_CAP).catch((): Reservation => reserveLocal(parts.length, COPY_DAILY_CAP, d.now()));
  if (r.granted < parts.length) {
    const left = parts.slice(r.granted).reduce((n, p) => n + p.length, 0);
    d.log(
      `trending store: the daily copy cap is reached (${COPY_DAILY_CAP} trending-copy runs per UTC day, ${r.used} asked today) — ` +
        `${parts.length - r.granted} of ${parts.length} ${kind} tasks not queued, ${left} copies wait for the next ask` +
        (r.cap_hit_now ? " (recorded in trending_sync as copy_cap)" : ""),
    );
  }
  let asked = 0;
  for (const part of parts.slice(0, r.granted)) {
    const payload: CopyPayload = kind === "items" ? { ids: part } : kind === "highlights" ? { highlights: part } : { avatars: part };
    try {
      await d.trigger(COPY_TASK_ID, payload, { idempotencyKey: copyKey(kind, part, d.now()), idempotencyKeyTTL: "1h", tags: ["trending-copy"] });
      asked++;
    } catch (e) {
      console.error(`trending store: queueing ${part.length} ${kind} copies failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return asked;
}

// ── CP1: the ask (a library page displayed, an item read by id, the MCP) ────────────────────────────────────────────

/** an id asked for by this process is not asked again within this long (Trigger.dev's idempotency key is per chunk +
 *  hour; this saves the reads and the runs a re-displayed page would otherwise ask for) */
export const ASK_MEMO_MS = 3_600_000;
const askedAt = new Map<string, number>();
/** the golden: forget what was asked */
export const resetAskMemo = (): void => askedAt.clear();

/** Copies ON DEMAND: of these item ids, the ones whose copy waits (copyDemand — lazy, or a library row pending / failed
 *  with attempts left) are flipped lazy → pending and queued through enqueueCopies (its chunks, its cap). An id this
 *  process asked for within ASK_MEMO_MS is left out. Re-reads the rows first (a row copied meanwhile — the Copy sheet's
 *  inline copy — is not queued). → how many ids were queued. Never throws (one log line). */
export async function askCopies(admin: SupabaseClient, ids: readonly string[]): Promise<number> {
  const d = deps();
  try {
    const now = d.now();
    if (askedAt.size > 20_000) for (const [id, at] of askedAt) if (now - at >= ASK_MEMO_MS) askedAt.delete(id);
    const fresh = [...new Set(ids)].filter((id) => typeof id === "string" && id && !(now - (askedAt.get(id) ?? -Infinity) < ASK_MEMO_MS));
    if (!fresh.length) return 0;
    const rows: { id: string; source: string; copy_status: CopyStatus; copy_attempts: number }[] = [];
    for (const part of chunks(fresh, 200)) {
      const { data, error } = await admin.from("trending_items").select("id, source, copy_status, copy_attempts").in("id", part).is("deleted_at", null).gt("media_count", 0);
      if (error) throw dbError(error, "ask read");
      rows.push(...((data ?? []) as typeof rows));
    }
    const want = rows.filter(copyDemand).map((r) => r.id);
    if (!want.length) return 0;
    const lazy = rows.filter((r) => r.copy_status === "lazy").map((r) => r.id);
    for (const part of chunks(lazy, 200)) {
      const { error } = await admin.from("trending_items").update({ copy_status: "pending" }).in("id", part).eq("copy_status", "lazy");
      if (error) throw dbError(error, "ask write");
    }
    for (const id of want) askedAt.set(id, now);
    const tasks = await enqueueCopies(admin, want, "items");
    d.log(`trending store: ${want.length} library copies asked for (${lazy.length} lazy → pending), ${tasks} copy tasks`);
    return tasks ? want.length : 0;
  } catch (e) {
    console.warn(`trending store: the copies were not asked for (${e instanceof Error ? e.message : String(e)})`);
    return 0;
  }
}
