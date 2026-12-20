// Trending — the STORED source (docs/TRENDING.md "Stored"). SERVER-ONLY.
// `TrendingSource` + `TrendingHighlightsSource` over the store's tables, picked by getSource when TRENDING_SOURCE=store
// (default agency). Its `kind` stays "agency": it IS the agency's feed, stored — the page, the MCP answers and the copy
// route's highlight check see no difference.
//   list        the Trending tab: `source <> 'profile'` (shape.inTrendingTab — the column, never the id prefix), not
//               deleted, with a file; the same whitelist as shape.readQuery (type, status — todo by default, as the
//               agency —, country, network, tag, model = assigned, added_by, since = agency_updated_at ≥); keyset cursor
//               (agency_created_at, id) newest first; total = the count under the filters.
//   meta        the agency's own /meta when it answers (it names tags and lists models with no item yet); else the
//               distinct values of the table.
//   profiles    the table in the agency's order, the avatar = our copy when there is one; + stored_reels / stored_posts
//               (ours — not displayed). An empty table answers the agency's list.
//   profileReels / profilePosts   the library by profile_handle (kept once known — a profile reel re-posted on Telegram
//               stays in its library, answered as `source: "profile"`, as the agency's /reels answers it), the profile's
//               current `models` as profile_models. VL1 (2026-12-20): the ORDER and the stats (views, likes) are the CRM's
//               live ones (libraryLive.ts — GET /api/v1/sync/profiles/{id}?full=1, kept a minute; an item the store does
//               not hold yet = the CRM's card), as All content; the CRM unreachable / slow → the store alone, as before.
//   profileHighlights   the agency first (asked when a profile is opened — no webhook), written to the table and its
//               copies queued; the table when the agency fails. Our copy for every story already copied.
//   feed        All content (TH-AC1b): the CRM's order (GET /api/v1/profiles/feed), the page's items from the table.
//   setStatus / setModelsDone   write-through: the agency's PATCH first (its answer is the truth), then the row.
// Every item is re-read from its stored agency row with shape.readItem (the one reader), then: status / models_done from
// the columns (write-through), and every media URL = OUR copy when files[n] was copied from the URL the item has now,
// else the agency's (the page and the lightbox accept both — mediaHosts.ts).
// Copies on demand: a library item is copied when it is looked at or used. profileReels / profilePosts ask for the
// displayed page's items, get / getMany for the items read by id (a selection, a Send, the Copy sheet, Do manually, the
// MCP's get_trending_item / copy tools) — store.ts askCopies for the rows in demand (copyDemand: lazy, or a library row
// pending / failed with attempts left), AFTER the answer (next/server after(); outside a request, in the background) —
// never blocking it, never failing it. Until it is copied, an item displays through the agency's URL (chooseMedia).

import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { R2_PUBLIC } from "@/lib/r2";
import { agencyConfigured, agencyFeed, agencySource } from "@/lib/trending/agency";
import { TrendingSourceError } from "@/lib/trending/errors";
import { readItem, readProfile } from "@/lib/trending/shape";
import { STORE_MIGRATION, VISIBLE_FILTER, askCopies, mergeStats, isUnrecoverable, copyDemand, enqueueCopies, upsertHighlights, type CopyStatus, type StoredFile } from "@/lib/trending/store";
import { accountTypesFresh, profileTypesOf, storedAccountTypes } from "@/lib/trending/accountTypes";
import { timedPart } from "@/lib/serverTiming";
import { parallel } from "@/lib/parallel";
import type { ProfilesTimings } from "@/lib/trending/profilesTiming";
import type { MetaHoldTimings } from "@/lib/trending/metaHold";
import { libraryMultipliersRaw, roundViral, sampleOfRow, withLibraryViral } from "@/lib/trending/libraryViral";
import { decodeOffset, encodeOffset, orderIds, type ListSort, type OrderRow } from "@/lib/trending/order";
import { sharedItemIds } from "@/lib/trending/store";
import { crmLibraryItem, liveOnlyIds, liveProfileLibrary, liveWithin, withLiveStats, type LiveEntry, type LiveLibrary, type LiveProfileLibrary } from "@/lib/trending/libraryLive";
import { profileKey, type FeedItem, type FeedProfile, type FeedQuery, type TrendingFeedPage } from "@/lib/trending/feed";
import type { TrendingFeed, TrendingIndex, TrendingIndexSource, TrendingLibraryIndex, TrendingLibraryQuery } from "@/lib/trending/source";
import {
  TRENDING_MAX_LIMIT,
  TRENDING_PAGE_SIZE,
  type AccountType,
  type TrendingHighlight,
  type TrendingHighlightMedia,
  type TrendingItem,
  type TrendingMedia,
  type TrendingType,
  type TrendingMeta,
  type TrendingPage,
  type TrendingProfile,
  type TrendingProfileHighlights,
  type TrendingProfileReels,
  type TrendingQuery,
} from "@/lib/trending/types";

// ── pure: the URL choice, the item out, the cursor ──

/** the stored file for media position k — only when it was copied from the URL the media has now */
export function fileFor(files: readonly StoredFile[] | null | undefined, k: number, src: string): StoredFile | null {
  const f = Array.isArray(files) ? files[k] : null;
  return f && f.url && f.src === src ? f : null;
}

/** Every file: OUR copy when there is one for its current URL, else the agency's URL + poster as read. Pure. */
export function chooseMedia<M extends { url: string; poster_url: string | null }>(media: readonly M[], files: readonly StoredFile[] | null | undefined): M[] {
  return media.map((m, k) => {
    const f = fileFor(files, k, m.url);
    if (!f) return m;
    const withBytes = "bytes" in m ? { bytes: f.bytes ?? (m as unknown as TrendingMedia).bytes } : {};
    return { ...m, url: f.url, poster_url: f.poster_url ?? m.poster_url, ...withBytes };
  });
}

