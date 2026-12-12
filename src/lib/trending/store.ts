// The agency feed stored on our side: the writer. SERVER-ONLY. See docs/TRENDING.md.
// One shared row per agency item (the feed is agency-wide — never a copy per user), written by the webhook
// (/api/trending/webhook) and the walks (reconcile.ts); the copies are made behind it by the Trigger.dev task
// trending-copy (storeCopy.ts). Every agency row is read with shape.ts first; this file maps the read item to columns and
// decides what changes.
//
// The rules (pure — planItem / planHighlight, the store golden runs them):
//   • newer-or-equal wins: a write whose agency_updated_at is OLDER than the row's only bumps seen_at (an old webhook
//     never overwrites a newer reconcile; the same id read from /profiles/{h}/reels after /trending leaves the trend in
//     place). An equal stamp with nothing changed is a "seen" too.
//   • copy_status: unchanged media[].url → it stays what it was; changed → pending (attempts 0 — the copier puts the new
//     files under NEW key indexes, the old keys stay: originals are sacred); no readable file (`media: []`) or an
//     unavailable_reason → skipped.
//   • profile_handle is kept once known: a profile reel re-posted on Telegram (source flips to telegram, profile null)
//     stays in its library.
//   • any read that returns an item clears deleted_at (the agency listing it is the truth); markDeleted sets it (the row
//     and its files stay).
// Writes under races: an existing row is updated conditionally (`agency_updated_at <= mine`), a new one inserted with
// ON CONFLICT DO NOTHING — two writers never put an older version over a newer one. A forced write (the agency's current
// version) goes 100 rows a call (TR-7); the daily walk's incremental reads and the mirror's library refresh re-stamp an
// unchanged row's seen_at only when it is 7 to 14 days old (SeenStamp) — the resumable full walk stamps every row it lists.
// enqueueCopies → tasks.trigger("trending-copy", …) in chunks of 25 through workflows/worker.ts triggerTask,
// idempotencyKey = a hash of the chunk + the hour: the same ids twice in an hour = one task. Never throws; with no
// TRIGGER_SECRET_KEY (a dev box) it queues nothing and says so — the daily walk queues every pending trend copy anyway.
// Copies on demand (one run per library item would burn Trigger.dev credit):
//   • eager: a trend (source <> 'profile'), a highlight, an avatar — copy_status `pending`, queued by the webhook (trends
//     only) and the walk;
//   • on demand: a library item (source = 'profile') is written `lazy` (dueStatus) and copied when it is displayed in a
//     library page, read by id (selected / sent / Do manually / the MCP — stored.ts) or used by the Copy sheet's run
//     (copyRun.ts → storeCopy.copyStoredNow): askCopies flips lazy → pending and queues it. If the database refuses
//     `lazy` (phase-bf not applied) the writer writes `pending` and every reader treats a pending LIBRARY row as lazy.
//   • a cap: enqueueCopies asks for at most COPY_DAILY_CAP trending-copy runs per UTC day (trending_copy_reserve counts
//     them in trending_sync; without the function, this process counts alone). Past it: nothing queued, one log line.
// The mirror (mirror.ts):
//   • every item, profile, account type and model brief keeps the agency's `etag`. planItem: a CHANGED etag is a new
//     version (a first one alone is not — otherwise the first walk would rewrite every library item); `force` (the
//     mirror's refetch — "compare etags, never dates") skips the date order and takes any etag difference.
//   • profiles: planProfiles — the /profiles fields kept (readProfileExtras), the library marked dirty by libraryDirty,
//     an unlisted profile KEPT (KP1); removeProfiles (library items deleted_at, highlights removed_at) only for the
//     webhook's profile.deleted.
//   • KP1 (Adam, 2026-12-05 — content we collected never disappears from the gallery by itself): planItem MERGES a newer
//     version (media [] keeps the held media, a null stat keeps the held number, a non-object raw keeps the stored raw);
//     upsertHighlights keeps an unlisted highlight and a media-less re-scrape's media. Only item.deleted / profile.deleted
//     (a user's deletion in the CRM) hide.
//   • trending_model_briefs (planModelBriefs / writeModelBriefs, the webhook's upsertModelBrief / deleteModelBrief).
//   • if phase-bv's columns are missing, a write carrying them is refused (PGRST204 / 42703): sy1Write strips them and
//     writes again, sy1Read reads without them — once per process, one log line.

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readEtag, readItemExtras, readModelBrief, readProfile, readProfileExtras, sameStats } from "@/lib/trending/shape";
import type { ModelBrief, TrendingHighlight, TrendingHighlightMedia, TrendingItem, TrendingMedia, TrendingProfile } from "@/lib/trending/types";
import { triggerTask } from "@/lib/workflows/worker";

export const STORE_MIGRATION = "run supabase/phase-az-trending-store.sql";
export const COPY_TASK_ID = "trending-copy";
export const RECONCILE_TASK_ID = "trending-reconcile";
/** ids per copy task */
export const COPY_CHUNK = 25;
/** a failed copy is tried again until it has failed this often */
export const MAX_COPY_ATTEMPTS = 3;

/** TR2 (2026-12-06): hide items whose upstream media permanently failed to copy (all retries spent) and have no stored
 *  copy of their own (e.g. HTTP 404 after a profile was removed in the CRM). Rows stay in DB (KP1); if fresh media
 *  arrives later, planItem resets copy_status to pending/lazy and copy_attempts to 0 so they reappear automatically. */
export const VISIBLE_FILTER = `copy_status.neq.failed,copy_attempts.lt.${MAX_COPY_ATTEMPTS},files.not.is.null`;
export const isUnrecoverable = (r: { copy_status?: string | null; copy_attempts?: number | null; files?: readonly unknown[] | null }): boolean =>
  r.copy_status === "failed" && (r.copy_attempts ?? 0) >= MAX_COPY_ATTEMPTS && (!Array.isArray(r.files) || r.files.length === 0);

/** at most this many trending-copy runs are asked for per UTC day: past it, enqueueCopies queues nothing more that day,
*  logs it, and writes one trending_sync `copy_cap` row */
export const COPY_DAILY_CAP = 2000;

/** `lazy`: a library item whose copy waits until it is displayed / used */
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

