// Trending — the store's walk: what the Trigger.dev task trending-reconcile runs — daily at 05:00 UTC (the agency checks
// its profiles once a day, and its webhook is sent once with no retry: this walk is what makes the store complete) and,
// with { full: true }, the backfill (npm run trending:backfill). SERVER-ONLY.
//   1. /api/v1/trending?status=all — incremental: since the newest stored trend's agency_updated_at (− 10 min); full:
//      every page. Each page read with shape.readItem (the one reader) and written with store.upsertItems.
//   2. /api/v1/profiles → store.planProfiles: the /profiles fields + etag kept, a changed etag marks the library dirty
//      (the mirror refreshes it within the hour). A profile no longer listed is KEPT visible (KP1, Adam 2026-12-05:
//      content we collected never disappears by itself — only the CRM's profile.deleted, a user's removal, hides one).
//   3. per profile, /reels and /posts newest first — incremental: page until a whole page is already known and
//      unchanged, at most 20 pages per library per run; full: to the end.
//   4. per Instagram profile, /highlights (no webhook exists for them).
//   5. the counts on each profile (stored_reels / stored_posts), then — a FULL walk only, and only for the parts it read
//      to the end — the items it no longer saw are COUNTED (seen_at older than the walk's start stays as the "last seen"
//      marker) and KEPT visible (KP1). No walk hides anything; only the CRM's item.deleted / profile.deleted do.
//   6. enqueueCopies for every pending + failed (< 3 attempts) TREND (source <> 'profile') and highlight, and every avatar
//      not copied yet. Never a library item (lazy, or pending / failed with source 'profile' — copied on demand,
//      store.ts askCopies); the rows it left are counted in the log line (copies_skipped).
//   7. the trending_sync row: the counts, the errors in words.
//   8. a walk that stored ≥ 1 new trend (step 1) rings the open Trending pages once (live.ts ringTrendingLive, event
//      "walk" — never throws; a failure is one log line).
// One profile's failure never stops the walk (its error is recorded, the next profile goes on).
// Resume (a full walk): the sync row's `cursor` is written after every page — { walk_started_at, trends: "done" |
// <cursor>, libs_done: […], at: { lib, cursor } }. A full walk that finds an unfinished backfill younger than
// RESUME_WINDOW_MS takes its cursor over (that row is closed "resumed by <id>") — so a re-run, or Trigger.dev's retry of a
// task that died, starts where the last one stopped and still counts only what the WHOLE walk did not see.
// `maxItems` (a bounded walk, for a dev check): stop reading once that many items were read.
// walkLibrary and refreshHighlights are shared with the mirror's library refresh (mirror.ts), which passes seen "stale"
// and counts what it did not see with countUnreadLibrary (the ids it read); countUnseenLibrary (the stamp) is the full walk's.
// VL1 (2026-12-20): the mirror refreshes a library from ONE answer first (readSyncLibrary / storeSyncLibrary — the CRM's
// GET /api/v1/sync/profiles/{id}?full=1, every item with its etag), and walks the pages only when that answer fails.

import type { SupabaseClient } from "@supabase/supabase-js";
import { agencyGet } from "@/lib/trending/agency";
import { readHighlights, readItem, readProfile } from "@/lib/trending/shape";
import { MAX_COPY_ATTEMPTS, VISIBLE_FILTER, dbError, enqueueCopies, upsertHighlights, upsertItems, upsertProfiles, type CopyKind, type ReadContext, type SeenStamp, type UpsertCounts } from "@/lib/trending/store";
import { ringTrendingLive } from "@/lib/trending/live";
import type { TrendingItem, TrendingProfile, TrendingProfileLibrary } from "@/lib/trending/types";

export type WalkOptions = { full?: boolean; maxItems?: number };
export type WalkResult = {
  syncId: string | null;
  kind: "backfill" | "reconcile";
  resumed: boolean;
  items_seen: number;
  items_new: number;
  items_changed: number;
  skipped: number;
  profiles: number;
  highlights: number;
  /** a full walk's items no longer seen — KEPT visible (KP1), counted only */
  unseen_kept: number;
  copies_queued: number;
  /** the library rows step 6 left to their ask — lazy, and pending / failed with source 'profile' (null = the count failed) */
  copies_skipped: { lazy: number | null; library: number | null };
  errors: string[];
  ms: number;
};