export type StoredItemRow = {
  id: string;
  raw: unknown;
  /** written by the mirror; never read back (the reader's media come from `raw` + `files` — itemOut), so not in
   *  ITEM_READ_COLS */
  media?: TrendingMedia[];
  files: StoredFile[] | null;
  status: string;
  models_done: string[];
  source: string;
  profile_handle: string | null;
  profile_models: string[] | null;
  agency_created_at: string;
  /** whether a view / a read asks for its copy (copyDemand) */
  copy_status?: CopyStatus;
  copy_attempts?: number;
};
/** OL2: ids in one getMany read (a PostgREST `in` list rides in the URL), and how many of those reads run at once */
export const GET_MANY_CHUNK = 100;
export const GET_MANY_LANES = 4;
export const ITEM_READ_COLS = "id, raw, files, status, models_done, source, profile_handle, profile_models, agency_created_at, copy_status, copy_attempts";

/** the ids of these rows whose copy a view / a read asks for (pure) */
export const demandOf = (rows: readonly Pick<StoredItemRow, "id" | "source" | "copy_status" | "copy_attempts">[]): string[] =>
  rows.filter((r) => r.copy_status != null && copyDemand({ source: r.source, copy_status: r.copy_status, copy_attempts: r.copy_attempts })).map((r) => r.id);

/** work after the answer: next/server after() inside a request; outside one (a script, a task, a golden) in the
 *  background. Never throws. */
function soon(work: () => Promise<unknown>): void {
  const run = () => work().catch((e) => console.warn(`trending (store): ${e instanceof Error ? e.message : String(e)}`));
  try {
    after(run);
  } catch {
    void run();
  }
}

/** A stored row as the source answers it (null = its agency row is not readable). `library` = read from a profile's
 *  library: answered as the library answers it (source profile, the profile), the profile's current models. Pure. */
export function itemOut(row: StoredItemRow, opts: { library?: { handle: string; models?: string[] | null } } = {}): TrendingItem | null {
  const it = readItem(row.raw, undefined, { keepEmpty: true });
  if (!it) return null;
  const models = opts.library?.models ?? row.profile_models ?? it.profile_models;
  const out: TrendingItem = {
    ...it,
    status: row.status === "done" ? "done" : "todo",
    models_done: Array.isArray(row.models_done) ? row.models_done : it.models_done,
    // the reader's media (from the stored agency row — the same files the row's `media` column holds, in the reader's key order)
    media: chooseMedia(it.media, row.files),
    source: opts.library ? "profile" : row.source || it.source,
    ...(opts.library ? { profile: { handle: opts.library.handle } } : {}),
  };
  if (models) out.profile_models = models;
  else delete out.profile_models;
  return out;
}

/** the keyset position: the last row of a page; `total` = the list's count read on its first page, carried along so the
 *  next pages do not count the whole filtered list again (OP4, audit C2) */
export type Keyset = { at: string; id: string; total?: number };
const CURSOR_PREFIX = "k1.";
/** a page's next_cursor (printable ASCII, shape.readQuery's CURSOR_RE) */
export function encodeCursor(k: Keyset): string {
  return CURSOR_PREFIX + Buffer.from(JSON.stringify(k.total === undefined ? [k.at, k.id] : [k.at, k.id, k.total]), "utf8").toString("base64url");
}
/** …and back (null = not ours / unreadable — read as the first page) */
export function decodeCursor(s: string | undefined | null): Keyset | null {
  if (!s || !s.startsWith(CURSOR_PREFIX)) return null;
  try {
    const v = JSON.parse(Buffer.from(s.slice(CURSOR_PREFIX.length), "base64url").toString("utf8")) as unknown;
    if (!Array.isArray(v) || typeof v[0] !== "string" || typeof v[1] !== "string") return null;
    if (!Number.isFinite(Date.parse(v[0])) || !/^[A-Za-z0-9._:-]{1,200}$/.test(v[1])) return null;
    const total = v[2];
    return Number.isSafeInteger(total) && (total as number) >= 0 ? { at: v[0], id: v[1], total: total as number } : { at: v[0], id: v[1] };
  } catch {
    return null;
  }
}
/** The PostgREST or() filter for "after this position" in (agency_created_at desc, id asc) order — the agency's own
*  order (two items of the same second: the smaller id first, as its /trending answers them). Values are quoted
*  (PostgREST reserves "," "." ":" there; ids never hold a quote — ITEM_ID_RE). Pure. */
export function keysetFilter(k: Keyset): string {
  return `agency_created_at.lt."${k.at}",and(agency_created_at.eq."${k.at}",id.gt."${k.id}")`;
}

// ── the reads ──

const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
/** a secondary read that failed (a count): one log line with everything PostgREST said — the page goes on without it */
function softFail(e: { code?: string | null; message: string; details?: string | null; hint?: string | null }, what: string): void {
  console.warn(`trending store: the ${what} failed — code ${e.code ?? "?"}: ${e.message || "(no message)"}${e.details ? ` · ${e.details}` : ""}${e.hint ? ` · ${e.hint}` : ""}`);
}

function storeFail(e: { code?: string | null; message: string; details?: string | null; hint?: string | null }, what: string): never {
  if (MISSING.has(e.code ?? "")) throw new TrendingSourceError(`The trending store isn't set up on this server (${STORE_MIGRATION}).`, 502);
  const why = [e.message || null, e.code ? `code ${e.code}` : null, e.details || null].filter(Boolean).join(" · ") || "no answer from the database";
  throw new TrendingSourceError(`The trending store's ${what} failed (${why}).`, 502);
}

/** the list's filters as PostgREST calls (the same whitelist as shape.readQuery — the route already dropped anything else) */
type Filtered<Q> = Q & {
  eq(c: string, v: unknown): Filtered<Q>;
  neq(c: string, v: unknown): Filtered<Q>;
  gt(c: string, v: unknown): Filtered<Q>;
  gte(c: string, v: unknown): Filtered<Q>;
  is(c: string, v: null): Filtered<Q>;
  contains(c: string, v: string[]): Filtered<Q>;
  in(c: string, v: readonly string[]): Filtered<Q>;
  or(f: string): Filtered<Q>;
};
// TR2's visibility rule (VISIBLE_FILTER, isUnrecoverable) lives in store.ts since TR-10 (the walk's counts read it too)
export { VISIBLE_FILTER, isUnrecoverable };