/** TO1 (2026-12-05): one reel can sit in two followed profiles' libraries (a collab post — the CRM lists it in both).
 *  A row has one profile_handle (the profile that brought it first, kept once known), so the OTHER profile lists its id
 *  under this key of its trending_profiles.raw (no column, no DDL): a library walk that meets a row owned by another
 *  profile adds it (recordShared), stored.ts's library reads them with its own. The profiles walk carries the key over
 *  the agency's row (planProfiles); the webhook's upsertProfile merges over the stored raw. Never removed (KP1). */
export const SHARED_ITEMS_KEY = "lab_shared_items";
export function sharedItemIds(raw: unknown): string[] {
  const v = obj(raw)[SHARED_ITEMS_KEY];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
}
/** the profile's shared ids with `ids` added (null = nothing new) */
export function withShared(raw: unknown, ids: readonly string[]): Obj | null {
  const had = sharedItemIds(raw);
  const set = new Set(had);
  const add = ids.filter((id) => !set.has(id) && set.add(id));
  return add.length ? { ...obj(raw), [SHARED_ITEMS_KEY]: [...had, ...add] } : null;
}
async function recordShared(admin: SupabaseClient, handle: string, network: string, ids: readonly string[]): Promise<void> {
  try {
    const { data, error } = await admin.from("trending_profiles").select("raw").eq("handle", handle).eq("network", network).limit(1);
    if (error) throw new Error(error.message);
    const row = ((data ?? []) as { raw: unknown }[])[0];
    if (!row) return;
    const raw = withShared(row.raw, ids);
    if (!raw) return;
    const { error: e } = await admin.from("trending_profiles").update({ raw }).eq("handle", handle).eq("network", network);
    if (e) throw new Error(e.message);
  } catch (e) {
    // never fails the walk: the next walk of this library records them again
    console.warn(`trending store: @${handle}'s shared reels were not recorded (${e instanceof Error ? e.message : String(e)})`);
  }
}

// ── the mirror's columns, tolerated before the migration ──

export const MIRROR_MIGRATION = "run supabase/phase-bv-trending-mirror.sql";
/** the columns phase-bv adds, per table */
export const SY1_COLUMNS = {
  trending_items: ["etag"],
  trending_profiles: ["etag", "agency_id", "added_at", "added_by", "auto_follow", "state", "error", "note", "library_etag", "library_dirty_at"],
  trending_account_types: ["etag", "removed_at"],
} as const;
export type Sy1Table = keyof typeof SY1_COLUMNS;
type DbError = { code?: string | null; message: string };
/** learnt on the first refusal, once per process (the golden resets it) */
const sy1Missing: Record<Sy1Table, boolean> = { trending_items: false, trending_profiles: false, trending_account_types: false };
export const sy1ColumnsMissing = (t: Sy1Table): boolean => sy1Missing[t];
export const resetSy1Columns = (): void => void Object.assign(sy1Missing, { trending_items: false, trending_profiles: false, trending_account_types: false });
/** a refusal that names one of the table's mirror columns (PostgREST's PGRST204 on a write, Postgres' 42703 on a read) */
export const isSy1Missing = (t: Sy1Table, e: DbError | null | undefined): boolean =>
  !!e && (e.code === "PGRST204" || e.code === "42703") && SY1_COLUMNS[t].some((c) => e.message.includes(c));
function learnSy1(t: Sy1Table): void {
  if (sy1Missing[t]) return;
  sy1Missing[t] = true;
  console.info(`trending store: ${t} has no SY1 columns yet (${MIRROR_MIGRATION}) — written and read without them until then`);
}
const stripSy1 = (t: Sy1Table, rows: Obj[]): Obj[] =>
  rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !(SY1_COLUMNS[t] as readonly string[]).includes(k))));
/** A write of rows that may carry mirror columns: without phase-bv the database refuses them — the same rows are
*  written without them, and every later write of this process too (one log line). */
export async function sy1Write<A extends { error: DbError | null }>(t: Sy1Table, rows: Obj[], write: (rows: Obj[]) => PromiseLike<A>): Promise<A> {
  if (sy1Missing[t]) return write(stripSy1(t, rows));
  const first = await write(rows);
  if (!isSy1Missing(t, first.error)) return first;
  learnSy1(t);
  return write(stripSy1(t, rows));
}
/** A read that names mirror columns (and may filter on them — `sy1` says whether it can): without phase-bv, the same
*  read without them (the rows then lack those keys — undefined, never null). */
export async function sy1Read<A extends { error: DbError | null }>(t: Sy1Table, cols: string, read: (cols: string, sy1: boolean) => PromiseLike<A>): Promise<A> {
  const without = () =>
    cols
      .split(",")
      .map((c) => c.trim())
      .filter((c) => c && !(SY1_COLUMNS[t] as readonly string[]).includes(c))
      .join(", ");
  if (sy1Missing[t]) return read(without(), false);
  const first = await read(cols, true);
  if (!isSy1Missing(t, first.error)) return first;
  learnSy1(t);
  return read(without(), false);
}

/** the guard, per collection: a list holding under half of what we hold live is not trusted to remove anything (a
*  truncated answer, a bug on either side) — that run removes nothing of that collection and says so */
export const GUARD_RATIO = 0.5;
export const guardBlocks = (listed: number, live: number): boolean => live > 0 && listed < live * GUARD_RATIO;
export const guardWords = (what: string, listed: number, live: number): string =>
  `${what}: the list holds ${listed}, under half of the ${live} we hold live — nothing removed this run (the 50 % guard)`;

// ── the items: the mapping (pure) ──

/** the columns the writer reads back to decide (planItem's `prev`) */
export const ITEM_STATE_COLS =
  "id, agency_updated_at, media, copy_status, copy_attempts, profile_handle, source, status, models, models_done, tags, caption, unavailable_reason, profile_models, deleted_at, seen_at, etag, stats:raw->stats";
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
  /** when a read last listed it (TR-7: the incremental walks re-stamp it only when it is older than SEEN_RESTAMP_MS) */
  seen_at?: string | null;
  /** the agency's etag as stored (null = none yet); undefined = not read (phase-bv not applied) */
  etag?: string | null;
  /** `raw.stats` as stored (the CRM's engagement numbers — no column; read as `stats:raw->stats`) */
  stats?: unknown;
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
    // the agency's etag of this version (null when the row did not carry one)
    etag: readEtag(obj(raw).etag),
    raw: raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {},
  };
}
export type ItemColumns = ReturnType<typeof itemColumns>;