/** an incremental library walk reads at most this many pages per library per run */
export const INCREMENTAL_PAGES = 20;
const PAGE = 100;
/** the incremental `since` starts this much before the newest stamp stored (a clock skew, a same-second write) */
const SINCE_MARGIN_MS = 10 * 60_000;
/** an unfinished backfill younger than this is resumed by the next full walk */
export const RESUME_WINDOW_MS = 3 * 24 * 3600_000;

export type WalkCursor = { walk_started_at: string; trends: "done" | string | null; libs_done: string[]; at: { lib: string; cursor: string } | null };

export type WalkDeps = {
  get: (path: string) => Promise<unknown | null>;
  enqueue: (admin: SupabaseClient, ids: string[], kind: CopyKind) => Promise<number>;
  log: (line: string) => void;
  now: () => number;
};
const realDeps: WalkDeps = { get: agencyGet, enqueue: (a, ids, kind) => enqueueCopies(a, ids, kind), log: (l) => console.info(l), now: () => Date.now() };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const why = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 300);
const libKey = (p: Pick<TrendingProfile, "network" | "handle">, lib: TrendingProfileLibrary): string => `${p.network}:${p.handle}:${lib}`;

/** a page of the agency's items → the readable ones with their raw rows, and how many were not readable */
export function readPage(data: unknown): { entries: { item: TrendingItem; raw: unknown }[]; unreadable: number; next: string | null } {
  const d = obj(data);
  const raw = Array.isArray(d.items) ? d.items : [];
  const entries: { item: TrendingItem; raw: unknown }[] = [];
  for (const r of raw) {
    const item = readItem(r, undefined, { keepEmpty: true });
    if (item) entries.push({ item, raw: r });
  }
  return { entries, unreadable: raw.length - entries.length, next: typeof d.next_cursor === "string" && d.next_cursor ? d.next_cursor : null };
}

