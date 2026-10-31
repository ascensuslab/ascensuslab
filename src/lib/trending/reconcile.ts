// Trending — the store's walk (T1, 2026-10-14; BRIEF §5): what the Trigger.dev task trending-reconcile runs — daily at
// 05:00 UTC (the agency checks its profiles once a day, and its webhook is sent once with no retry: this walk is what
// makes the store complete) and, with { full: true }, the backfill (npm run trending:backfill). SERVER-ONLY.
//   1. /api/v1/trending?status=all — incremental: since the newest stored trend's agency_updated_at (− 10 min); full:
//      every page. Each page read with shape.readItem (the one reader) and written with store.upsertItems.
//   2. /api/v1/profiles → every profile upserted, removed_at for a handle no longer listed.
//   3. per profile, /reels and /posts newest first — incremental: page until a whole page is already known and
//      unchanged, at most 20 pages per library per run; full: to the end.
//   4. per Instagram profile, /highlights (no webhook exists for them).
//   5. the counts on each profile (stored_reels / stored_posts), then — a FULL walk only, and only for the parts it read
//      to the end — deleted_at on the items it no longer saw (seen_at older than the walk's start; the rows and their
//      files stay). The incremental walk never deletes.
//   6. enqueueCopies for every pending + failed (< 3 attempts) TREND (source <> 'profile') and highlight, and every avatar
//      not copied yet. CP1 (2026-10-17): never a library item (lazy, or pending / failed with source 'profile' — copied
//      on demand, store.ts askCopies); the rows it left are counted in the log line (copies_skipped).
//   7. the trending_sync row: the counts, the errors in words.
//   8. RT1 (2026-10-31, docs/TRENDING.md "Live (RT1)"): a walk that stored ≥ 1 new trend (step 1) rings the open Trending
//      pages once (live.ts ringTrendingLive, event "walk" — never throws; a failure is one log line).
// One profile's failure never stops the walk (its error is recorded, the next profile goes on).
// Resume (a full walk): the sync row's `cursor` is written after every page — { walk_started_at, trends: "done" |
// <cursor>, libs_done: […], at: { lib, cursor } }. A full walk that finds an unfinished backfill younger than
// RESUME_WINDOW_MS takes its cursor over (that row is closed "resumed by <id>") — so a re-run, or Trigger.dev's retry of a
// task that died, starts where the last one stopped and still deletes only what the WHOLE walk did not see.
// `maxItems` (a bounded walk — the dev check of BRIEF §8): stop reading once that many items were read.
// SY1 (2026-10-31, the mirror — mirror.ts; docs/TRENDING.md "The mirror (SY1)"): the per-library walk (walkLibrary), a
// profile's highlights (refreshHighlights) and the deletion of what a library walk to the end did not see
// (deleteUnseenLibrary) are factored out — the walk's steps 3 / 4 / 5 and the mirror's library refresh run the same code.
// Step 2 goes through store.planProfiles: the /profiles fields + etag kept, a changed etag marks the library dirty (the
// mirror refreshes it within the hour), and a removal waits for the 50 % guard and cascades (library items deleted_at,
// highlights removed_at — soft).

import type { SupabaseClient } from "@supabase/supabase-js";
import { agencyGet } from "@/lib/trending/agency";
import { readHighlights, readItem, readProfile } from "@/lib/trending/shape";
import { MAX_COPY_ATTEMPTS, dbError, enqueueCopies, upsertHighlights, upsertItems, upsertProfiles, type CopyKind, type ReadContext, type UpsertCounts } from "@/lib/trending/store";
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
  deleted: number;
  copies_queued: number;
  /** CP1: the library rows step 6 left to their ask — lazy, and pending / failed with source 'profile' (null = the count failed) */
  copies_skipped: { lazy: number | null; library: number | null };
  errors: string[];
  ms: number;
};