export const mediaUrls = (media: readonly Pick<TrendingMedia, "url">[] | null | undefined): string[] => (Array.isArray(media) ? media.map((m) => m?.url ?? "") : []);
const sameList = (a: readonly unknown[] | null | undefined, b: readonly unknown[] | null | undefined): boolean => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

/** what the copier has to do for these columns: nothing to copy → skipped */
const skipsCopy = (c: Pick<ItemColumns, "media_count" | "unavailable_reason">): boolean => c.media_count === 0 || !!c.unavailable_reason;

// ── which copies are eager, which wait (pure) ──

/** the status a copy that has to be made gets: a trend's is copied now (pending), a library item's waits to be asked
 *  for (lazy) */
export const dueStatus = (source: string): CopyStatus => (source === "profile" ? "lazy" : "pending");

/** the backfill, row by row: a waiting LIBRARY row (pending) → lazy; anything else as it is */
export const backfillStatus = (r: { source: string; copy_status: CopyStatus }): CopyStatus => (r.source === "profile" && r.copy_status === "pending" ? "lazy" : r.copy_status);

/** a copy an ASK should queue (a library page displayed, an item read by id or used): a lazy row, or a library row that
*  is pending (read as lazy) or failed with attempts left. A trend's copy is the eager path's (the webhook + the walk) —
*  never asked for here. */
export const copyDemand = (r: { source: string; copy_status: CopyStatus | string; copy_attempts?: number | null }): boolean =>
  r.copy_status === "lazy" ||
  (r.source === "profile" && (r.copy_status === "pending" || (r.copy_status === "failed" && (r.copy_attempts ?? 0) < MAX_COPY_ATTEMPTS)));

/** an update's columns: `raw` absent = the stored one stays (KP1 — a body that is not an object never replaces it) */
export type ItemUpdateColumns = Omit<ItemColumns, "raw"> & { raw?: ItemColumns["raw"] };

export type ItemPlan =
  | { kind: "insert"; row: ItemColumns & { copy_status: CopyStatus; copy_attempts: number; first_seen_at: string; seen_at: string; deleted_at: null } }
  | { kind: "update"; row: ItemUpdateColumns & { copy_status: CopyStatus; copy_attempts?: number; copy_error?: null; seen_at: string; deleted_at: null }; mediaChanged: boolean }
  /** older or the same version: only seen_at (+ deleted_at cleared, + profile_handle when this read is the first to know it) */
  | { kind: "seen"; older: boolean; profile_handle?: string };

/** how a write is decided: `force` = the mirror's refetch (the agency's answer by id IS the current version: the date
*  order is not consulted, any etag difference — a first one included — is a new version) */
export type PlanOptions = { force?: boolean };

/** TR-7 (12-07): how an unchanged row's `seen_at` is written. "always" = every read stamps it (the resumable full walk,
*  which counts what it did not see against its start, reconcile.countUnseenLibrary); "stale" = only when the stamp is
*  older than SEEN_RESTAMP_MS (+ the id's spread) or the row is hidden (the daily walk's incremental reads, and since
*  12-12 the mirror's library refresh, which counts what it did not see by the ids it read, reconcile.countUnreadLibrary:
*  ≈ 100 000 seen-only row rewrites a day on the 1 GB database, read by nothing but those counts). */
export type SeenStamp = "always" | "stale";
export const SEEN_RESTAMP_MS = 7 * 24 * 3600_000;
/** OP6 (12-08): a row's restamp waits SEEN_RESTAMP_MS plus a fixed share of this, taken from its id — the ≈ 100 000
*  rows one day's refreshes read come due over the next week, not all on the same day (stale after 7 to 14 days) */
export const SEEN_SPREAD_MS = 7 * 24 * 3600_000;
/** the id's share of SEEN_SPREAD_MS (pure, whole minutes, FNV-1a of the id) */
export function seenSpreadOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % (SEEN_SPREAD_MS / 60_000)) * 60_000;
}
/** whether a "seen" plan writes the row (pure): a new profile_handle or a hidden row always; else by the mode ("stale":
*  once the stamp is SEEN_RESTAMP_MS + its id's spread old) */
export function seenWrites(prev: (Pick<ItemState, "deleted_at" | "seen_at"> & { id?: string }) | null | undefined, nowIso: string, mode: SeenStamp, handle?: string): boolean {
  if (mode === "always" || handle || !prev || prev.deleted_at != null) return true;
  const at = prev.seen_at ? Date.parse(prev.seen_at) : NaN;
  return !Number.isFinite(at) || Date.parse(nowIso) - at >= SEEN_RESTAMP_MS + (prev.id ? seenSpreadOf(prev.id) : 0);
}
/** the updates a forced write sends in one call (TR-7: one round trip per row held the small database — 136 972
*  updates took 135 min in TO1b) */
export const UPDATE_BATCH = 100;

const isPlainObject = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** KP1 (Adam, 2026-12-05 — "content we collected never disappears from our gallery by itself"): a stat the new version
*  sends null / missing keeps the value we hold; a new version with no stats at all keeps the stats we hold. Except
*  hidden likes (TO1b): a version with a count (views / comments / shares / saves) and `likes: null` clears likes (+ a null engagement_rate). Pure. */
export function mergeStats(prev: unknown, next: unknown): unknown {
  if (!isPlainObject(prev)) return next;
  const n = isPlainObject(next) ? next : {};
  const out: Obj = { ...prev, ...n };
  for (const [k, v] of Object.entries(prev)) if (v != null && n[k] == null) out[k] = v;
  // TO1b (2026-12-05): likes HIDDEN on Instagram — a measured version (it sends a count: views, or comments / shares /
  // saves for a carousel, which has no views) with `likes: null` means « hidden », not « unknown »: the null wins over
  // the held number (the CRM sent a fake 3 for hidden likes until 2026-12-05; its repair re-sent ≈ 15 000 items with
  // likes null). Its engagement_rate (derived from those likes) goes with it.
  const measured = ["views", "comments", "shares", "saves"].some((k) => typeof n[k] === "number");
  if (measured && "likes" in n && n.likes === null) {
    out.likes = null;
    if ("engagement_rate" in n && n.engagement_rate === null) out.engagement_rate = null;
  }
  return out;
}