function trendFilters<Q>(q0: Q, f: TrendingQuery): Filtered<Q> {
  let q = (q0 as Filtered<Q>).neq("source", "profile").is("deleted_at", null).gt("media_count", 0).or(VISIBLE_FILTER);
  if (f.type) q = q.eq("type", f.type);
  const status = f.status ?? "todo";
  if (status !== "all") q = q.eq("status", status);
  if (f.country) q = q.eq("country", f.country);
  if (f.network) q = q.eq("network", f.network);
  if (f.tag) q = q.contains("tags", [f.tag]);
  if (f.model) q = q.contains("models", [f.model]);
  if (f.added_by) q = q.eq("added_by", f.added_by);
  if (f.since) q = q.gte("agency_updated_at", f.since);
  return q;
}

const limitOf = (n: number | undefined): number => (Number.isInteger(n) && n! >= 1 ? Math.min(n!, TRENDING_MAX_LIMIT) : TRENDING_PAGE_SIZE);

/** one page of rows in keyset order (+1 to know whether there is a next page) → the page */
function pageOf(rows: StoredItemRow[], limit: number, out: (r: StoredItemRow) => TrendingItem | null, total?: number): { items: TrendingItem[]; next_cursor: string | null } {
  const more = rows.length > limit;
  const kept = rows.slice(0, limit);
  const last = kept[kept.length - 1];
  return {
    items: kept.map(out).filter((i): i is TrendingItem => i !== null),
    next_cursor: more && last ? encodeCursor({ at: last.agency_created_at, id: last.id, ...(total === undefined ? {} : { total }) }) : null,
  };
}

/** The stored copies of these items' files, for copy.ts (an agency-mode Send of an item the store already copied): per
 *  id, per media index, the file — when copied from the URL the item has now. Highlights (copy.ts gets them as
 *  shape.highlightAsItem — id "<highlight id>.<stamp>") are looked up by their highlight id. */
export async function storedCopiesOf(items: TrendingItem[], admin: SupabaseClient = createAdminClient()): Promise<Map<string, Map<number, { url: string; bytes: number | null }>>> {
  const out = new Map<string, Map<number, { url: string; bytes: number | null }>>();
  const plain = items.filter((i) => i.source !== "highlight");
  const hl = items.filter((i) => i.source === "highlight");
  const take = (it: TrendingItem, files: StoredFile[] | null) => {
    const m = new Map<number, { url: string; bytes: number | null }>();
    it.media.forEach((x, k) => {
      const f = fileFor(files, k, x.url);
      if (f) m.set(k, { url: f.url, bytes: f.bytes });
    });
    if (m.size) out.set(it.id, m);
  };
  if (plain.length) {
    const { data, error } = await admin.from("trending_items").select("id, files").in("id", plain.map((i) => i.id)).not("files", "is", null);
    if (error) throw new Error(error.message);
    const by = new Map(((data ?? []) as { id: string; files: StoredFile[] | null }[]).map((r) => [r.id, r.files]));
    for (const it of plain) take(it, by.get(it.id) ?? null);
  }
  if (hl.length) {
    const base = (id: string) => (id.lastIndexOf(".") > 0 ? id.slice(0, id.lastIndexOf(".")) : id);
    const { data, error } = await admin.from("trending_highlights").select("id, files").in("id", hl.map((i) => base(i.id))).not("files", "is", null);
    if (error) throw new Error(error.message);
    const by = new Map(((data ?? []) as { id: string; files: StoredFile[] | null }[]).map((r) => [r.id, r.files]));
    for (const it of hl) take(it, by.get(base(it.id)) ?? null);
  }
  return out;
}

type ProfileRow = {
  handle: string;
  network: string;
  country: string;
  raw: Record<string, unknown>;
  avatar_url: string | null;
  avatar_key: string | null;
  models: string[] | null;
  stored_reels: number;
  stored_posts: number;
};
/** OP4 (audit C3): All content's FIRST page as the CRM ordered it, kept a minute per filter set and server instance — the
 *  CRM's first answer takes 5–10 s; a revisit, a tab switch back or a second person then paints at once. Only the CRM's
 *  order and stats are kept: the rows (marks, copies, models) are still read from the store on every answer. A next page
 *  (a cursor) always asks the CRM. */
const CRM_FIRST_PAGE_MS = 60_000;
const CRM_FIRST_PAGE_MAX = 50;
const crmFirstPages = new Map<string, { at: number; page: Promise<TrendingFeedPage> }>();
function crmFeedPage(q: FeedQuery): Promise<TrendingFeedPage> {
  if (q.cursor) return agencyFeed(q);
  const key = JSON.stringify(q);
  const hit = crmFirstPages.get(key);
  if (hit && Date.now() - hit.at < CRM_FIRST_PAGE_MS) return hit.page;
  if (crmFirstPages.size >= CRM_FIRST_PAGE_MAX) for (const k of [...crmFirstPages.keys()].slice(0, CRM_FIRST_PAGE_MAX / 2)) crmFirstPages.delete(k);
  const page = agencyFeed(q);
  crmFirstPages.set(key, { at: Date.now(), page });
  // a failed read is never kept
  page.catch(() => {
    if (crmFirstPages.get(key)?.page === page) crmFirstPages.delete(key);
  });
  return page;
}

/** TO1: the light columns the whole list's order reads (order.ts) — its stats; agency_created_at for Newest */
const ORDER_COLS = "id, agency_created_at, stats:raw->stats";
/** TO1: a list's order is kept this long per server instance (a page's Load more re-reads nothing in between) */
const ORDER_TTL_MS = 30_000;
const ORDER_CACHE_MAX = 200;
/** VL1: a library's order also keeps the CRM's live library it was ordered with (the page's items take its stats) and
 *  the items only the CRM holds (answered from its card) */
type Ordered = { at: number; ids: string[]; mult: Map<string, number | null> | null; live?: LiveLibrary | null; crm?: Map<string, LiveEntry> };
const orderCache = new Map<string, Ordered>();
function cachedOrder(key: string): Ordered | null {
  const o = orderCache.get(key);
  return o && Date.now() - o.at < ORDER_TTL_MS ? o : null;
}
function keepOrder(key: string, o: Ordered): void {
  if (orderCache.size >= ORDER_CACHE_MAX) for (const k of [...orderCache.keys()].slice(0, ORDER_CACHE_MAX / 2)) orderCache.delete(k);
  orderCache.set(key, o);
}
const PROFILE_COLS = "handle, network, country, raw, avatar_url, avatar_key, models, stored_reels, stored_posts";
const ownUrl = (key: string | null): string | null => (key ? `${R2_PUBLIC()}/${key}` : null);