/** an incremental library walk reads at most this many pages per library per run (BRIEF §5) */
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
  const res: WalkResult = { syncId: null, kind, resumed: false, items_seen: 0, items_new: 0, items_changed: 0, skipped: 0, profiles: 0, highlights: 0, deleted: 0, copies_queued: 0, copies_skipped: { lazy: null, library: null }, errors: [], ms: 0 };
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
  let trendsNew = 0; // RT1 (step 8)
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
        const c = await upsertItems(admin, page.entries, { source: "telegram" });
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
    // SY1: a removal held back by the 50 % guard is said in the sync row's words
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
          .is("deleted_at", null);
        if (error) throw dbError(error, "count");
        return c ?? 0;
      };
      const { error } = await admin.from("trending_profiles").update({ stored_reels: await n("reel"), stored_posts: await n("carousel") }).eq("handle", p.handle).eq("network", p.network);
      if (error) throw dbError(error, "counts write");
    } catch (e) {
      res.errors.push(`@${p.handle} counts: ${why(e)}`);
    }
  }
  if (full && !opts.maxItems) {
    const now = iso(d.now());
    try {
      if (trendsComplete) {
        const { data, error } = await admin.from("trending_items").update({ deleted_at: now }).is("deleted_at", null).lt("seen_at", cursor.walk_started_at).neq("source", "profile").select("id");
        if (error) throw dbError(error, "delete trends");
        res.deleted += data?.length ?? 0;
      }
      for (const p of profiles) {
        for (const lib of ["reels", "posts"] as const) {
          if (!libsComplete.has(libKey(p, lib))) continue;
          res.deleted += await deleteUnseenLibrary(admin, p, lib, cursor.walk_started_at, now);
        }
      }
    } catch (e) {
      res.errors.push(`deletions: ${why(e)}`);
    }
  }

  // ── 6. the copies (eager only — CP1) ──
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
      `${res.profiles} profiles, ${res.highlights} highlights, ${res.deleted} deleted, ${res.copies_queued} copy tasks, ${res.errors.length} errors, ${Math.round(res.ms / 1000)} s`,
  );
  // ── 8. the doorbell (RT1) ──
  if (trendsNew > 0) await ringTrendingLive(admin, "walk", d.log);
  return res;
}

// ── the per-library code, shared with the mirror (SY1) ───────────────────────────────────────────────────────────────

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
    const c = await upsertItems(admin, page.entries, ctx, o.nowIso?.());
    at = page.next;
    o.onPage?.(c, page.unreadable, at);
    if (!at) return { complete: true, notFollowed: false };
    if (!o.full && page.entries.length > 0 && c.unchanged === c.seen) break; // a whole page already known as is
    if (o.budgetLeft && !o.budgetLeft()) break;
    await o.onNext?.();
  }
  return { complete: false, notFollowed: false };
}

/** One Instagram profile's highlights (/highlights — no cursor, the whole set), written with store.upsertHighlights (the
 *  ones gone from the answer get removed_at — the set is replaced). → the counts, or null when the agency answered 404. */
export async function refreshHighlights(
  admin: SupabaseClient,
  p: Pick<TrendingProfile, "handle">,
  get: (path: string) => Promise<unknown | null>,
  nowIso?: string,
): Promise<{ listed: number; new: number; changed: number; removed: number; pending: string[] } | null> {
  const data = await get(`/api/v1/profiles/${encodeURIComponent(p.handle)}/highlights?network=instagram`);
  if (data === null) return null;
  const page = readHighlights(data, p.handle, "instagram");
  const w = await upsertHighlights(admin, { handle: page.profile.handle || p.handle, network: "instagram" }, page.highlights, nowIso);
  return { listed: page.highlights.length, ...w };
}

/** deleted_at for a library's items a walk to the end did not see (seen_at older than `beforeIso`; source 'profile' — a
 *  trend it once posted is the trends' business). The rows and their files stay. → how many were marked. */
export async function deleteUnseenLibrary(admin: SupabaseClient, p: Pick<TrendingProfile, "handle" | "network">, lib: TrendingProfileLibrary, beforeIso: string, nowIso: string): Promise<number> {
  const { data, error } = await admin
    .from("trending_items")
    .update({ deleted_at: nowIso })
    .is("deleted_at", null)
    .lt("seen_at", beforeIso)
    .eq("source", "profile")
    .eq("profile_handle", p.handle)
    .eq("network", p.network)
    .eq("type", lib === "reels" ? "reel" : "carousel")
    .select("id");
  if (error) throw dbError(error, "delete library");
  return data?.length ?? 0;
}

/** the due filter: pending, or failed with attempts left (PostgREST or()) */
export const DUE_FILTER = `copy_status.eq.pending,and(copy_status.eq.failed,copy_attempts.lt.${MAX_COPY_ATTEMPTS})`;

/** every pending + failed (< MAX_COPY_ATTEMPTS) row of a table, queued (pages of 1 000) — for the items, the TRENDS only
 *  (source <> 'profile', CP1) → the ids queued and the tasks asked for */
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

/** Step 6 (CP1): the eager copies — the trends' and the highlights' pending + failed rows, the avatars not copied yet —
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