/** KP1: a newer version merged over what we hold instead of replacing it — `media: []` (deleted / private / expired on
*  its network) keeps the media we hold (and media_count, so the gallery still lists it), a null stat keeps the last
*  known number, and a body that is not an object never collapses `raw` to {} (the stored raw stays). Pure. */
function keepKnown(prev: ItemState, cols: ItemColumns, raw: unknown): { cols: ItemUpdateColumns; mediaKept: boolean } {
  const held = Array.isArray(prev.media) ? prev.media : [];
  const mediaKept = cols.media.length === 0 && held.length > 0;
  if (!isPlainObject(raw)) {
    const { raw: _drop, ...rest } = cols;
    void _drop;
    return { cols: mediaKept ? { ...rest, media: held, media_count: held.length } : rest, mediaKept };
  }
  const merged: Obj = { ...raw };
  if (prev.stats !== undefined && prev.stats !== null) merged.stats = mergeStats(prev.stats, raw.stats);
  // the stored media are the reader's shape — shape.readMedia reads them back as they are (stored.ts itemOut reads raw)
  if (mediaKept) merged.media = held;
  return { cols: { ...cols, raw: merged, ...(mediaKept ? { media: held, media_count: held.length } : {}) }, mediaKept };
}

/** Decide one write (see the header). Pure. */
/** TO1 (2026-12-05): a LIBRARY read (a walk or the mirror's library refresh — the CRM's current list, never an event)
 *  answers the item's current version, so a DIFFERENT etag (a first one included) is a new version whatever the dates
 *  say. The CRM's `updated_at` of a library item is its POSTING date now; rows stored when it was the mirroring time
 *  (e.g. 2026-10-16) looked newer than every later answer and never took one — 136 793 library rows kept no stats (no
 *  views, no multiplier), and a collab reel kept another profile's stale copy. Webhooks keep the date order. */
export function libraryCurrent(prev: Pick<ItemState, "etag"> | null | undefined, raw: unknown, ctx: ReadContext, opts: PlanOptions = {}): boolean {
  const etag = readEtag(obj(raw).etag);
  return !opts.force && ctx.source === "profile" && !!ctx.handle && !!prev && !!etag && prev.etag !== undefined && prev.etag !== etag;
}