type HighlightRow = {
  id: string;
  title: string;
  cover_url: string | null;
  cover_key: string | null;
  original_url: string;
  scraped_at: string | null;
  scraped_by: string;
  media: TrendingHighlightMedia[];
  files: StoredFile[] | null;
};
const HL_COLS = "id, title, cover_url, cover_key, original_url, scraped_at, scraped_by, media, files";

/** a highlight as the source answers it: our copies for the stories already copied, our cover when there is one. Pure. */
export function highlightOut(h: TrendingHighlight, row: Pick<HighlightRow, "files" | "cover_key" | "cover_url"> | null): TrendingHighlight {
  if (!row) return h;
  return {
    ...h,
    cover_url: row.cover_key && row.cover_url === h.cover_url ? ownUrl(row.cover_key) : h.cover_url,
    media: chooseMedia(h.media, row.files),
  };
}

/** All content's page (TH-AC1b): the CRM's items in its order, each the stored row as its library answers it (our
 *  media, the profile's current models) with the CRM's stats; an id the store does not hold yet, or holds with no
 *  readable file, = the CRM's item as read. TR-10: the gallery's visibility rule here too (VISIBLE_FILTER on every other
 *  list) — a row whose files are gone for good (isUnrecoverable) is left out, never drawn with the agency's dead URLs.
 *  Pure. */
export function feedItemsOut(crmItems: readonly FeedItem[], byId: ReadonlyMap<string, StoredItemRow>, modelsOf: (c: FeedItem) => string[] | null): FeedItem[] {
  return crmItems.flatMap((c) => {
    const row = byId.get(c.id);
    if (row && isUnrecoverable(row)) return [];
    const it = row ? itemOut(row, { library: { handle: c.profile_handle, models: modelsOf(c) } }) : null;
    if (!it || !it.media.length) return [c];
    return [{ ...it, ...(c.stats ? { stats: c.stats } : {}), profile_handle: c.profile_handle, profile_network: c.profile_network }];
  });
}

/** OP6: what the Trending view reads of a row — every key of the stored agency row the reader (shape.readItem) turns
 *  into the fields the filters, the counts and the order read, i.e. all but `media` and `caption` (the tile's; they come
 *  with the page's full items). Each key as its own JSON path (`r_<key>`), never `raw` whole, never `files`. */
const LIGHT_KEYS = ["id", "type", "network", "country", "status", "author_handle", "original_url", "tags", "model", "models", "models_done", "added_by", "created_at", "updated_at", "source", "profile", "profile_models", "stats"] as const;
const LIGHT_COLS = `id, agency_created_at, status, models_done, source, profile_handle, profile_models, ${LIGHT_KEYS.map((k) => `r_${k}:raw->${k}`).join(", ")}`;
type LightRow = Pick<StoredItemRow, "id" | "agency_created_at" | "status" | "models_done" | "source" | "profile_handle" | "profile_models"> & { [K in (typeof LIGHT_KEYS)[number] as `r_${K}`]?: unknown };
/** a light row as itemOut reads a stored one: its agency row rebuilt from the paths read (a key the row lacks reads as
 *  null — left out, as absent), no files (no media: the reader keeps the item with `keepEmpty`). Pure. */
export function lightItemRow(r: LightRow): StoredItemRow {
  const raw: Record<string, unknown> = {};
  for (const k of LIGHT_KEYS) {
    const v = r[`r_${k}`];
    if (v !== null && v !== undefined) raw[k] = v;
  }
  return { id: r.id, raw, files: null, status: r.status, models_done: r.models_done, source: r.source, profile_handle: r.profile_handle, profile_models: r.profile_models, agency_created_at: r.agency_created_at };
}

/** every row a filtered query holds, its light columns (ORDER_COLS, LIGHT_COLS), 1 000 at a time in a stable order.
 *  `seek` (a library's read, SV4) = the next page starts at the last row's date instead of skipping what was read: the
 *  database unpacks `raw` for the rows it skips too, so page 3 cost three pages */
async function readAllLight<R = OrderRow>(make: () => unknown, what: string, seek = false): Promise<R[]> {
  const out: R[] = [];
  let last: string | null = null;
  for (let from = 0; ; ) {
    type Ranged = {
      lte(c: string, v: string): Ranged;
      order(c: string, o: { ascending: boolean }): Ranged;
      range(a: number, b: number): PromiseLike<{ data: R[] | null; error: { message: string; code?: string } | null }>;
    };
    const rows = make() as Ranged;
    const { data, error } = await (last ? rows.lte("agency_created_at", last) : rows).order("agency_created_at", { ascending: false }).order("id", { ascending: true }).range(from, from + 999);
    if (error) storeFail(error, what);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
    last = seek ? ((out[out.length - 1] as { agency_created_at?: string | null }).agency_created_at ?? null) : null;
    // (the rows of that very date already read: the only ones to skip)
    from = last ? out.filter((r) => (r as { agency_created_at?: string | null }).agency_created_at === last).length : out.length;
  }
}

/** a profile's library rows (live, a readable file, visible): the ones it owns (profile_handle) + the ones it shares
 *  with another followed profile (a collab reel: one row, kept by the profile that brought it first — store.ts
 *  sharedItemIds), read with `cols` (ORDER_COLS for a page's order, LIGHT_COLS for the view's index). `raw` may be a
 *  function: read only once the own rows are in (libraryHistory.ts — Saved's ↗ reads the same rows) */
export async function readLibraryRows<R extends { id: string }>(
  admin: SupabaseClient,
  p: { handle: string; network: string; raw: unknown | (() => Promise<unknown>) },
  type: "reel" | "carousel",
  cols: string,
): Promise<R[]> {
  const live = <Q,>(b: Q) => (b as Filtered<Q>).eq("network", p.network).eq("type", type).is("deleted_at", null).gt("media_count", 0).or(VISIBLE_FILTER);
  const own = await readAllLight<R>(() => live(admin.from("trending_items").select(cols)).eq("profile_handle", p.handle), "library read", true);
  const raw = typeof p.raw === "function" ? await (p.raw as () => Promise<unknown>)() : p.raw;
  const ownIds = new Set(own.map((r) => r.id));
  const shared = sharedItemIds(raw).filter((id) => !ownIds.has(id));
  const rows = [...own];
  for (let k = 0; k < shared.length; k += 100) {
    const { data, error } = await live(admin.from("trending_items").select(cols)).in("id", shared.slice(k, k + 100));
    if (error) storeFail(error, "library shared read");
    rows.push(...((data ?? []) as unknown as R[]));
  }
  return rows;
}