export async function reconcile(admin: SupabaseClient, opts: WalkOptions = {}, d: WalkDeps = realDeps): Promise<WalkResult> {
  const t0 = d.now();
  const full = !!opts.full;
  const kind = full ? "backfill" : "reconcile";
  const res: WalkResult = { syncId: null, kind, resumed: false, items_seen: 0, items_new: 0, items_changed: 0, skipped: 0, profiles: 0, highlights: 0, unseen_kept: 0, copies_queued: 0, copies_skipped: { lazy: null, library: null }, errors: [], ms: 0 };
  const iso = (ms: number) => new Date(ms).toISOString();
  const budgetLeft = () => !opts.maxItems || res.items_seen < opts.maxItems;
  /** a page's size: 100, or what a bounded walk has left */
  const pageSize = () => String(opts.maxItems ? Math.max(1, Math.min(PAGE, opts.maxItems - res.items_seen)) : PAGE);

  // ── the sync row (+ the resume) ──
  let cursor: WalkCursor = { walk_started_at: iso(t0), trends: null, libs_done: [], at: null };
  if (full) {
    const { data, error } = await admin
      .from("trending_sync")
      .select("id, cursor, started_at")
      .eq("kind", "backfill")
      .is("finished_at", null)
      .gte("started_at", iso(t0 - RESUME_WINDOW_MS))
      .order("started_at", { ascending: false })
      .limit(1);
    if (error) throw dbError(error, "sync read");
    const prev = (data ?? [])[0] as { id: string; cursor: WalkCursor | null } | undefined;
    if (prev?.cursor?.walk_started_at) {
      cursor = { ...prev.cursor, libs_done: Array.isArray(prev.cursor.libs_done) ? prev.cursor.libs_done : [] };
      res.resumed = true;
    }
    const ins = await admin.from("trending_sync").insert({ kind, cursor }).select("id").single();
    if (ins.error) throw dbError(ins.error, "sync write");
    res.syncId = (ins.data as { id: string }).id;
    if (prev) await admin.from("trending_sync").update({ finished_at: iso(d.now()), error: `resumed by ${res.syncId}` }).eq("id", prev.id);
  } else {
    const ins = await admin.from("trending_sync").insert({ kind }).select("id").single();
    if (ins.error) throw dbError(ins.error, "sync write");
    res.syncId = (ins.data as { id: string }).id;
  }
  const save = async (extra: Obj = {}) => {
    const { error } = await admin
      .from("trending_sync")
      .update({ items_seen: res.items_seen, items_new: res.items_new, items_changed: res.items_changed, copies_queued: res.copies_queued, ...(full ? { cursor } : {}), ...extra })
      .eq("id", res.syncId!);
    if (error) d.log(`trending walk: the sync row was not written (${error.message})`);
  };
  const count = (c: { seen: number; new: number; changed: number }, unreadable: number) => {
    res.items_seen += c.seen;
    res.items_new += c.new;
    res.items_changed += c.changed;
    res.skipped += unreadable;
  };

  // ── 1. the trends ──
  let trendsComplete = cursor.trends === "done";
  let trendsNew = 0; // for step 8
  if (!trendsComplete && budgetLeft()) {
    try {
      let since = "";
      if (!full) {
        const { data, error } = await admin.from("trending_items").select("agency_updated_at").neq("source", "profile").order("agency_updated_at", { ascending: false }).limit(1);
        if (error) throw dbError(error, "since read");
        const newest = (data ?? [])[0] as { agency_updated_at: string } | undefined;
        if (newest) since = iso(Date.parse(newest.agency_updated_at) - SINCE_MARGIN_MS);
      }
      let at: string | null = full && typeof cursor.trends === "string" ? cursor.trends : null;
      for (;;) {
        const sp = new URLSearchParams({ status: "all", limit: pageSize() });
        if (since) sp.set("since", since);
        if (at) sp.set("cursor", at);
        const page = readPage(await d.get(`/api/v1/trending?${sp}`));
        const c = await upsertItems(admin, page.entries, { source: "telegram" }, undefined, { seen: full ? "always" : "stale" });
        trendsNew += c.new;
        count(c, page.unreadable);
        at = page.next;
        if (full) cursor.trends = at;
        await save();
        if (!at) {
          trendsComplete = true;
          break;
        }
        if (!budgetLeft()) break;
      }
      if (trendsComplete) cursor.trends = "done";
    } catch (e) {
      res.errors.push(`trends: ${why(e)}`);
    }
  }

  // ── 2. the profiles ──
  let profiles: TrendingProfile[] = [];
  try {
    const raw = obj(await d.get("/api/v1/profiles")).profiles;
    const listed = (Array.isArray(raw) ? raw : []).map((r) => ({ profile: readProfile(r), raw: r })).filter((x): x is { profile: TrendingProfile; raw: unknown } => x.profile !== null);
    const pr = await upsertProfiles(admin, listed);
    // the guard's words (a short answer) go into the sync row; unlisted profiles are kept either way (KP1)
    if (pr.guard) res.errors.push(pr.guard);
    profiles = listed.map((x) => x.profile);
    res.profiles = profiles.length;
  } catch (e) {
    res.errors.push(`profiles: ${why(e)}`);
  }

  // ── 3. the libraries ──
  const libsComplete = new Set(cursor.libs_done);
  for (const p of profiles) {
    for (const lib of ["reels", "posts"] as const) {
      const key = libKey(p, lib);
      if (libsComplete.has(key) || !budgetLeft()) continue;
      try {
        const { complete } = await walkLibrary(admin, p, lib, d.get, {
          full,
          from: full && cursor.at?.lib === key ? cursor.at.cursor : null,
          pageSize,
          budgetLeft,
          onPage: (c, unreadable, next) => {
            count(c, unreadable);
            if (full) cursor.at = next ? { lib: key, cursor: next } : null;
          },
          onNext: full ? () => save() : undefined,
        });
        if (complete) {
          libsComplete.add(key);
          if (full) cursor.libs_done = [...libsComplete];
        }
        if (full) await save();
      } catch (e) {
        res.errors.push(`@${p.handle} ${lib}: ${why(e)}`);
      }
    }
  }

  // ── 4. the highlights ──
  for (const p of profiles) {
    if (p.network !== "instagram") continue;
    try {
      const h = await refreshHighlights(admin, p, d.get);
      if (h) res.highlights += h.listed;
    } catch (e) {
      res.errors.push(`@${p.handle} highlights: ${why(e)}`);
    }
  }

  // ── 5. the counts, and a full walk's deletions ──
  for (const p of profiles) {
    try {
      const n = async (type: string) => {
        const { count: c, error } = await admin
          .from("trending_items")
          .select("id", { count: "exact", head: true })
          .eq("profile_handle", p.handle)
          .eq("network", p.network)
          .eq("type", type)
          .is("deleted_at", null)
          // TR-10: what the library shows (stored.ts libraryRows: a readable file, visible) — the card's count = the tab's
          .gt("media_count", 0)
          .or(VISIBLE_FILTER);
        if (error) throw dbError(error, "count");
        return c ?? 0;
      };
      const { error } = await admin.from("trending_profiles").update({ stored_reels: await n("reel"), stored_posts: await n("carousel") }).eq("handle", p.handle).eq("network", p.network);
      if (error) throw dbError(error, "counts write");
    } catch (e) {
      res.errors.push(`@${p.handle} counts: ${why(e)}`);
    }
  }
  // KP1 (Adam, 2026-12-05): what a full walk no longer saw stays VISIBLE — counted for the log, never hidden
  if (full && !opts.maxItems) {
    try {
      if (trendsComplete) {
        const { count: c, error } = await admin
          .from("trending_items")
          .select("id", { count: "exact", head: true })
          .is("deleted_at", null)
          .lt("seen_at", cursor.walk_started_at)
          .neq("source", "profile");
        if (error) throw dbError(error, "count unseen trends");
        res.unseen_kept += c ?? 0;
      }
      for (const p of profiles) {
        for (const lib of ["reels", "posts"] as const) {
          if (!libsComplete.has(libKey(p, lib))) continue;
          res.unseen_kept += await countUnseenLibrary(admin, p, lib, cursor.walk_started_at);
        }
      }
    } catch (e) {
      res.errors.push(`unseen count: ${why(e)}`);
    }
  }

  // ── 6. the copies (eager only) ──
  try {
    const q = await queueCopies(admin, d);
    res.copies_queued += q.tasks;
    res.copies_skipped = q.skipped;
  } catch (e) {
    res.errors.push(`copies: ${why(e)}`);
  }

  // ── 7. the sync row ──
  const finished = !full || opts.maxItems || (trendsComplete && profiles.every((p) => libsComplete.has(libKey(p, "reels")) && libsComplete.has(libKey(p, "posts"))));
  res.ms = d.now() - t0;
  await save({ ...(finished ? { finished_at: iso(d.now()), ...(full ? { cursor: null } : {}) } : {}), error: res.errors.length ? res.errors.join(" · ").slice(0, 4000) : null });
  d.log(
    `trending walk (${kind}${res.resumed ? ", resumed" : ""}${opts.maxItems ? `, ≤ ${opts.maxItems} items` : ""}): ${res.items_seen} seen, ${res.items_new} new, ${res.items_changed} changed, ` +
      `${res.profiles} profiles, ${res.highlights} highlights, ${res.unseen_kept} no longer seen (kept), ${res.copies_queued} copy tasks, ${res.errors.length} errors, ${Math.round(res.ms / 1000)} s`,
  );
  // ── 8. the doorbell ──
  if (trendsNew > 0) await ringTrendingLive(admin, "walk", d.log);
  return res;
}