export function planItem(prev: ItemState | null, item: TrendingItem, raw: unknown, ctx: ReadContext, nowIso: string, opts: PlanOptions = {}): ItemPlan {
  // a collab reel read from its OTHER library keeps its owner (that library lists it — sharedItemIds), never flips
  const current = libraryCurrent(prev, raw, ctx, opts);
  if (current) opts = { ...opts, force: true };
  const fresh = itemColumns(item, raw, ctx);
  if (!prev) {
    const cols = fresh;
    return { kind: "insert", row: { ...cols, copy_status: skipsCopy(cols) ? "skipped" : dueStatus(cols.source), copy_attempts: 0, first_seen_at: nowIso, seen_at: nowIso, deleted_at: null } };
  }
  const { cols, mediaKept } = keepKnown(prev, fresh, raw);
  const mine = Date.parse(cols.agency_updated_at);
  const theirs = Date.parse(prev.agency_updated_at);
  const handle = cols.profile_handle && !prev.profile_handle ? { profile_handle: cols.profile_handle } : {};
  if (!opts.force && Number.isFinite(theirs) && mine < theirs) return { kind: "seen", older: true, ...handle };
  const mediaChanged = !sameList(mediaUrls(prev.media), mediaUrls(cols.media));
  // a changed etag is a new version whatever the compared fields say; a FIRST etag (none stored) only under force
  // (the mirror would refetch the item every hour otherwise). Not read (phase-bv not applied) → not compared.
  const etagSame = cols.etag === null || prev.etag === undefined || prev.etag === cols.etag || (!opts.force && prev.etag === null);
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
    (!cols.profile_handle || cols.profile_handle === prev.profile_handle) &&
    // new engagement numbers are a new version (the CRM refreshes them hourly; raw is where they live)
    // (KP1: the merged numbers — a null stat that kept the held one is no change)
    sameStats(prev.stats, cols.raw ? obj(cols.raw).stats : prev.stats) &&
    etagSame;
  if (same) return { kind: "seen", older: false, ...handle };
  const row = { ...cols, profile_handle: (current && prev.profile_handle) || (cols.profile_handle ?? prev.profile_handle), seen_at: nowIso, deleted_at: null as null };
  // KP1: the media we hold were kept (the new version has none) — their copy stands as it was
  if (mediaKept) return { kind: "update", row: { ...row, copy_status: prev.copy_status }, mediaChanged };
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

// ── the items: the writes ──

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

/** the database's check refuses `lazy` (phase-bf not applied) — learnt on the first refusal, once per process */
let lazyRefused = false;
type DbAnswer = { error: { code?: string | null; message: string } | null };
/** a write of rows that may carry copy_status `lazy`: if the check refuses it (23514) the same rows are written
*  `pending` instead, and every later write of this process too. A pending LIBRARY row is read as lazy everywhere
*  (copyDemand; the walk never queues one), so nothing is copied that was not asked for. */
async function lazyTolerant(rows: Obj[], write: (rows: Obj[]) => PromiseLike<DbAnswer>): Promise<DbAnswer> {
  const asPending = (list: Obj[]) => list.map((r) => (r.copy_status === "lazy" ? { ...r, copy_status: "pending" } : r));
  if (lazyRefused) return write(asPending(rows));
  const first = await write(rows);
  if (!first.error || first.error.code !== "23514" || !/copy_status/.test(first.error.message) || !rows.some((r) => r.copy_status === "lazy")) return first;
  lazyRefused = true;
  console.info("trending store: the database refuses copy_status 'lazy' (run supabase/phase-bf-copies-on-demand.sql) — library rows are written 'pending' and read as lazy until then");
  return write(asPending(rows));
}

/** Several read items at once (a walk's page). → the counts. Throws on a database error (the walk records it).
*  `opts.force` (the mirror's refetch): planItem's force, and the update is not conditional on the stored stamp.
*  `opts.seen` (default "always"): see SeenStamp. */
export async function upsertItems(
  admin: SupabaseClient,
  entries: { item: TrendingItem; raw: unknown }[],
  ctx: ReadContext = {},
  nowIso = new Date().toISOString(),
  opts: PlanOptions & { seen?: SeenStamp } = {},
): Promise<UpsertCounts> {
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
    const { data, error } = await sy1Read("trending_items", ITEM_STATE_COLS, (cols) => admin.from("trending_items").select(cols).in("id", ids));
    if (error) throw dbError(error, "read");
    for (const r of (data ?? []) as unknown as ItemState[]) prev.set(r.id, r);
  }
  const inserts: Obj[] = [];
  const updates: { id: string; at: string; row: Obj; force: boolean }[] = [];
  const seenIds: string[] = [];
  const handles: { id: string; handle: string }[] = [];
  // TO1: the library being read (a walk's ctx, else a library item's own profile) — its rows owned by another profile
  const shared = new Map<string, string[]>();
  for (const { item, raw } of list) {
    const lib = ctx.source === "profile" ? ctx.handle : item.source === "profile" ? item.profile?.handle : undefined;
    const owner = prev.get(item.id)?.profile_handle;
    if (lib && owner && owner.toLowerCase() !== lib.toLowerCase()) {
      const k = `${item.network}\n${lib}`;
      shared.set(k, [...(shared.get(k) ?? []), item.id]);
    }
    const p = planItem(prev.get(item.id) ?? null, item, raw, ctx, nowIso, opts);
    if (p.kind === "insert") {
      inserts.push(p.row);
      out.new++;
    } else if (p.kind === "update") {
      updates.push({ id: item.id, at: p.row.agency_updated_at, row: p.row, force: !!opts.force || libraryCurrent(prev.get(item.id), raw, ctx, opts) });
      out.changed++;
    } else {
      out.unchanged++;
      if (p.profile_handle) handles.push({ id: item.id, handle: p.profile_handle });
      else if (seenWrites(prev.get(item.id), nowIso, opts.seen ?? "always")) seenIds.push(item.id);
    }
    if (plannedCopyStatus(p) === "pending") out.pending.push(item.id);
  }
  for (const rows of chunks(inserts, 200)) {
    const { error } = await lazyTolerant(rows, (r) => sy1Write("trending_items", r, (r2) => admin.from("trending_items").upsert(r2, { onConflict: "id", ignoreDuplicates: true })));
    if (error) throw dbError(error, "insert");
  }
  // conditional: a newer version written meanwhile (another writer) is never overwritten — one UPDATE per row. A forced
  // write (the mirror's refetch, a library read's current version: the agency's answer IS the version it holds now; a
  // race with a webhook heals on the next hour) is unconditional — TR-7: those go UPDATE_BATCH rows a call, as an upsert
  // on id of rows that all exist (just read) and carry the same columns (a row without `raw` — KP1 — in its own call:
  // a missing key would be written null)
  const forced = new Map<string, Obj[]>();
  for (const u of updates) {
    if (!u.force) {
      const { error } = await lazyTolerant([u.row], ([r]) => sy1Write("trending_items", [r], ([r2]) => admin.from("trending_items").update(r2).eq("id", u.id).lte("agency_updated_at", u.at)));
      if (error) throw dbError(error, "update");
      continue;
    }
    const sig = Object.keys(u.row).sort().join(",");
    forced.set(sig, [...(forced.get(sig) ?? []), u.row]);
  }
  for (const rows of [...forced.values()].flatMap((list) => chunks(list, UPDATE_BATCH))) {
    const { error } = await lazyTolerant(rows, (r) => sy1Write("trending_items", r, (r2) => admin.from("trending_items").upsert(r2, { onConflict: "id" })));
    if (error) throw dbError(error, "update");
  }
  // the unchanged rows that take a profile's handle: one write per handle and 200 ids (a walk's page is one profile's),
  // not one per row — the daily walk re-stamps thousands of rows and each round trip held the small database
  const byHandle = new Map<string, string[]>();
  for (const h of handles) byHandle.set(h.handle, [...(byHandle.get(h.handle) ?? []), h.id]);
  for (const [handle, list] of byHandle) {
    for (const ids of chunks(list, 200)) {
      const { error } = await admin.from("trending_items").update({ seen_at: nowIso, deleted_at: null, profile_handle: handle }).in("id", ids);
      if (error) throw dbError(error, "seen");
    }
  }
  for (const ids of chunks(seenIds, 200)) {
    const { error } = await admin.from("trending_items").update({ seen_at: nowIso, deleted_at: null }).in("id", ids);
    if (error) throw dbError(error, "seen");
  }
  for (const [k, ids] of shared) {
    const [network, handle] = k.split("\n");
    await recordShared(admin, handle, network, ids);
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

/** the etag stored for an item (null: no row, none yet, or phase-bv not applied): the webhook's item.updated skip.
*  Throws on any other database error (the webhook then writes as usual). */
export async function storedEtag(admin: SupabaseClient, id: string): Promise<string | null> {
  if (sy1Missing.trending_items) return null;
  const { data, error } = await admin.from("trending_items").select("etag").eq("id", id).limit(1);
  if (error) {
    if (isSy1Missing("trending_items", error)) {
      learnSy1("trending_items");
      return null;
    }
    throw dbError(error, "etag read");
  }
  return readEtag(((data ?? [])[0] as { etag?: unknown } | undefined)?.etag);
}

// ── the profiles ──

const stamp = (v: unknown): string | null => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);

/** the read profile → its columns (raw = the agency's row; the avatar copy is reset when the agency's avatar moved),
*  plus the /profiles fields readProfileExtras reads (the agency's id, added_at / added_by, auto_follow, state, error,
*  note, etag) — and library_etag only when the row carries the key. */
export function profileColumns(p: TrendingProfile, raw: unknown) {
  const o = obj(raw);
  const x = readProfileExtras(o);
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
    // [{ id, name }] as /profiles sends; null = the answer did not carry it
    account_types: p.account_types ?? null,
    models_updated_at: stamp(o.models_updated_at),
    agency_updated_at: stamp(o.updated_at),
    agency_id: x.agency_id,
    added_at: x.added_at,
    added_by: x.added_by,
    auto_follow: x.auto_follow,
    state: x.state,
    error: x.error,
    note: x.note,
    etag: x.etag,
    ...(x.library_etag !== undefined ? { library_etag: x.library_etag } : {}),
    raw: o,
  };
}