export function storedSource(
  admin: SupabaseClient = createAdminClient(),
  opts: { ask?: (ids: string[]) => void; live?: (p: { handle: string; network: string; raw?: unknown }) => Promise<LiveProfileLibrary | null> } = {},
): TrendingFeed & TrendingIndexSource {
  const agency = () => (agencyConfigured() ? agencySource() : null);
  /** ask for the copies these rows are waiting for, after the answer (the golden passes its own `ask`) */
  const askFor = (rows: readonly StoredItemRow[]): void => {
    const ids = demandOf(rows);
    if (!ids.length) return;
    if (opts.ask) opts.ask(ids);
    else soon(() => askCopies(admin, ids));
  };

  /** a followed profile (not removed) by handle (+ network) — null = not followed */
  async function profileRow(handle: string, network?: string): Promise<ProfileRow | null> {
    let q = admin.from("trending_profiles").select(PROFILE_COLS).eq("handle", handle).is("removed_at", null);
    if (network) q = q.eq("network", network);
    const { data, error } = await q.order("position", { ascending: true }).limit(1);
    if (error) storeFail(error, "profile read");
    return ((data ?? []) as ProfileRow[])[0] ?? null;
  }

  /** the full rows of `ids` (one page — ≤ 100), in that order */
  async function rowsInOrder(ids: readonly string[]): Promise<StoredItemRow[]> {
    if (!ids.length) return [];
    const { data, error } = await admin.from("trending_items").select(ITEM_READ_COLS).in("id", [...ids]);
    if (error) storeFail(error, "page read");
    const by = new Map(((data ?? []) as StoredItemRow[]).map((r) => [r.id, r]));
    return ids.map((id) => by.get(id)).filter((r): r is StoredItemRow => !!r);
  }

  /** a library's order (order.ts) and its reels' ↗ / ↘ multipliers (LV1: over the profile's WHOLE history, as the CRM
   *  does; unrounded for the order, rounded for the badge), kept ORDER_TTL_MS per instance */
  function orderOfLibrary(key: string, type: "reel" | "carousel", sort: ListSort, rows: readonly OrderRow[], m: Pick<Ordered, "live" | "crm"> = {}): Ordered {
    const samples = type === "reel" ? rows.map(sampleOfRow) : [];
    const mult = type === "reel" ? libraryMultipliersRaw(samples, samples) : null;
    // the CRM's library sort reads likes ÷ views for the engagement nudge
    const o: Ordered = { at: Date.now(), ids: orderIds(rows, sort, { engagement: "likes", ...(mult ? { multipliers: mult } : {}) }), mult, ...m };
    keepOrder(key, o);
    return o;
  }
  /** VL1: the profile's live library from the CRM (libraryLive.ts — kept a minute, waited for at most LIVE_WAIT_MS; null
   *  = the store alone, as before) */
  const liveOf = async (p: ProfileRow, type: "reel" | "carousel"): Promise<LiveLibrary | null> => {
    try {
      const l = await (opts.live ? opts.live(p) : liveWithin(liveProfileLibrary(p)));
      return l?.[type] ?? null;
    } catch {
      return null;
    }
  };
  /** VL1: the library's rows with the CRM's live stats (`patch` writes them into the row's form), and the items only the
   *  CRM holds — an id the store holds but hides (deleted, files gone for good, another profile's) is never one of them.
   *  The check failing = none (the store's rows alone). */
  async function liveMerge<R extends { id: string }>(rows: readonly R[], live: LiveLibrary | null, patch: (r: R, stats: Record<string, unknown>) => R): Promise<{ rows: R[]; crm: Map<string, LiveEntry> }> {
    if (!live) return { rows: [...rows], crm: new Map() };
    const out = rows.map((r) => {
      const s = live.stats.get(r.id);
      return s ? patch(r, s) : r;
    });
    const only = liveOnlyIds(live, new Set(rows.map((r) => r.id)));
    const crm = new Map<string, LiveEntry>();
    if (!only.length) return { rows: out, crm };
    const held = new Set<string>();
    for (let k = 0; k < only.length; k += 100) {
      const { data, error } = await admin.from("trending_items").select("id").in("id", only.slice(k, k + 100));
      if (error) {
        softFail(error, "live library check");
        return { rows: out, crm };
      }
      for (const r of (data ?? []) as { id: string }[]) held.add(r.id);
    }
    for (const id of only) if (!held.has(id)) crm.set(id, live.items.get(id)!);
    return { rows: out, crm };
  }
  /** an item only the CRM holds as an order row (its post date, its stats) */
  const crmOrderRow = (e: LiveEntry): OrderRow => ({ id: e.item.id, agency_created_at: e.item.created_at, stats: e.raw.stats });
  const libraryKey = (p: ProfileRow, type: string, sort: ListSort) => `${p.network}|${p.handle}|${type}|${sort}`;
  /** the library's order: the kept one, else read (ORDER_COLS) */
  async function libraryOrder(p: ProfileRow, type: "reel" | "carousel", sort: ListSort, reuse: boolean): Promise<Ordered> {
    const key = libraryKey(p, type, sort);
    const hit = reuse ? cachedOrder(key) : null;
    if (hit) return hit;
    // VL1: the store's rows and the CRM's live library side by side (the live read never fails the page)
    const [rows, live] = await Promise.all([readLibraryRows<OrderRow>(admin, p, type, ORDER_COLS), liveOf(p, type)]);
    const m = await liveMerge(rows, live, (r, stats) => ({ ...r, stats: mergeStats(r.stats, stats) }));
    return orderOfLibrary(key, type, sort, [...m.rows, ...[...m.crm.values()].map(crmOrderRow)], { live, crm: m.crm });
  }
  /** `ids`' items as a library answers them (the profile's handle and current models; a reel's rounded multiplier), in
   *  that order: a stored row with the CRM's live stats (VL1), an id only the CRM holds from its card, else left out */
  const libraryOut = (p: ProfileRow, o: Ordered, ids: readonly string[], rows: readonly StoredItemRow[]): TrendingItem[] => {
    const by = new Map(rows.map((r) => [r.id, r]));
    const items = ids
      .map((id) => {
        const r = by.get(id);
        if (r) return itemOut(withLiveStats(r, o.live), { library: { handle: p.handle, models: p.models } });
        const c = o.crm?.get(id);
        return c ? crmLibraryItem(c, { handle: p.handle, models: p.models }) : null;
      })
      .filter((i): i is TrendingItem => i !== null);
    const mult = o.mult;
    return mult ? withLibraryViral(items, new Map(items.map((i) => [i.id, roundViral(mult.get(i.id) ?? null)]))) : items;
  };

  /** TO1: a profile's library in `sort`'s order (order.ts) — the WHOLE library ordered first, then answered a page at
   *  a time (an offset cursor). No sort = Newest. */
  async function library(type: "reel" | "carousel", handle: string, q: { network?: string; cursor?: string; limit?: number; sort?: ListSort }): Promise<TrendingProfileReels | null> {
    const p = await profileRow(handle, q.network);
    if (!p) return null;
    const limit = limitOf(q.limit);
    const sort: ListSort = q.sort ?? "newest";
    const o = await libraryOrder(p, type, sort, !!q.cursor);
    const offset = decodeOffset(q.cursor, sort) ?? 0;
    const pageIds = o.ids.slice(offset, offset + limit);
    const data = await rowsInOrder(pageIds);
    askFor(data);
    const items = libraryOut(p, o, pageIds, data);
    return {
      profile: { handle: p.handle, network: p.network, country: p.country },
      items,
      next_cursor: offset + limit < o.ids.length ? encodeOffset(offset + limit, sort) : null,
      total: o.ids.length,
      ...(q.sort ? { sorted: sort } : {}),
    };
  }

  /** TH-AC1b "All content" (feed.ts): the ORDER and the profiles come from the CRM (agency.ts agencyFeed —
   *  GET /api/v1/profiles/feed: it orders the whole list itself; ordering it here — every row of up to 500 profiles
   *  read 1 000 at a time — timed out in production at ~133k Reels). The page's items are then read from the store
   *  like a library's page (rowsInOrder + itemOut: our media, copies, To do / Done marks; the profile's current models),
   *  in the CRM's order, each with the CRM's stats (the numbers it ordered by — its multiplier). An id the store doesn't
   *  hold yet (the mirror's lag), or holds with no readable file, = the CRM's item as read. Round trips a page: 1 CRM
   *  call, then 2 store reads in parallel (the page's rows; the page's profiles — our avatar copy, their models). */
  async function feed(q: FeedQuery): Promise<TrendingFeedPage | "unsupported"> {
    if (!agencyConfigured()) return "unsupported";
    const crm = await crmFeedPage(q);
    const handles = [...new Set(crm.items.map((i) => i.profile_handle))];
    const [data, profs] = await Promise.all([rowsInOrder(crm.items.map((i) => i.id)), pageProfiles(handles)]);
    askFor(data);
    const byId = new Map(data.map((r) => [r.id, r]));
    const items = feedItemsOut(crm.items, byId, (c) => profs.get(profileKey(c.profile_network, c.profile_handle))?.models ?? null);
    const profiles: Record<string, FeedProfile> = {};
    for (const [k, p] of Object.entries(crm.profiles)) profiles[k] = { ...p, avatar_url: ownUrl(profs.get(k)?.avatar_key ?? null) ?? p.avatar_url };
    return { ...crm, items, profiles };
  }

  /** the followed profiles of these handles as the store holds them (our avatar copy, their current models), by
   *  "<network>:<handle>" — a failed read = none (the CRM's avatar, the row's models) */
  async function pageProfiles(handles: readonly string[]): Promise<Map<string, Pick<ProfileRow, "avatar_key" | "models">>> {
    if (!handles.length) return new Map();
    const { data, error } = await admin.from("trending_profiles").select("handle, network, avatar_key, models").in("handle", [...handles]).is("removed_at", null);
    if (error) {
      softFail(error, "All content profiles read");
      return new Map();
    }
    return new Map(((data ?? []) as Pick<ProfileRow, "handle" | "network" | "avatar_key" | "models">[]).map((r) => [profileKey(r.network, r.handle), r]));
  }

  /** a profile's highlights from the table (the agency failed) */
  async function highlightsFromTable(p: ProfileRow): Promise<TrendingProfileHighlights> {
    const { data, error } = await admin.from("trending_highlights").select(HL_COLS).eq("handle", p.handle).eq("network", p.network).is("removed_at", null).order("position", { ascending: true });
    if (error) storeFail(error, "highlights read");
    const highlights = ((data ?? []) as HighlightRow[])
      .filter((r) => Array.isArray(r.media) && r.media.length > 0)
      .map((r) => highlightOut({ id: r.id, title: r.title, cover_url: r.cover_url, original_url: r.original_url, scraped_at: r.scraped_at ?? "", scraped_by: r.scraped_by, media: r.media }, r));
    return { profile: { handle: p.handle, network: p.network, country: p.country }, highlights, total: highlights.length };
  }

  return {
    kind: "agency",
    async index(q: { type: TrendingType; sort: ListSort }): Promise<TrendingIndex> {
      // the Trending tab's whole kind (every Status), its light form, in today's order (the list's own filters and order.ts)
      const rows = await readAllLight<LightRow>(() => trendFilters(admin.from("trending_items").select(LIGHT_COLS), { type: q.type, status: "all" }), "index");
      const by = new Map(rows.map((r) => [r.id, r]));
      const ids = orderIds(rows.map((r) => ({ id: r.id, agency_created_at: r.agency_created_at, stats: r.r_stats })), q.sort);
      return { items: ids.map((id) => itemOut(lightItemRow(by.get(id)!))).filter((i): i is TrendingItem => i !== null), sorted: q.sort };
    },
    /** OP6 PR 3: a followed profile's library whole, its light form, in its order (the page's own read: readLibraryRows +
     *  the same order and multipliers, kept for the next pages' item reads); null = not followed */
    async libraryIndex(q: TrendingLibraryQuery): Promise<TrendingLibraryIndex | null> {
      const p = await profileRow(q.handle, q.network);
      if (!p) return null;
      const type = q.library === "posts" ? "carousel" : "reel";
      // VL1: the CRM's live stats over the light rows, + the items only the CRM holds
      const [read, live] = await Promise.all([readLibraryRows<LightRow>(admin, p, type, LIGHT_COLS), liveOf(p, type)]);
      const { rows, crm } = await liveMerge(read, live, (r, stats) => ({ ...r, r_stats: mergeStats(r.r_stats, stats) }));
      const order = [...rows.map((r) => ({ id: r.id, agency_created_at: r.agency_created_at, stats: r.r_stats })), ...[...crm.values()].map(crmOrderRow)];
      const o = orderOfLibrary(libraryKey(p, type, q.sort), type, q.sort, order, { live, crm });
      const by = new Map(rows.map((r) => [r.id, r]));
      const light = o.ids.flatMap((id) => (by.has(id) ? [lightItemRow(by.get(id)!)] : []));
      return { profile: { handle: p.handle, network: p.network, country: p.country, models: p.models ?? null }, items: libraryOut(p, o, o.ids, light), sorted: q.sort };
    },
    /** OP6 PR 3: the full items of `ids` of that library (≤ 100), in that order, as its page answers them — an id the
     *  library does not hold is left out (never answered under the profile's name); their copies are asked for */
    async libraryItems(q: TrendingLibraryQuery, ids: readonly string[]): Promise<TrendingItem[] | null> {
      const p = await profileRow(q.handle, q.network);
      if (!p) return null;
      const type = q.library === "posts" ? "carousel" : "reel";
      const o = await libraryOrder(p, type, q.sort, true);
      const held = new Set(o.ids);
      const asked = ids.filter((id) => held.has(id));
      const data = await rowsInOrder(asked);
      askFor(data);
      return libraryOut(p, o, asked, data);
    },
    async list(q: TrendingQuery): Promise<TrendingPage> {
      const limit = limitOf(q.limit);
      // TO1: a Sort other than Newest orders the WHOLE filtered list here (order.ts), then answers it page by page; a
      // poll (`since`) stays the keyset read below (the page merges it in place)
      if (q.sort && q.sort !== "newest" && !q.since) {
        const sort = q.sort;
        const { cursor: _c, limit: _l, ...filters } = q;
        void _c;
        void _l;
        const key = `t|${JSON.stringify(filters)}`;
        let o = q.cursor ? cachedOrder(key) : null;
        if (!o) {
          const rows = await readAllLight(() => trendFilters(admin.from("trending_items").select(ORDER_COLS), q), "list");
          o = { at: Date.now(), ids: orderIds(rows, sort), mult: null };
          keepOrder(key, o);
        }
        const offset = decodeOffset(q.cursor, sort) ?? 0;
        const data = await rowsInOrder(o.ids.slice(offset, offset + limit));
        return {
          items: data.map((r) => itemOut(r)).filter((i): i is TrendingItem => i !== null),
          next_cursor: offset + limit < o.ids.length ? encodeOffset(offset + limit, sort) : null,
          total: o.ids.length,
          sorted: sort,
        };
      }
      let pq = trendFilters(admin.from("trending_items").select(ITEM_READ_COLS), q);
      const at = decodeCursor(q.cursor);
      if (at) pq = pq.or(keysetFilter(at));
      // the exact count once per list: on its first page; the next pages carry it in their cursor (OP4, audit C2)
      const carried = at?.total;
      const [rows, count] = await Promise.all([
        pq.order("agency_created_at", { ascending: false }).order("id", { ascending: true }).limit(limit + 1),
        carried === undefined ? trendFilters(admin.from("trending_items").select("id", { count: "exact", head: true }), q) : null,
      ]);
      if (rows.error) storeFail(rows.error, "list");
      // the count never fails the page (PostgREST can fail it with no words while the pool is busy): the rows are the page;
      // the total falls back to them (and is not carried: the next page counts again)
      if (count?.error) softFail(count.error, "count");
      const counted = count && !count.error && count.count != null ? count.count : undefined;
      const total = carried ?? counted;
      const page = pageOf((rows.data ?? []) as StoredItemRow[], limit, (r) => itemOut(r), total);
      return { ...page, total: Math.max(page.items.length, total ?? 0), ...(q.sort === "newest" && !q.since ? { sorted: "newest" as const } : {}) };
    },
    // MH1: the agency's answer comes through its hold (agency.ts meta → metaHold.ts); the table fallback below is never
    // held, so the next load tries the agency again
    async meta(t?: MetaHoldTimings): Promise<TrendingMeta> {
      const a = agency();
      if (a) {
        try {
          return await a.meta(t);
        } catch (e) {
          console.warn(`trending (store): the agency's meta failed (${e instanceof Error ? e.message : String(e)}) — from the table`);
        }
      }
      const { data, error } = await admin
        .from("trending_items")
        .select("country, network, tags, models, added_by")
        .neq("source", "profile")
        .is("deleted_at", null)
        .gt("media_count", 0)
        .or(VISIBLE_FILTER)
        .limit(10_000);
      if (error) storeFail(error, "meta");
      const rows = (data ?? []) as { country: string; network: string; tags: string[]; models: string[]; added_by: string }[];
      const sorted = (s: Iterable<string>) => [...new Set(s)].filter(Boolean).sort((x, y) => x.localeCompare(y));
      return {
        countries: sorted(rows.map((r) => r.country)),
        networks: sorted(rows.map((r) => r.network)),
        tags: sorted(rows.flatMap((r) => r.tags ?? [])).map((slug) => ({ slug, name: slug })),
        models: sorted(rows.flatMap((r) => r.models ?? [])).map((id) => ({ id, name: id })),
        added_by: sorted(rows.map((r) => r.added_by)).map((id) => ({ id, name: id })),
      };
    },
    async get(id) {
      const { data, error } = await admin.from("trending_items").select(ITEM_READ_COLS).eq("id", id).is("deleted_at", null).gt("media_count", 0).limit(1);
      if (error) storeFail(error, "item read");
      const row = ((data ?? []) as StoredItemRow[])[0];
      if (row) askFor([row]);
      return row ? itemOut(row) : null;
    },
    // OL2 (2026-12-14): the chunks of GET_MANY_CHUNK side by side, GET_MANY_LANES at a time (one after the other before:
    // GET /api/originals' 200 ids were two reads in a row, twice). The answers are then taken in CHUNK order, as the
    // one-after-the-other loop took them: the same Map in the same order, the same asks (askFor per chunk, in order), and
    // a failed chunk throws when the loop reaches it (the chunks before it asked for, those after it not; they were read).
    async getMany(ids) {
      const out = new Map<string, TrendingItem>();
      const list = [...new Set(ids)];
      const parts: string[][] = [];
      for (let i = 0; i < list.length; i += GET_MANY_CHUNK) parts.push(list.slice(i, i + GET_MANY_CHUNK));
      type Answer = { rows: StoredItemRow[] } | { error: Parameters<typeof storeFail>[0] } | { thrown: unknown };
      const answers: Answer[] = parts.map(() => ({ rows: [] }));
      await parallel(parts, GET_MANY_LANES, async (part, i) => {
        try {
          const { data, error } = await admin.from("trending_items").select(ITEM_READ_COLS).in("id", part).is("deleted_at", null).gt("media_count", 0);
          answers[i] = error ? { error } : { rows: (data ?? []) as StoredItemRow[] };
        } catch (e) {
          answers[i] = { thrown: e };
        }
      });
      for (const a of answers) {
        if ("thrown" in a) throw a.thrown;
        if ("error" in a) storeFail(a.error, "items read");
        askFor(a.rows);
        for (const r of a.rows) {
          const it = itemOut(r);
          if (it) out.set(it.id, it);
        }
      }
      return out;
    },
    async profiles(t?: ProfilesTimings): Promise<TrendingProfile[]> {
      // the account-type tags from the account-types table (≤ 10 min old — a rename / delete shows here as fast as in
      // the section), joined by network + handle, ∪ the ones /profiles named; the table missing / failing → /profiles' own.
      // W7 P1a (2026-12-13): that read starts BESIDE the rows read (it never depended on them), so the two cost one
      // round, not two. Its failure is caught here, before any await (→ /profiles' own tags, as before; never an
      // unhandled rejection), and its answer is only used when the table has rows (an empty table answers the agency's
      // list, as before). `t` = Server-Timing (lib/trending/profilesTiming.ts), measure only.
      const typesRead: Promise<AccountType[]> = timedPart(t, "types", () => storedAccountTypes(admin)).then(
        (x) => x.types,
        () => [],
      );
      const { data, error } = await timedPart(t, "rows", async () => await admin.from("trending_profiles").select(PROFILE_COLS).is("removed_at", null).order("position", { ascending: true }));
      if (error) storeFail(error, "profiles read");
      const rows = (data ?? []) as ProfileRow[];
      const a = agency();
      if (!rows.length && a) return a.profiles();
      const types = await typesRead;
      return rows
        .map((r): TrendingProfile | null => {
          const p = readProfile({ ...r.raw, handle: r.handle, network: r.network });
          if (!p) return null;
          const tags = profileTypesOf(p, types);
          const { account_types: _own, ...rest } = p;
          void _own;
          return { ...rest, ...(tags ? { account_types: tags } : {}), avatar_url: ownUrl(r.avatar_key) ?? p.avatar_url, stored_reels: r.stored_reels, stored_posts: r.stored_posts };
        })
        .filter((p): p is TrendingProfile => p !== null);
    },
    // the table, synced first when older than 10 minutes (one sync at a time; a failed one answers the table)
    async accountTypes() {
      try {
        const got = await accountTypesFresh(admin);
        return { account_types: got.types, source: "agency", as_of: got.as_of };
      } catch (e) {
        throw new TrendingSourceError(`The account types didn't load (${e instanceof Error ? e.message : String(e)}).`, 502);
      }
    },
    profileReels: (handle, q) => library("reel", handle, q),
    profilePosts: (handle, q) => library("carousel", handle, q),
    feed,
    async profileHighlights(handle, q) {
      const a = agency();
      if (a) {
        let page: TrendingProfileHighlights | null | undefined;
        try {
          page = await a.profileHighlights(handle, q);
        } catch (e) {
          console.warn(`trending (store): @${handle}'s highlights from the agency failed (${e instanceof Error ? e.message : String(e)}) — from the table`);
        }
        // null = the agency does not follow it (404): what we hold still answers (KP1 — a profile restored here, or one
        // the CRM no longer lists, keeps its highlights); a profile we do not hold stays null below
        if (page) {
          // store what the agency answered (never fails the read) and queue its copies
          try {
            const w = await upsertHighlights(admin, { handle: page.profile.handle, network: page.profile.network || "instagram" }, page.highlights);
            if (w.pending.length) await enqueueCopies(admin, w.pending, "highlights");
          } catch (e) {
            console.warn(`trending (store): @${handle}'s highlights were not stored (${e instanceof Error ? e.message : String(e)})`);
          }
          const ids = page.highlights.map((h) => h.id);
          const { data } = ids.length ? await admin.from("trending_highlights").select("id, files, cover_key, cover_url").in("id", ids) : { data: [] };
          const by = new Map(((data ?? []) as Pick<HighlightRow, "id" | "files" | "cover_key" | "cover_url">[]).map((r) => [r.id, r]));
          return { ...page, highlights: page.highlights.map((h) => highlightOut(h, by.get(h.id) ?? null)) };
        }
      }
      const p = await profileRow(handle, q.network);
      if (!p || p.network !== "instagram") return null;
      return highlightsFromTable(p);
    },
    async setStatus(id, status) {
      const a = agency();
      if (!a) return "unsupported";
      const r = await a.setStatus(id, status);
      if (r === "ok") {
        const { error } = await admin.from("trending_items").update({ status }).eq("id", id);
        if (error) console.warn(`trending (store): ${id}'s status was not written to the row (${error.message})`);
      }
      return r;
    },
    async setModelsDone(id, names) {
      const a = agency();
      if (!a) return "unsupported";
      const r = await a.setModelsDone(id, names);
      if (r === "ok") {
        const { error } = await admin.from("trending_items").update({ models_done: names }).eq("id", id);
        if (error) console.warn(`trending (store): ${id}'s done-by list was not written to the row (${error.message})`);
      }
      return r;
    },
  };
}