// ── the per-library code, shared with the mirror ──

export type LibraryWalkOptions = {
  /** to the end (a backfill, the mirror's refresh); else incremental: until a whole page is already known as is, at most
   *  INCREMENTAL_PAGES pages */
  full: boolean;
  /** the cursor to resume from (a backfill's) */
  from?: string | null;
  /** a page's size (the walk's: 100, or what a bounded walk has left) */
  pageSize?: () => string;
  /** false → stop after this page (a bounded walk) */
  budgetLeft?: () => boolean;
  /** each page once written: its counts, its unreadable rows, the next cursor (null = the last page) */
  onPage?: (c: UpsertCounts, unreadable: number, next: string | null) => void;
  /** before reading the next page (the backfill saves its cursor here) */
  onNext?: () => Promise<void>;
  /** the stamp the items are written with (seen_at — the mirror's replacement compares against it); default now */
  nowIso?: () => string;
  /** how an unchanged row's seen_at is written; default: full → "always" (the resumable full walk counts what it did
   *  not see by the stamp: its ids do not survive a resume), else "stale". The mirror's refresh passes "stale" with
   *  `read` and counts with countUnreadLibrary (OP6, 12-08). */
  seen?: SeenStamp;
  /** every id the walk read, added page by page */
  read?: Set<string>;
};