export const PROFILE_STATE_COLS = "handle, network, avatar_url, avatar_key, raw, position, removed_at, etag, library_etag, library_dirty_at";
export type ProfileState = {
  handle: string;
  network: string;
  avatar_url: string | null;
  avatar_key: string | null;
  raw: Obj;
  position: number;
  removed_at?: string | null;
  /** undefined when not read (phase-bv not applied) */
  etag?: string | null;
  library_etag?: string | null;
  library_dirty_at?: string | null;
};
const profileKey = (r: { network: string; handle: string }): string => `${r.network}:${r.handle}`;

/** Does this write make the profile's LIBRARY dirty (the mirror refreshes it, ≤ 10 an hour, oldest mark first)? Pure.
*  A profile new to us: yes (its library is still to come). Else the etag decides — the agency's per-library
*  `library_etag` once the incoming row carries the key or one is stored (/api/v1/sync sends it; /api/v1/profiles and the
*  webhook do not — so a stored one keeps their profile etag from dirtying; its first value never dirties), else the
*  profile's own `etag` — dirties when the stored one exists and differs. A first etag (none stored) never does. */
export function libraryDirty(prev: Pick<ProfileState, "etag" | "library_etag"> | null, next: { etag: string | null; library_etag?: string | null }): boolean {
  if (!prev) return true;
  const key = next.library_etag !== undefined || prev.library_etag != null ? "library_etag" : "etag";
  const was = prev[key] ?? null;
  const now = next[key] ?? null;
  return was !== null && now !== null && was !== now;
}

export type ProfilesPlan = {
  /** every listed profile's row (shapes vary: avatar_key / library_dirty_at only when they change) */
  rows: Obj[];
  /** the live profiles the answer no longer lists — KEPT visible (KP1: only the CRM's profile.deleted, a user's removal,
   *  hides a profile); counted, never written. Empty under the guard. */
  unlisted: { handle: string; network: string }[];
  listed: number;
  new: number;
  /** a stored etag that differs */
  changed: number;
  /** the etag stored for the first time (no stored one) */
  first_etag: number;
  /** libraries newly marked dirty by this write (an already dirty one keeps its older mark) */
  dirty: number;
  /** the guard's words when it held the removals back */
  guard: string | null;
};

/** The /api/v1/profiles answer against what we hold (pure — the walk's step 2, the mirror's step c): every listed
*  profile written (position = its place, seen_at, removed_at cleared, the avatar copy reset when the avatar moved, the
*  library marked dirty by libraryDirty — or when the profile comes back from removed); every LIVE profile the answer no
*  longer lists is counted in `unlisted` (KP1: kept visible — nothing written), unless `keep` names it ("network:handle"
*  — the mirror: /api/v1/sync still lists it) or the answer holds under half of the live ones (the guard). */
export function planProfiles(prev: readonly ProfileState[], listed: readonly { profile: TrendingProfile; raw: unknown }[], nowIso: string, keep: ReadonlySet<string> = new Set()): ProfilesPlan {
  const had = new Map(prev.map((r) => [profileKey(r), r]));
  const n = { new: 0, changed: 0, first_etag: 0, dirty: 0 };
  const seen = new Set<string>();
  const rows: Obj[] = [];
  listed.forEach(({ profile, raw }, i) => {
    const key = profileKey(profile);
    if (seen.has(key)) return; // one row per profile (the first listed)
    seen.add(key);
    const h = had.get(key) ?? null;
    const cols = profileColumns(profile, raw);
    if (!h) n.new++;
    else if (h.etag != null && cols.etag != null && h.etag !== cols.etag) n.changed++;
    else if (h.etag === null && cols.etag != null) n.first_etag++;
    const dirty = libraryDirty(h, cols) || !!h?.removed_at;
    if (dirty && !h?.library_dirty_at) n.dirty++;
    rows.push({
      ...cols,
      // TO1: the shared reels this profile's library lists (ours, not the agency's) stay over the agency's row
      ...(h && sharedItemIds(h.raw).length ? { raw: { ...cols.raw, [SHARED_ITEMS_KEY]: sharedItemIds(h.raw) } } : {}),
      position: i,
      seen_at: nowIso,
      removed_at: null,
      ...(h && h.avatar_url !== cols.avatar_url ? { avatar_key: null } : {}),
      ...(dirty ? { library_dirty_at: h?.library_dirty_at ?? nowIso } : {}),
    });
  });
  const live = prev.filter((r) => !r.removed_at);
  const gone = live.filter((r) => !seen.has(profileKey(r)) && !keep.has(profileKey(r)));
  const guard = gone.length > 0 && (rows.length === 0 || guardBlocks(rows.length, live.length)) ? guardWords("profiles", rows.length, live.length) : null;
  return { rows, unlisted: guard ? [] : gone.map((r) => ({ handle: r.handle, network: r.network })), listed: rows.length, ...n, guard };
}

/** PostgREST wants one key set per upsert: the rows grouped by their keys */
const byShape = (rows: readonly Obj[]): Obj[][] => {
  const shapes = new Map<string, Obj[]>();
  for (const r of rows) {
    const k = Object.keys(r).sort().join(",");
    shapes.set(k, [...(shapes.get(k) ?? []), r]);
  }
  return [...shapes.values()];
};

/** what we hold of the profiles (every row, removed ones included) — the mirror's columns when present */
export async function readProfileStates(admin: SupabaseClient): Promise<ProfileState[]> {
  const { data, error } = await sy1Read("trending_profiles", PROFILE_STATE_COLS, (cols) => admin.from("trending_profiles").select(cols));
  if (error) throw dbError(error, "profiles read");
  return (data ?? []) as unknown as ProfileState[];
}

/** A profiles plan written: the rows upserted (by shape). KP1 (Adam, 2026-12-05): a profile no longer listed is NOT
*  removed — it stays visible with its library and highlights; only the webhook's profile.deleted (a user removing it in
*  the CRM) calls removeProfiles. → the unlisted profiles kept. */
export async function writeProfiles(admin: SupabaseClient, plan: ProfilesPlan): Promise<{ unlisted_kept: number }> {
  for (const part of byShape(plan.rows)) {
    const { error } = await sy1Write("trending_profiles", part, (r) => admin.from("trending_profiles").upsert(r, { onConflict: "handle,network" }));
    if (error) throw dbError(error, "profiles write");
  }
  return { unlisted_kept: plan.unlisted.length };
}

/** The /api/v1/profiles walk (reconcile.ts step 2): planProfiles over what we hold, written. → the plan's counts + the
*  unlisted profiles kept visible (KP1 — never removed here). */
export async function upsertProfiles(
  admin: SupabaseClient,
  listed: { profile: TrendingProfile; raw: unknown }[],
  nowIso = new Date().toISOString(),
): Promise<Omit<ProfilesPlan, "rows" | "unlisted"> & { unlisted_kept: number }> {
  const plan = planProfiles(await readProfileStates(admin), listed, nowIso);
  const done = await writeProfiles(admin, plan);
  const { listed: n, new: added, changed, first_etag, dirty, guard } = plan;
  return { listed: n, new: added, changed, first_etag, dirty, guard, unlisted_kept: done.unlisted_kept };
}

/** Profiles a USER removed in the CRM (the webhook's profile.deleted ONLY since KP1 — the mirror and the walk no longer
*  remove an unlisted profile; the CRM fires profile.deleted only from its Trend Hub "delete" action): each one's row removed_at,
*  its LIBRARY items (source 'profile') deleted_at — a trend it once posted stays a trend —, its highlights removed_at.
*  Soft: every row and every file stays; a profile listed again comes back (its library dirty — refetched). No network
*  → every network of that handle. → what was marked. */
export async function removeProfiles(admin: SupabaseClient, keys: readonly { handle: string; network?: string | null }[], nowIso = new Date().toISOString()): Promise<{ profiles: number; items: number; highlights: number }> {
  const out = { profiles: 0, items: 0, highlights: 0 };
  for (const k of keys) {
    let p = admin.from("trending_profiles").update({ removed_at: nowIso }).eq("handle", k.handle).is("removed_at", null);
    if (k.network) p = p.eq("network", k.network);
    const pr = await p.select("handle");
    if (pr.error) throw dbError(pr.error, "profile remove");
    out.profiles += pr.data?.length ?? 0;
    for (const type of ["reel", "carousel"] as const) {
      let q = admin.from("trending_items").update({ deleted_at: nowIso }).eq("source", "profile").eq("profile_handle", k.handle).eq("type", type).is("deleted_at", null);
      if (k.network) q = q.eq("network", k.network);
      const ir = await q.select("id");
      if (ir.error) throw dbError(ir.error, "library remove");
      out.items += ir.data?.length ?? 0;
    }
    let h = admin.from("trending_highlights").update({ removed_at: nowIso }).eq("handle", k.handle).is("removed_at", null);
    if (k.network) h = h.eq("network", k.network);
    const hr = await h.select("id");
    if (hr.error) throw dbError(hr.error, "highlights remove");
    out.highlights += hr.data?.length ?? 0;
  }
  return out;
}

/** profile.updated (the webhook — { handle, network, models, … }, maybe not every field): merged over the stored
*  agency row, read with shape.readProfile, written. A profile new to us is added (its library comes with the next
*  walk — never walked inside the webhook). → null when the body is not a readable profile. */
export async function upsertProfile(admin: SupabaseClient, raw: unknown, nowIso = new Date().toISOString()): Promise<{ created: boolean; dirty?: boolean; profile: TrendingProfile } | null> {
  const o = obj(raw);
  const handle = String(o.handle ?? "").trim().replace(/^@/, "");
  const network = typeof o.network === "string" ? o.network.trim().toLowerCase() : "";
  const { data, error } = await sy1Read("trending_profiles", PROFILE_STATE_COLS, (cols) => {
    let q = admin.from("trending_profiles").select(cols).eq("handle", handle);
    if (network) q = q.eq("network", network);
    return q.order("position", { ascending: true }).limit(1);
  });
  if (error) throw dbError(error, "profile read");
  const had = ((data ?? []) as unknown as ProfileState[])[0] ?? null;
  const merged = { ...(had?.raw ?? {}), ...o };
  const p = readProfile(merged);
  if (!p) return null;
  const cols = profileColumns(p, merged);
  // the same library rule as the walk and the mirror (a changed etag dirties; new or back from removed too)
  const dirty = libraryDirty(had, cols) || !!had?.removed_at;
  const row = {
    ...cols,
    seen_at: nowIso,
    removed_at: null,
    ...(had ? {} : { position: 9999, first_seen_at: nowIso }),
    ...(had && had.avatar_url !== cols.avatar_url ? { avatar_key: null } : {}),
    ...(dirty ? { library_dirty_at: had?.library_dirty_at ?? nowIso } : {}),
  };
  const { error: e } = await sy1Write("trending_profiles", [row], ([r]) => admin.from("trending_profiles").upsert(r, { onConflict: "handle,network" }));
  if (e) throw dbError(e, "profile write");
  return { created: !had, dirty, profile: p };
}

// ── the model briefs (stored, no UI yet) ──

const briefError = (e: DbError, what: string): Error =>
  new Error(MISSING.has(e.code ?? "") ? `trending store: no trending_model_briefs yet (${MIRROR_MIGRATION})` : `trending store ${what}: ${e.message}`);

export const MODEL_BRIEF_STATE_COLS = "id, etag, deleted_at";
export type ModelBriefState = { id: string; etag: string | null; deleted_at: string | null };

export const modelBriefColumns = (b: ModelBrief, raw: unknown) => ({ id: b.id, country: b.country, model: b.model, etag: b.etag, synced_at: b.synced_at, raw: obj(raw) });

/** GET /api/v1/model-briefs' answer → the readable briefs (a repeated id: the first kept); `full` = it carried the list */
export function readModelBriefs(data: unknown): { entries: { brief: ModelBrief; raw: Obj }[]; skipped: number; full: boolean } {
  const list = obj(data).model_briefs;
  const entries: { brief: ModelBrief; raw: Obj }[] = [];
  let skipped = 0;
  for (const r of Array.isArray(list) ? list : []) {
    const b = readModelBrief(r);
    if (!b || entries.some((e) => e.brief.id === b.id)) skipped++;
    else entries.push({ brief: b, raw: obj(r) });
  }
  return { entries, skipped, full: Array.isArray(list) };
}

export type ModelBriefsPlan = { upserts: Obj[]; deleteIds: string[]; listed: number; new: number; changed: number; revived: number; deleted: number; guard: string | null };