/** One followed profile's library (/reels or /posts), newest first, every page read with readPage and written with
 *  store.upsertItems (source "profile", the profile's handle). → complete (the last page was read) and whether the agency
 *  answered 404 (no longer followed). Throws on a failed read or write (the caller records it). */
export async function walkLibrary(
  admin: SupabaseClient,
  p: Pick<TrendingProfile, "handle" | "network">,
  lib: TrendingProfileLibrary,
  get: (path: string) => Promise<unknown | null>,
  o: LibraryWalkOptions,
): Promise<{ complete: boolean; notFollowed: boolean }> {
  const ctx: ReadContext = { source: "profile", handle: p.handle };
  let at: string | null = o.from ?? null;
  for (let pages = 0; o.full || pages < INCREMENTAL_PAGES; pages++) {
    const sp = new URLSearchParams({ network: p.network, limit: o.pageSize?.() ?? String(PAGE) });
    if (at) sp.set("cursor", at);
    const data = await get(`/api/v1/profiles/${encodeURIComponent(p.handle)}/${lib}?${sp}`);
    if (data === null) return { complete: false, notFollowed: true }; // no longer followed (404)
    const page = readPage(data);
    const c = await upsertItems(admin, page.entries, ctx, o.nowIso?.(), { seen: o.seen ?? (o.full ? "always" : "stale") });
    for (const e of page.entries) o.read?.add(e.item.id);
    at = page.next;
    o.onPage?.(c, page.unreadable, at);
    if (!at) return { complete: true, notFollowed: false };
    if (!o.full && page.entries.length > 0 && c.unchanged === c.seen) break; // a whole page already known as is
    if (o.budgetLeft && !o.budgetLeft()) break;
    await o.onNext?.();
  }
  return { complete: false, notFollowed: false };
}

export type HighlightCounts = { listed: number; new: number; changed: number; unlisted: number; pending: string[] };

/** One Instagram profile's highlights (/highlights — no cursor, the whole set), written with store.upsertHighlights (the
 *  ones gone from the answer are counted and KEPT visible — KP1). → the counts, or null when the agency answered 404. */
export async function refreshHighlights(
  admin: SupabaseClient,
  p: Pick<TrendingProfile, "handle">,
  get: (path: string) => Promise<unknown | null>,
  nowIso?: string,
): Promise<HighlightCounts | null> {
  const data = await get(`/api/v1/profiles/${encodeURIComponent(p.handle)}/highlights?network=instagram`);
  if (data === null) return null;
  return storeHighlights(admin, p, data, nowIso);
}

/** a /highlights-shaped answer ({ profile, highlights }) written (refreshHighlights; the mirror's sync answer) */
async function storeHighlights(admin: SupabaseClient, p: Pick<TrendingProfile, "handle">, data: unknown, nowIso?: string): Promise<HighlightCounts> {
  const page = readHighlights(data, p.handle, "instagram");
  const w = await upsertHighlights(admin, { handle: page.profile.handle || p.handle, network: "instagram" }, page.highlights, nowIso);
  return { listed: page.highlights.length, ...w };
}

// ── VL1 (2026-12-20): a library from ONE answer ──

/** the rows one upsertItems call writes from a sync answer (it reads our state 200 at a time itself) */
export const SYNC_WRITE_CHUNK = 500;
export type SyncLibraryAnswer = { reels: { item: TrendingItem; raw: unknown }[]; posts: { item: TrendingItem; raw: unknown }[]; highlights: unknown[] | null; unreadable: number };

/** GET /api/v1/sync/profiles/{id}?full=1's answer → the library's entries (null = not one: no reels / posts list). Every
 *  Reel and post is the very object of /api/v1/profiles/{handle}/reels | posts (etag included) except `profile_models`,
 *  which /reels adds (the profile's models — `models`) and the sync route does not: added here, so the row the mirror
 *  writes is the row the walk writes. Pure. */