/** The briefs' answer against what we hold (pure): every listed brief upserted (raw + etag, seen_at, deleted_at cleared),
 *  every live one no longer listed deleted_at — under the 50 % guard. `changed` = a stored etag that differs. */
export function planModelBriefs(prev: readonly ModelBriefState[], entries: readonly { brief: ModelBrief; raw: Obj }[], nowIso: string): ModelBriefsPlan {
  const had = new Map(prev.map((r) => [r.id, r]));
  const n = { new: 0, changed: 0, revived: 0 };
  const upserts = entries.map(({ brief, raw }) => {
    const p = had.get(brief.id);
    if (!p) n.new++;
    else {
      if (p.deleted_at) n.revived++;
      if (p.etag !== brief.etag) n.changed++;
    }
    return { ...modelBriefColumns(brief, raw), seen_at: nowIso, deleted_at: null };
  });
  const listed = new Set(entries.map((e) => e.brief.id));
  const live = prev.filter((r) => !r.deleted_at);
  const gone = live.filter((r) => !listed.has(r.id)).map((r) => r.id);
  const guard = gone.length > 0 && (entries.length === 0 || guardBlocks(entries.length, live.length)) ? guardWords("model briefs", entries.length, live.length) : null;
  return { upserts, deleteIds: guard ? [] : gone, listed: entries.length, ...n, deleted: guard ? 0 : gone.length, guard };
}

/** what we hold of the model briefs (deleted ones included) */
export async function readModelBriefStates(admin: SupabaseClient): Promise<ModelBriefState[]> {
  const { data, error } = await admin.from("trending_model_briefs").select(MODEL_BRIEF_STATE_COLS);
  if (error) throw briefError(error, "model briefs read");
  return (data ?? []) as ModelBriefState[];
}

/** A briefs plan written: the upserts (a new row's first_seen_at is the column's default), then deleted_at. */
export async function writeModelBriefs(admin: SupabaseClient, plan: ModelBriefsPlan, nowIso = new Date().toISOString()): Promise<void> {
  if (plan.upserts.length) {
    const { error } = await admin.from("trending_model_briefs").upsert(plan.upserts, { onConflict: "id" });
    if (error) throw briefError(error, "model briefs write");
  }
  if (plan.deleteIds.length) {
    const { error } = await admin.from("trending_model_briefs").update({ deleted_at: nowIso }).in("id", plan.deleteIds).is("deleted_at", null);
    if (error) throw briefError(error, "model briefs delete");
  }
}

/** model_brief.updated (the webhook): the brief upserted. → null when the body is not a readable brief. */
export async function upsertModelBrief(admin: SupabaseClient, raw: unknown, nowIso = new Date().toISOString()): Promise<{ created: boolean } | null> {
  const b = readModelBrief(raw);
  if (!b) return null;
  const { data, error } = await admin.from("trending_model_briefs").select("id").eq("id", b.id).limit(1);
  if (error) throw briefError(error, "model brief read");
  const { error: e } = await admin.from("trending_model_briefs").upsert({ ...modelBriefColumns(b, raw), seen_at: nowIso, deleted_at: null }, { onConflict: "id" });
  if (e) throw briefError(e, "model brief write");
  return { created: !(data ?? []).length };
}

/** model_brief.deleted (the webhook): deleted_at (the row stays). → whether a row was marked */
export async function deleteModelBrief(admin: SupabaseClient, id: string, nowIso = new Date().toISOString()): Promise<boolean> {
  const { data, error } = await admin.from("trending_model_briefs").update({ deleted_at: nowIso }).eq("id", id).is("deleted_at", null).select("id");
  if (error) throw briefError(error, "model brief delete");
  return !!data?.length;
}

// ── the highlights ──

export type HighlightState = { id: string; handle: string; network: string; media: TrendingHighlightMedia[]; cover_url: string | null; scraped_at: string | null; copy_status: CopyStatus; copy_attempts: number; removed_at: string | null };
const HL_STATE_COLS = "id, handle, network, media, cover_url, scraped_at, copy_status, copy_attempts, removed_at";

/** One highlight's row (pure): a re-scrape (the files moved) → pending, attempts 0; the same files → the copy stands.
*  KP1: a re-scrape with no media (the stories expired / were removed on Instagram) keeps the media we hold. */
export function planHighlight(prev: HighlightState | null, h0: TrendingHighlight, p: { handle: string; network: string }, position: number, nowIso: string) {
  const h = prev && h0.media.length === 0 && Array.isArray(prev.media) && prev.media.length > 0 ? { ...h0, media: prev.media } : h0;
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
): Promise<{ new: number; changed: number; unlisted: number; pending: string[] }> {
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
  const out = { new: 0, changed: 0, unlisted: 0, pending: [] as string[] };
  const rows = highlights.map((h, i) => {
    const had = prev.get(h.id) ?? null;
    const row = planHighlight(had, h, profile, i, nowIso);
    if (!had) out.new++;
    else if (!sameList(mediaUrls(had.media), mediaUrls(row.media))) out.changed++;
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
  // KP1 (Adam, 2026-12-05): a highlight the answer no longer lists (removed / expired on Instagram) stays visible as we
  // hold it — counted, never hidden. Only the CRM's profile.deleted (a user removing the profile) hides highlights.
  const listed = new Set(highlights.map((h) => h.id));
  for (const r of prev.values()) if (!listed.has(r.id) && !r.removed_at && r.handle === profile.handle) out.unlisted++;
  return out;
}

// ── the copies' queue ──

/** what a reservation of trending-copy runs answered: how many of the wanted were granted, today's total after it, and
 *  whether this call was the one that hit the cap first today */
export type Reservation = { granted: number; used: number; cap_hit_now: boolean };

type StoreDeps = {
  trigger: (taskId: string, payload: unknown, options: Record<string, unknown>) => Promise<{ id: string }>;
  canTrigger: () => boolean;
  now: () => number;
  /** reserve `want` runs of today's `cap` (trending_copy_reserve; this process's own count without it) */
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

/** this process's own count per UTC day — the fallback when the database function is missing / failed */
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
/** the atomic counter (trending_sync kind `copies`, one row per UTC day; the `copy_cap` row on the first refusal);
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

// ── the ask (a library page displayed, an item read by id, the MCP) ──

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