export function readSyncLibrary(data: unknown, models: readonly string[] | null): SyncLibraryAnswer | null {
  const d = obj(data);
  if (!Array.isArray(d.reels) || !Array.isArray(d.posts)) return null;
  const reels = readPage({ items: d.reels.map((r) => ({ ...obj(r), profile_models: [...(models ?? [])] })) });
  const posts = readPage({ items: d.posts });
  return { reels: reels.entries, posts: posts.entries, highlights: Array.isArray(d.highlights) ? d.highlights : null, unreadable: reels.unreadable + posts.unreadable };
}

/** The mirror's library refresh from a sync answer (readSyncLibrary): its reels and posts written with store.upsertItems
 *  exactly as walkLibrary writes a page (source "profile", the profile's handle, seen "stale") — the writer compares each
 *  item's etag with ours, so only the new and changed ones are written —, every id added to `read`; an Instagram
 *  profile's highlights from the same answer (none in it → /highlights, as before). → the highlights' counts (null = the
 *  agency answered /highlights 404). Throws on a failed write (the caller records it). */
export async function storeSyncLibrary(
  admin: SupabaseClient,
  p: Pick<TrendingProfile, "handle" | "network">,
  lib: SyncLibraryAnswer,
  get: (path: string) => Promise<unknown | null>,
  o: { nowIso: () => string; read: { reels: Set<string>; posts: Set<string> }; onPage?: (c: UpsertCounts) => void },
): Promise<HighlightCounts | null | undefined> {
  const ctx: ReadContext = { source: "profile", handle: p.handle };
  for (const kind of ["reels", "posts"] as const) {
    const all = lib[kind];
    for (let k = 0; k < all.length; k += SYNC_WRITE_CHUNK) {
      const part = all.slice(k, k + SYNC_WRITE_CHUNK);
      const c = await upsertItems(admin, part, ctx, o.nowIso(), { seen: "stale" });
      for (const e of part) o.read[kind].add(e.item.id);
      o.onPage?.(c);
    }
  }
  if (p.network !== "instagram") return undefined;
  if (lib.highlights) return storeHighlights(admin, p, { profile: { handle: p.handle, network: "instagram" }, highlights: lib.highlights }, o.nowIso());
  return refreshHighlights(admin, p, get, o.nowIso());
}

/** A library's items a walk to the end did not see (seen_at older than `beforeIso`; source 'profile' — a trend it once
 *  posted is the trends' business): COUNTED, never hidden (KP1, Adam 2026-12-05 — a reel deleted or made private on its
 *  network stays in our gallery with its last media and stats; seen_at is its "last seen" marker). → how many. */
export async function countUnseenLibrary(admin: SupabaseClient, p: Pick<TrendingProfile, "handle" | "network">, lib: TrendingProfileLibrary, beforeIso: string): Promise<number> {
  const { count: c, error } = await admin
    .from("trending_items")
    .select("id", { count: "exact", head: true })
    .is("deleted_at", null)
    .lt("seen_at", beforeIso)
    .eq("source", "profile")
    .eq("profile_handle", p.handle)
    .eq("network", p.network)
    .eq("type", lib === "reels" ? "reel" : "carousel");
  if (error) throw dbError(error, "count unseen library");
  return c ?? 0;
}

/** a page of the id read below (PostgREST answers at most 1 000 rows a request) */
export const UNREAD_PAGE = 1000;
/** The mirror's refresh (OP6, 12-08: it stamps seen_at only when stale): a library's live rows its walk to the end did
 *  not read — countUnseenLibrary's scope (source 'profile', handle, network, type, not deleted), by the ids in `read`
 *  instead of the stamp. The two agree except for a row another writer (the webhook) stamped during the refresh: the
 *  stamp count leaves it out, this one counts it. Only after a walk read to the end. → how many. */
export async function countUnreadLibrary(admin: SupabaseClient, p: Pick<TrendingProfile, "handle" | "network">, lib: TrendingProfileLibrary, read: ReadonlySet<string>): Promise<number> {
  let n = 0;
  for (let from = 0; ; from += UNREAD_PAGE) {
    const { data, error } = await admin
      .from("trending_items")
      .select("id")
      .is("deleted_at", null)
      .eq("source", "profile")
      .eq("profile_handle", p.handle)
      .eq("network", p.network)
      .eq("type", lib === "reels" ? "reel" : "carousel")
      .order("id")
      .range(from, from + UNREAD_PAGE - 1);
    if (error) throw dbError(error, "read library ids");
    const rows = (data ?? []) as { id: string }[];
    for (const r of rows) if (!read.has(r.id)) n++;
    if (rows.length < UNREAD_PAGE) return n;
  }
}

/** the due filter: pending, or failed with attempts left (PostgREST or()) */
export const DUE_FILTER = `copy_status.eq.pending,and(copy_status.eq.failed,copy_attempts.lt.${MAX_COPY_ATTEMPTS})`;

/** every pending + failed (< MAX_COPY_ATTEMPTS) row of a table, queued (pages of 1 000) — for the items, the TRENDS only
*  (source <> 'profile') → the ids queued and the tasks asked for */
async function queueDue(admin: SupabaseClient, d: WalkDeps, table: "trending_items" | "trending_highlights", kind: CopyKind): Promise<{ ids: number; tasks: number }> {
  const out = { ids: 0, tasks: 0 };
  for (let from = 0; ; from += 1000) {
    let q = admin.from(table).select("id").or(DUE_FILTER);
    q = table === "trending_items" ? q.is("deleted_at", null).neq("source", "profile") : q.is("removed_at", null);
    const { data, error } = await q.order("id", { ascending: true }).range(from, from + 999);
    if (error) throw dbError(error, "due read");
    const ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
    out.ids += ids.length;
    if (ids.length) out.tasks += await d.enqueue(admin, ids, kind);
    if (ids.length < 1000) return out;
  }
}

/** what step 6 did: the ids queued per kind, the tasks asked for, the library rows left to their ask */
export type CopyQueueResult = { trends: number; highlights: number; avatars: number; tasks: number; skipped: { lazy: number | null; library: number | null } };

/** Step 6: the eager copies — the trends' and the highlights' pending + failed rows, the avatars not copied yet —
*  queued through `d.enqueue`; the library rows (lazy; pending / failed with source 'profile') are NOT queued, only
*  counted (a failed count is null, never an error). One log line. Exported for the dry run (enqueue faked). */
export async function queueCopies(admin: SupabaseClient, d: Pick<WalkDeps, "enqueue" | "log">): Promise<CopyQueueResult> {
  const items = await queueDue(admin, d as WalkDeps, "trending_items", "items");
  const hl = await queueDue(admin, d as WalkDeps, "trending_highlights", "highlights");
  const { data, error } = await admin.from("trending_profiles").select("handle, network").not("avatar_url", "is", null).is("avatar_key", null).is("removed_at", null);
  if (error) throw dbError(error, "avatars read");
  const avatars = ((data ?? []) as { handle: string; network: string }[]).map((r) => `${r.network}:${r.handle}`);
  const avTasks = avatars.length ? await d.enqueue(admin, avatars, "avatars") : 0;
  const count = async (build: () => PromiseLike<{ count: number | null; error: { message: string } | null }>): Promise<number | null> => {
    try {
      const r = await build();
      return r.error ? null : (r.count ?? 0);
    } catch {
      return null;
    }
  };
  const skipped = {
    lazy: await count(() => admin.from("trending_items").select("id", { count: "exact", head: true }).eq("copy_status", "lazy").is("deleted_at", null)),
    library: await count(() => admin.from("trending_items").select("id", { count: "exact", head: true }).or(DUE_FILTER).eq("source", "profile").is("deleted_at", null)),
  };
  const out: CopyQueueResult = { trends: items.ids, highlights: hl.ids, avatars: avatars.length, tasks: items.tasks + hl.tasks + avTasks, skipped };
  const n = (x: number | null) => (x === null ? "?" : String(x));
  d.log(
    `trending walk: copies — ${out.trends} trends, ${out.highlights} highlights, ${out.avatars} avatars queued (${out.tasks} tasks); ` +
      `skipped ${n(skipped.lazy)} lazy + ${n(skipped.library)} pending/failed library rows (copied on demand)`,
  );
  return out;
}
