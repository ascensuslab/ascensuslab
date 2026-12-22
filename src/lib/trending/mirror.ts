// Trending — THE MIRROR (docs/TRENDING.md "The mirror"). SERVER-ONLY. What the Trigger.dev task trending-mirror runs
// every hour (trending-mirror-hourly, at :17): our store becomes an exact, self-healing, READ-ONLY mirror of the agency's
// Trend Hub. The agency's contract: GET /api/v1/sync lists everything that exists, with an etag per object — "id missing
// or etag different → refetch and overwrite; id on your side but not in the list → delete on your side; a profile whose
// etag changed → refetch its library and REPLACE it; compare etags, never dates". Ours, since KP1
// (Adam, 2026-12-05: "content we collected never disappears from our gallery by itself"): NOTHING is hidden because the
// agency stopped listing it — a trend, a library item, a highlight or a profile no longer listed stays visible with its
// last media and stats (counted in the logs; seen_at = its last sighting). Only the webhook's item.deleted /
// profile.deleted (fired by the CRM for a user's deletion) hide a row — soft; the rows and the files stay.
//   a. GET /api/v1/sync. No generated_at, or one of the four lists missing → ABORT: the sync row says so, nothing else is
//      written.
//   b. trends: every listed id we lack, hold under no / another etag, hold deleted, or hold as a library row → read from
//      the agency's PAGED LIST (GET /api/v1/trending?status=all&limit=100, ≤ LIST_PAGES pages; the items carry their
//      etag) → store.upsertItems with `force` (the agency's current version — the date order is not consulted; an etag
//      that now equals ours = unchanged, not written). Only the ids the pages lack and the rechecks (below) go to
//      GET /api/v1/trending/{id} — slow (≈ 20 s, past agency.ts' 15 s timeout), hence the list first — at most PER_ID_MAX
//      a run, PER_ID_CONCURRENCY at a time; the rest DEFERRED to the next hour (counted, named in the cursor).
//      The step stops issuing requests after TREND_BUDGET_MS. Ours not listed (source <> 'profile', live) → KEPT (KP1);
//      one that also sits in a profile's library (profile_handle) is refetched instead — a 404 keeps it, a library answer
//      moves it back to its library. A refetch that fails (or is deferred, or a list page that fails) is recorded and the
//      row left as it is: nothing is ever deleted because a fetch failed.
//   c. profiles: one GET /api/v1/profiles → store.planProfiles (every field + etag + raw; the library dirty rule —
//      store.libraryDirty; a profile neither /sync nor /profiles lists is KEPT visible with its library and
//      highlights — KP1; counted).
//   d. libraries: ≤ LIBRARIES_PER_RUN dirty profiles, the oldest mark first, LIBRARY_LANES at a time, none started after
//      LIBRARY_BUDGET_MS — VL1 (2026-12-20): first ONE answer, GET /api/v1/sync/profiles/{id}?full=1 (the whole library,
//      every item with its etag — reconcile.ts readSyncLibrary / storeSyncLibrary: the writer writes only the new and
//      changed items; the highlights from the same answer); that answer failing (404, unreadable, a timeout) → as before,
//      /reels and /posts to the end and /highlights through the daily walk's own code (reconcile.ts walkLibrary /
//      refreshHighlights). Dirty marks: /sync's library_etag (step c — the CRM changes it whenever a library file is
//      rewritten, e.g. its views re-read; the webhook's profile.updated carries none). The library's items this refresh did not see and the highlights no longer listed are
//      KEPT visible (KP1 — countUnreadLibrary counts them by the ids the refresh read; an unchanged row's seen_at is
//      stamped only when stale, store.seenWrites); success → library_dirty_at null; a failure leaves it dirty (the next
//      hour tries again).
//   e. account types: one GET /api/v1/account-types → accountTypes.planAccountTypes / writeAccountTypes (etag; soft
//      removal).
//   f. model briefs: one GET /api/v1/model-briefs → store.planModelBriefs / writeModelBriefs (raw + etag; deleted_at).
//   g. the copies of the trends and highlights this run left pending queued (eager, as the webhook does — a library item
//      stays lazy); one live ring ("walk") when ≥ 1 trend was created; one log line per collection; one trending_sync row
//      (kind 'mirror': items_* = the trends, cursor = every collection's counts and the guards' words).
// The guard, per collection (b, c, e, f): a list holding under half of what we hold live removes nothing that run — the
// words go into the sync row. Each step stands alone: one that fails is recorded and the next goes on.
// opts.dryRun: the lists read and every plan computed and logged — NOTHING written (the sync row included), nothing
// refetched (the plan says what would be), nothing queued, no ring. opts.full: every listed trend refetched whatever its
// etag (a repair run); the rest as always.

import type { SupabaseClient } from "@supabase/supabase-js";
import { agencyGet } from "@/lib/trending/agency";
import { parallel } from "@/lib/parallel";
import { inTrendingTab, readEtag, readItem, readProfile } from "@/lib/trending/shape";
import {
  MIRROR_MIGRATION,
  dbError,
  enqueueCopies,
  guardBlocks,
  guardWords,
  planModelBriefs,
  planProfiles,
  readModelBriefStates,
  readModelBriefs,
  readProfileStates,
  sy1Read,
  upsertItems,
  writeModelBriefs,
  writeProfiles,
  type CopyKind,
  type ProfileState,
} from "@/lib/trending/store";
import { ACCOUNT_TYPES_PATH, planAccountTypes, readAccountTypeRows, readAccountTypes, writeAccountTypes } from "@/lib/trending/accountTypes";
import { countUnreadLibrary, readPage, readSyncLibrary, refreshHighlights, storeSyncLibrary, walkLibrary } from "@/lib/trending/reconcile";
import { ringTrendingLive } from "@/lib/trending/live";
import type { TrendingItem, TrendingProfile } from "@/lib/trending/types";

export const MIRROR_TASK_ID = "trending-mirror";
export const SYNC_PATH = "/api/v1/sync";
/** the trends' paged list: at most this many pages of TREND_PAGE a run */
export const LIST_PAGES = 10;
export const TREND_PAGE = 100;
/** the per-id GETs (the ids the list lacks + the rechecks): at most this many a run, this many at once — the agency's
*  /api/v1/trending/{id} can take ≈ 20 s (agency.ts gives up at 15 s) */
export const PER_ID_MAX = 8;
export const PER_ID_CONCURRENCY = 2;
/** step b issues no request once it is this old (the list + ≤ 8 per-id GETs fit well inside; c–g are a GET each) */
export const TREND_BUDGET_MS = 6 * 60_000;
/** libraries refreshed per run (the oldest dirty mark first) — VL1 (2026-12-20): 10 → 60. A library is now ONE CRM call
 *  (GET /api/v1/sync/profiles/{id}?full=1) instead of a walk of its pages, and the CRM marks ≈ 500 libraries dirty a day
 *  (their views re-read): 10 an hour never caught up. 60 an hour, LIBRARY_LANES at a time, inside LIBRARY_BUDGET_MS */
export const LIBRARIES_PER_RUN = 60;
/** libraries refreshed at once (≤ 3 CRM calls in flight) */
export const LIBRARY_LANES = 3;
/** VL1: one followed profile's whole library with every item's etag (the CRM's per-library sync route) */
export const syncLibraryPath = (id: string): string => `/api/v1/sync/profiles/${encodeURIComponent(id)}?full=1`;
/** no library refresh starts once the run is this old (the task's maxDuration is 900 s) */
export const LIBRARY_BUDGET_MS = 10 * 60_000;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const why = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 300);
const chunks = <T,>(list: readonly T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
};

// ── /api/v1/sync (pure) ──

export type SyncEntry = { id: string; etag: string | null };
export type SyncProfile = SyncEntry & { handle: string; network: string; library_etag?: string | null };
export type SyncList = {
  generated_at: string;
  trending: SyncEntry[];
  profiles: SyncProfile[];
  account_types: SyncEntry[];
  model_briefs: SyncEntry[];
  /** entries without a usable id (a string of 1–200) */
  skipped: number;
};
export const SYNC_LISTS = ["trending", "profiles", "account_types", "model_briefs"] as const;

/** The sync answer → the four lists, or why it is not one (no generated_at, a list missing — the run aborts on it). */
export function readSync(data: unknown): SyncList | { error: string } {
  const d = obj(data);
  const gen = typeof d.generated_at === "string" && Number.isFinite(Date.parse(d.generated_at)) ? d.generated_at : null;
  const missing = SYNC_LISTS.filter((k) => !Array.isArray(d[k]));
  if (!gen || missing.length) {
    const what = [...(gen ? [] : ["no generated_at"]), ...missing.map((k) => `no ${k} list`)].join(", ");
    return { error: `the sync answer is malformed (${what}) — nothing written` };
  }
  let skipped = 0;
  const read = (k: (typeof SYNC_LISTS)[number]) =>
    (d[k] as unknown[]).flatMap((r) => {
      const o = obj(r);
      const id = (typeof o.id === "string" ? o.id : typeof o.id === "number" ? String(o.id) : "").trim();
      if (!id || id.length > 200) {
        skipped++;
        return [];
      }
      return [{ o, e: { id, etag: readEtag(o.etag) } }];
    });
  const profiles = read("profiles").map(({ o, e }): SyncProfile => {
    const fromId = /^([a-z][a-z0-9_-]{0,23}):(.+)$/.exec(e.id);
    return {
      ...e,
      handle: (str(o.handle).trim() || fromId?.[2] || "").replace(/^@/, ""),
      network: (str(o.network).trim().toLowerCase() || fromId?.[1]) ?? "",
      // the per-library etag: only when the entry carries the key — its presence is the switch
      ...("library_etag" in o ? { library_etag: readEtag(o.library_etag) } : {}),
    };
  });
  return {
    generated_at: gen,
    trending: read("trending").map((x) => x.e),
    profiles,
    account_types: read("account_types").map((x) => x.e),
    model_briefs: read("model_briefs").map((x) => x.e),
    skipped,
  };
}

// ── the trends (pure plan) ──

/** our row of a listed trend, as the plan needs it (etag undefined = not read: phase-bv not applied) */
export type TrendState = { id: string; etag?: string | null; deleted_at: string | null; source: string; profile_handle: string | null };
export type FetchReason = "new" | "no etag" | "etag" | "deleted" | "library" | "full";
export type TrendsPlan = {
  /** the listed ids to refetch, and why */
  fetch: { id: string; why: FetchReason }[];
  /** ours not listed — KEPT visible (KP1, Adam 2026-12-05: content we collected never disappears by itself; only the
   *  CRM's item.deleted — a user's deletion — hides a trend). Counted, never written. Empty under the guard. */
  unlisted: string[];
  /** ours not listed that also sit in a library (profile_handle) → refetched first: a library answer moves it back; a 404
   *  keeps it as it is (KP1) */
  recheck: string[];
  listed: number;
  live: number;
  guard: string | null;
};

/** The trends rule (pure): see the header, step b. */
export function planTrends(listed: readonly SyncEntry[], ours: ReadonlyMap<string, TrendState>, live: readonly Pick<TrendState, "id" | "profile_handle">[], opts: { full?: boolean } = {}): TrendsPlan {
  const fetch: TrendsPlan["fetch"] = [];
  const ids = new Set<string>();
  for (const e of listed) {
    if (ids.has(e.id)) continue;
    ids.add(e.id);
    const o = ours.get(e.id);
    const reason: FetchReason | null = !o
      ? "new"
      : o.deleted_at
        ? "deleted"
        : o.source === "profile"
          ? "library"
          : opts.full
            ? "full"
            : o.etag == null
              ? "no etag"
              : o.etag !== e.etag
                ? "etag"
                : null;
    if (reason) fetch.push({ id: e.id, why: reason });
  }
  const gone = live.filter((r) => !ids.has(r.id));
  const guard = gone.length > 0 && (ids.size === 0 || guardBlocks(ids.size, live.length)) ? guardWords("trends", ids.size, live.length) : null;
  return {
    fetch,
    unlisted: guard ? [] : gone.filter((r) => !r.profile_handle).map((r) => r.id),
    recheck: guard ? [] : gone.filter((r) => r.profile_handle).map((r) => r.id),
    listed: ids.size,
    live: live.length,
    guard,
  };
}

/** what a fetch list holds, by reason ("299 no etag", "3 etag · 1 new") */
const reasons = (fetch: TrendsPlan["fetch"]): string => {
  const by = new Map<string, number>();
  for (const f of fetch) by.set(f.why, (by.get(f.why) ?? 0) + 1);
  return [...by].map(([k, n]) => `${n} ${k}`).join(" · ");
};

// ── the store's reads ──

const TREND_STATE_COLS = "id, etag, deleted_at, source, profile_handle";

/** our rows of these ids (any state) */
export async function readTrendStates(admin: SupabaseClient, ids: readonly string[]): Promise<Map<string, TrendState>> {
  const out = new Map<string, TrendState>();
  for (const part of chunks(ids, 200)) {
    const { data, error } = await sy1Read("trending_items", TREND_STATE_COLS, (cols) => admin.from("trending_items").select(cols).in("id", part));
    if (error) throw dbError(error, "trends read");
    for (const r of (data ?? []) as unknown as TrendState[]) out.set(r.id, r);
  }
  return out;
}

/** Our live trends (source <> 'profile', deleted_at null), read through the indexes the table has — a plain `source <>
*  'profile'` scan of the whole table passes PostgREST's 8 s statement timeout: the trends index (live, with a file —
*  any source), then the source index one source at a time for the rows with no file (every source the first read met,
*  + telegram). */
export async function readLiveTrends(admin: SupabaseClient, alsoSources: readonly string[] = []): Promise<Pick<TrendState, "id" | "profile_handle" | "source">[]> {
  type Row = Pick<TrendState, "id" | "profile_handle" | "source">;
  const out = new Map<string, Row>();
  const pages = async (build: (from: number) => PromiseLike<{ data: unknown; error: { code?: string | null; message: string } | null }>) => {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await build(from);
      if (error) throw dbError(error, "live trends read");
      const rows = (data ?? []) as Row[];
      for (const r of rows) if (r.source !== "profile") out.set(r.id, r);
      if (rows.length < 1000) return;
    }
  };
  await pages((from) =>
    admin
      .from("trending_items")
      .select("id, profile_handle, source")
      .neq("source", "profile")
      .is("deleted_at", null)
      .gt("media_count", 0)
      .order("agency_created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + 999),
  );
  const sources = new Set(["telegram", ...alsoSources, ...[...out.values()].map((r) => r.source)].filter((s) => s && s !== "profile"));
  for (const src of sources) {
    await pages((from) =>
      admin
        .from("trending_items")
        .select("id, profile_handle, source")
        .eq("source", src)
        .is("deleted_at", null)
        .order("agency_created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, from + 999),
    );
  }
  return [...out.values()];
}

// ── the run ──

export type MirrorOptions = { dryRun?: boolean; full?: boolean };
export type MirrorDeps = {
  /** one GET of the agency's API, the answer raw (404 → null; any other failure throws) */
  get: (path: string) => Promise<unknown | null>;
  now: () => number;
  log: (line: string) => void;
  /** the live doorbell (live.ts ringTrendingLive "walk" — never throws) */
  ring: (admin: SupabaseClient) => Promise<unknown>;
  /** the eager copies (store.enqueueCopies) */
  enqueue: (admin: SupabaseClient, ids: string[], kind: CopyKind) => Promise<number>;
};
export const realMirrorDeps: MirrorDeps = {
  get: agencyGet,
  now: () => Date.now(),
  log: (l) => console.info(l),
  ring: (a) => ringTrendingLive(a, "walk"),
  enqueue: (a, ids, kind) => enqueueCopies(a, ids, kind),
};

export type MirrorResult = {
  syncId: string | null;
  dryRun: boolean;
  /** why the run stopped before step b (a malformed /sync, the sync log refusing kind 'mirror') — null when it ran */
  aborted: string | null;
  generated_at: string | null;
  trends: {
    listed: number;
    live: number;
    fetch: number;
    /** the fetch list by reason ("299 no etag") */
    fetch_why: string;
    recheck: number;
    /** ours the agency no longer lists (kept visible — KP1) */
    unlisted: number;
    /** the list's pages read; the fetch ids found there; the per-id GETs issued; the ids left to the next hour */
    pages: number;
    found_in_list: number;
    per_id: number;
    deferred: number;
    /** the first deferred ids and why (the cap, the budget) */
    deferred_ids: string[];
    deferred_why: string | null;
    fetched: number;
    new: number;
    changed: number;
    unchanged: number;
    failed: number;
    /** ours no longer listed (+ the rechecks answered 404): KEPT visible, nothing written (KP1) */
    unlisted_kept: number;
    guard: string | null;
  } | null;
  profiles: {
    listed: number;
    sync_listed: number;
    new: number;
    changed: number;
    first_etag: number;
    dirty: number;
    /** live profiles neither /sync nor /profiles lists — KEPT visible with their library and highlights (KP1) */
    unlisted: number;
    /** the sync payload carries library_etag (the dirty rule switched to it) */
    library_etag: boolean;
    guard: string | null;
  } | null;
  libraries: {
    /** dirty profiles waiting (before this run's refreshes) */
    dirty: number;
    /** "network:handle" of the ones this run takes (or would take) */
    picked: string[];
    refreshed: number;
    failed: number;
    items_new: number;
    items_changed: number;
    /** library items a refresh to the end no longer saw — KEPT visible (KP1) */
    items_unseen_kept: number;
    /** highlights the answer no longer lists — KEPT visible (KP1) */
    highlights_unlisted_kept: number;
    /** VL1: refreshed from the one sync answer / by walking the pages (that answer failed) */
    from_sync: number;
    walked: number;
  } | null;
  account_types: { listed: number; sync_listed: number; new: number; changed: number; revived: number; to_remove: number; removed: number; skipped: number; guard: string | null } | null;
  model_briefs: { listed: number; sync_listed: number; new: number; changed: number; revived: number; to_delete: number; deleted: number; skipped: number; guard: string | null } | null;
  copies_queued: number;
  rang: boolean;
  errors: string[];
  ms: number;
};

const emptyResult = (dryRun: boolean): MirrorResult => ({
  syncId: null,
  dryRun,
  aborted: null,
  generated_at: null,
  trends: null,
  profiles: null,
  libraries: null,
  account_types: null,
  model_briefs: null,
  copies_queued: 0,
  rang: false,
  errors: [],
  ms: 0,
});

/** One mirror run (see the header). Never throws: every failure is in `errors` / `aborted` (and the sync row). */
export async function mirror(admin: SupabaseClient, opts: MirrorOptions = {}, deps: Partial<MirrorDeps> = {}): Promise<MirrorResult> {
  const d: MirrorDeps = { ...realMirrorDeps, ...deps };
  const dry = !!opts.dryRun;
  const t0 = d.now();
  const iso = (ms = d.now()) => new Date(ms).toISOString();
  const res = emptyResult(dry);
  const tag = dry ? "trending mirror (dry run)" : "trending mirror";
  const err = (what: string, e: unknown) => {
    const line = `${what}: ${why(e)}`;
    res.errors.push(line);
    d.log(`${tag}: ${line}`);
  };

  // ── the sync row (never in a dry run) ──
  if (!dry) {
    const ins = await admin.from("trending_sync").insert({ kind: "mirror" }).select("id").single();
    if (ins.error) {
      // the kind check must allow 'mirror' (phase-bv): otherwise nothing can be recorded — and nothing is written
      res.aborted = ins.error.code === "23514" || /kind/.test(ins.error.message) ? `the sync log refuses kind 'mirror' (${MIRROR_MIGRATION})` : `the sync row was not written (${ins.error.message})`;
      d.log(`${tag}: ${res.aborted} — nothing done`);
      res.ms = d.now() - t0;
      return res;
    }
    res.syncId = (ins.data as { id: string }).id;
  }
  const close = async () => {
    res.ms = d.now() - t0;
    if (dry || !res.syncId) return;
    const t = res.trends;
    const { error } = await admin
      .from("trending_sync")
      .update({
        finished_at: iso(),
        items_seen: t?.listed ?? 0,
        items_new: t?.new ?? 0,
        items_changed: t?.changed ?? 0,
        copies_queued: res.copies_queued,
        cursor: {
          generated_at: res.generated_at,
          trends: res.trends,
          profiles: res.profiles,
          libraries: res.libraries,
          account_types: res.account_types,
          model_briefs: res.model_briefs,
          rang: res.rang,
          ms: res.ms,
        },
        error: res.aborted ?? (res.errors.length ? res.errors.join(" · ").slice(0, 4000) : null),
      })
      .eq("id", res.syncId);
    if (error) d.log(`${tag}: the sync row was not written (${error.message})`);
  };

  // ── a. the list ──
  let sync: SyncList;
  try {
    const got = readSync(await d.get(SYNC_PATH));
    if ("error" in got) {
      res.aborted = got.error;
      d.log(`${tag}: ${got.error}`);
      await close();
      return res;
    }
    sync = got;
  } catch (e) {
    res.aborted = `GET ${SYNC_PATH} failed (${why(e)}) — nothing written`;
    d.log(`${tag}: ${res.aborted}`);
    await close();
    return res;
  }
  res.generated_at = sync.generated_at;
  if (sync.skipped) d.log(`${tag}: ${sync.skipped} sync entries without a usable id skipped`);

  const pendingTrends: string[] = [];
  const pendingHighlights: string[] = [];
  let created = 0;

  // ── b. the trends ──
  try {
    const ours = await readTrendStates(admin, sync.trending.map((e) => e.id));
    const live = await readLiveTrends(admin, [...new Set([...ours.values()].map((r) => r.source))]);
    const plan = planTrends(sync.trending, ours, live, { full: opts.full });
    const t: NonNullable<MirrorResult["trends"]> = {
      listed: plan.listed,
      live: plan.live,
      fetch: plan.fetch.length,
      fetch_why: reasons(plan.fetch),
      recheck: plan.recheck.length,
      unlisted: plan.unlisted.length,
      pages: 0,
      found_in_list: 0,
      per_id: 0,
      deferred: 0,
      deferred_ids: [],
      deferred_why: null,
      fetched: 0,
      new: 0,
      changed: 0,
      unchanged: 0,
      failed: 0,
      unlisted_kept: 0,
      guard: plan.guard,
    };
    res.trends = t;
    if (plan.guard) res.errors.push(plan.guard);
    const stepStart = d.now();
    const inBudget = () => d.now() - stepStart < TREND_BUDGET_MS;
    const failures: string[] = [];

    // 1. the paged list (a read — the dry run reads it too): the fetch ids it holds are written from it
    const fromList = new Map<string, { item: TrendingItem; raw: unknown }>();
    if (plan.fetch.length) {
      let cursor: string | null = null;
      for (let page = 0; page < LIST_PAGES; page++) {
        if (!inBudget()) {
          failures.push(`the list stopped at page ${page + 1} (the step's ${TREND_BUDGET_MS / 60_000} minutes are spent)`);
          break;
        }
        const sp = new URLSearchParams({ status: "all", limit: String(TREND_PAGE) });
        if (cursor) sp.set("cursor", cursor);
        try {
          const pg = readPage(await d.get(`/api/v1/trending?${sp}`));
          t.pages++;
          for (const e of pg.entries) fromList.set(e.item.id, e);
          cursor = pg.next;
        } catch (e) {
          // the rest go by id, within the cap and the budget — a failed page never deletes anything
          failures.push(`the list's page ${page + 1} failed (${why(e)})`);
          break;
        }
        if (!cursor) break;
      }
    }
    const write: { item: TrendingItem; raw: unknown }[] = [];
    const stragglers: string[] = [];
    for (const f of plan.fetch) {
      const hit = fromList.get(f.id);
      if (!hit) {
        stragglers.push(f.id);
        continue;
      }
      t.found_in_list++;
      // an etag that now equals ours: nothing to write (a deleted row / a library row is written whatever its etag)
      const o = ours.get(f.id);
      if ((f.why === "etag" || f.why === "full") && o?.etag != null && readEtag(obj(hit.raw).etag) === o.etag) t.unchanged++;
      else write.push(hit);
    }
    // 2. by id: the ids the pages lack, then the rechecks — ≤ PER_ID_MAX, the rest deferred to the next hour
    const queue = [...stragglers.map((id) => ({ id, recheck: false })), ...plan.recheck.map((id) => ({ id, recheck: true }))];
    const perId = queue.slice(0, PER_ID_MAX);
    const deferred = queue.slice(PER_ID_MAX).map((j) => j.id);
    let deferredWhy = deferred.length ? `${PER_ID_MAX} by id a run` : "";

    if (dry) {
      t.per_id = perId.length;
      t.deferred = deferred.length;
      t.deferred_ids = deferred.slice(0, 10);
      t.deferred_why = deferredWhy || null;
      if (failures.length) res.errors.push(`trends: ${failures.join("; ")}`);
      d.log(
        `${tag}: trends ${t.listed} listed · ${t.live} live here · ${t.fetch} to fetch${t.fetch ? ` (${t.fetch_why})` : ""} — ${t.found_in_list} in the list (${t.pages} pages), ` +
          `${t.per_id} by id, ${t.deferred} deferred · ${t.unlisted} no longer listed (kept)${t.recheck ? ` · ${t.recheck} to recheck (also in a library)` : ""}${plan.guard ? ` — ${plan.guard}` : ""}`,
      );
    } else {
      // KP1: what the agency no longer lists stays visible — counted, never hidden
      const unlisted = [...plan.unlisted];
      // the list's items, in batches (a trend's copy is eager; a created trend rings)
      for (const part of chunks(write, 100)) {
        for (const group of [part.filter((e) => inTrendingTab(e.item)), part.filter((e) => !inTrendingTab(e.item))]) {
          if (!group.length) continue;
          try {
            const c = await upsertItems(admin, group, { source: "telegram" }, iso(), { force: true });
            t.fetched += c.seen;
            t.new += c.new;
            t.changed += c.changed;
            t.unchanged += c.unchanged;
            if (inTrendingTab(group[0].item)) {
              pendingTrends.push(...c.pending);
              created += c.new;
            }
          } catch (e) {
            t.failed += group.length;
            failures.push(`${group.length} from the list: ${why(e)}`);
          }
        }
      }
      await parallel(perId, PER_ID_CONCURRENCY, async (job) => {
        if (!inBudget()) {
          deferred.push(job.id);
          deferredWhy = [deferredWhy, `the step's ${TREND_BUDGET_MS / 60_000} minutes`].filter(Boolean).join(" · ");
          return;
        }
        t.per_id++;
        try {
          const data = await d.get(`/api/v1/trending/${encodeURIComponent(job.id)}`);
          if (data === null) {
            // a listed id the agency no longer answers: recorded, left as is (never deleted because a fetch failed) — a
            // recheck's 404: no longer in the agency's catalogue, KEPT visible as it is (KP1)
            if (job.recheck) unlisted.push(job.id);
            else {
              t.failed++;
              failures.push(`${job.id}: 404`);
            }
            return;
          }
          const raw = "item" in obj(data) ? obj(data).item : data;
          const item = readItem(raw, undefined, { keepEmpty: true });
          if (!item || item.id !== job.id) {
            t.failed++;
            failures.push(`${job.id}: not a readable item`);
            return;
          }
          // a recheck the agency still answers as a trend (yet does not list): left as is
          if (job.recheck && inTrendingTab(item)) return;
          const c = await upsertItems(admin, [{ item, raw }], { source: "telegram" }, iso(), { force: true });
          t.fetched++;
          t.new += c.new;
          t.changed += c.changed;
          t.unchanged += c.unchanged;
          if (inTrendingTab(item)) {
            pendingTrends.push(...c.pending);
            if (c.new && item.media.length > 0) created++;
          }
        } catch (e) {
          t.failed++;
          failures.push(`${job.id}: ${why(e)}`);
        }
      });
      t.deferred = deferred.length;
      t.deferred_ids = deferred.slice(0, 10);
      t.deferred_why = deferredWhy || null;
      if (failures.length) res.errors.push(`trends: ${t.failed ? `${t.failed} refetches failed · ` : ""}${failures.slice(0, 10).join("; ")}`);
      t.unlisted_kept = new Set(unlisted).size;
      d.log(
        `${tag}: trends ${t.listed} listed · ${t.fetched} fetched (${t.found_in_list} from the list's ${t.pages} pages, ${t.per_id} by id) · ${t.new} new · ${t.changed} changed · ` +
          `${t.unlisted_kept} no longer listed (kept visible) · ${t.failed} failed · ${t.deferred} deferred${plan.guard ? ` — ${plan.guard}` : ""}`,
      );
    }
  } catch (e) {
    err("trends", e);
  }

  // ── c. the profiles ──
  let prevProfiles: ProfileState[] = [];
  let plannedDirty: { handle: string; network: string; at: string }[] = [];
  try {
    const data = await d.get("/api/v1/profiles");
    const list = obj(data).profiles;
    if (!Array.isArray(list)) throw new Error("the agency's answer carried no profiles list");
    const byId = new Map(sync.profiles.map((p) => [p.id, p]));
    const libraryEtag = sync.profiles.some((p) => p.library_etag !== undefined);
    const listed = list
      .map((r) => {
        const o = obj(r);
        const se = byId.get(str(o.id));
        // /sync's library_etag (when it carries one) rides on the row: its presence switches the dirty rule
        const raw = se && se.library_etag !== undefined ? { ...o, library_etag: se.library_etag } : o;
        return { profile: readProfile(raw), raw };
      })
      .filter((x): x is { profile: TrendingProfile; raw: Obj } => x.profile !== null);
    prevProfiles = await readProfileStates(admin);
    const keep = new Set(sync.profiles.filter((p) => p.handle && p.network).map((p) => `${p.network}:${p.handle}`));
    const nowIso = iso();
    const plan = planProfiles(prevProfiles, listed, nowIso, keep);
    const had = new Map(prevProfiles.map((r) => [`${r.network}:${r.handle}`, r]));
    plannedDirty = plan.rows
      .filter((r) => typeof r.library_dirty_at === "string" && !had.get(`${r.network}:${r.handle}`)?.library_dirty_at)
      .map((r) => ({ handle: String(r.handle), network: String(r.network), at: String(r.library_dirty_at) }));
    const p: NonNullable<MirrorResult["profiles"]> = {
      listed: plan.listed,
      sync_listed: sync.profiles.length,
      new: plan.new,
      changed: plan.changed,
      first_etag: plan.first_etag,
      dirty: plan.dirty,
      unlisted: plan.unlisted.length,
      library_etag: libraryEtag,
      guard: plan.guard,
    };
    res.profiles = p;
    if (plan.guard) res.errors.push(plan.guard);
    if (!dry) await writeProfiles(admin, plan);
    d.log(
      `${tag}: profiles ${p.listed} listed (${p.sync_listed} in /sync) · ${p.new} new · ${p.changed} changed · ${p.first_etag} first etag · ${p.dirty} ${dry ? "to mark dirty" : "marked dirty"} · ` +
        `${p.unlisted} no longer listed (kept visible)` +
        `${libraryEtag ? " · library_etag decides" : ""}${plan.guard ? ` — ${plan.guard}` : ""}`,
    );
  } catch (e) {
    err("profiles", e);
  }

  // ── d. the libraries ──
  try {
    let queue: { handle: string; network: string; at: string; models?: string[] | null }[];
    let waiting: number;
    if (dry) {
      // what is dirty already (not removed) + what step c would mark — the oldest first
      const already = prevProfiles.filter((r) => r.library_dirty_at && !r.removed_at).map((r) => ({ handle: r.handle, network: r.network, at: String(r.library_dirty_at) }));
      const all = [...already, ...plannedDirty].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
      waiting = all.length;
      queue = all.slice(0, LIBRARIES_PER_RUN);
    } else {
      const { data, error } = await admin
        .from("trending_profiles")
        .select("handle, network, library_dirty_at, models")
        .not("library_dirty_at", "is", null)
        .is("removed_at", null)
        .order("library_dirty_at", { ascending: true });
      if (error) throw dbError(error, "dirty read");
      const rows = (data ?? []) as { handle: string; network: string; library_dirty_at: string; models?: string[] | null }[];
      waiting = rows.length;
      queue = rows.slice(0, LIBRARIES_PER_RUN).map((r) => ({ handle: r.handle, network: r.network, at: r.library_dirty_at, models: r.models ?? null }));
    }
    const l: NonNullable<MirrorResult["libraries"]> = {
      dirty: waiting,
      picked: queue.map((q) => `${q.network}:${q.handle}`),
      refreshed: 0,
      failed: 0,
      items_new: 0,
      items_changed: 0,
      items_unseen_kept: 0,
      highlights_unlisted_kept: 0,
      from_sync: 0,
      walked: 0,
    };
    res.libraries = l;
    if (dry) {
      d.log(`${tag}: libraries ${l.dirty} dirty · ${l.picked.length} to refresh (≤ ${LIBRARIES_PER_RUN} a run)${l.picked.length ? `: ${l.picked.join(", ")}` : ""}`);
    } else {
      // VL1: the CRM's id of each profile (/sync's — "<network>:<handle>")
      const syncIds = new Map(sync.profiles.map((p) => [`${p.network}:${p.handle}`.toLowerCase(), p.id]));
      let late = 0;
      await parallel(queue, LIBRARY_LANES, async (q) => {
        if (d.now() - t0 > LIBRARY_BUDGET_MS) {
          late++;
          return;
        }
        const startIso = iso();
        // OP6 (12-08): an unchanged row is stamped only when stale; what the refresh did not see = the ids it did not read
        const read = { reels: new Set<string>(), posts: new Set<string>() };
        try {
          let failed: string | null = null;
          // VL1: the whole library in ONE answer (every item with its etag; the writer writes only the new and changed
          // ones); that answer failing (a 404, unreadable, a timeout) → the pages, as before
          let lib: ReturnType<typeof readSyncLibrary> = null;
          try {
            lib = readSyncLibrary(await d.get(syncLibraryPath(syncIds.get(`${q.network}:${q.handle}`.toLowerCase()) ?? `${q.network}:${q.handle}`)), q.models ?? null);
          } catch (e) {
            d.log(`${tag}: @${q.handle}'s sync answer failed (${why(e)}) — its pages instead`);
          }
          if (lib) {
            const h = await storeSyncLibrary(admin, q, lib, d.get, {
              nowIso: () => iso(),
              read,
              onPage: (c) => {
                l.items_new += c.new;
                l.items_changed += c.changed;
              },
            });
            if (h === null) failed = "highlights: the agency answered 404";
            else if (h) {
              l.highlights_unlisted_kept += h.unlisted;
              pendingHighlights.push(...h.pending);
            }
            if (failed) {
              l.failed++;
              res.errors.push(`@${q.handle} library: ${failed} — left dirty`);
              return;
            }
            l.from_sync++;
          } else for (const kind of ["reels", "posts"] as const) {
            const r = await walkLibrary(admin, q, kind, d.get, {
              full: true,
              seen: "stale",
              read: read[kind],
              nowIso: () => iso(),
              onPage: (c) => {
                l.items_new += c.new;
                l.items_changed += c.changed;
              },
            });
            if (!r.complete) {
              failed = `${kind}: ${r.notFollowed ? "the agency answered 404 (not followed)" : "not read to the end"}`;
              break;
            }
          }
          if (!lib && !failed && q.network === "instagram") {
            const h = await refreshHighlights(admin, q, d.get, iso());
            if (!h) failed = "highlights: the agency answered 404";
            else {
              l.highlights_unlisted_kept += h.unlisted;
              pendingHighlights.push(...h.pending);
            }
          }
          if (failed) {
            l.failed++;
            res.errors.push(`@${q.handle} library: ${failed} — left dirty`);
            return;
          }
          if (!lib) l.walked++;
          // KP1: what this refresh did not see stays in the library, visible — counted only (seen_at = its last sighting)
          // (read first, added after: `x += await …` would read x before the await and lose the other lanes' counts)
          for (const kind of ["reels", "posts"] as const) {
            const unread = await countUnreadLibrary(admin, q, kind, read[kind]);
            l.items_unseen_kept += unread;
          }
          // clean — unless a writer marked it again during the refresh (a newer mark stays)
          const { error } = await admin.from("trending_profiles").update({ library_dirty_at: null }).eq("handle", q.handle).eq("network", q.network).lte("library_dirty_at", startIso);
          if (error) throw dbError(error, "dirty clear");
          l.refreshed++;
        } catch (e) {
          l.failed++;
          res.errors.push(`@${q.handle} library: ${why(e)} — left dirty`);
        }
      });
      if (late) res.errors.push(`libraries: the run's ${LIBRARY_BUDGET_MS / 60_000} minutes are spent — ${late} left dirty for the next hour`);
      d.log(
        `${tag}: libraries ${l.dirty} dirty · ${l.refreshed} refreshed (${l.from_sync} from one answer, ${l.walked} by their pages) · ${l.failed} failed · ${l.items_new} new · ${l.items_changed} changed · ${l.items_unseen_kept} no longer seen (kept) · ${l.highlights_unlisted_kept} highlights no longer listed (kept)`,
      );
    }
  } catch (e) {
    err("libraries", e);
  }

  // ── e. the account types ──
  try {
    const data = await d.get(ACCOUNT_TYPES_PATH);
    if (data === null) throw new Error(`the agency answered ${ACCOUNT_TYPES_PATH} with 404`);
    const read = readAccountTypes(data);
    if (!read.full) throw new Error("the agency's answer carried no account_types list");
    const nowIso = iso();
    const plan = planAccountTypes(await readAccountTypeRows(admin), read, nowIso);
    const a: NonNullable<MirrorResult["account_types"]> = {
      listed: read.entries.length,
      sync_listed: sync.account_types.length,
      new: plan.new,
      changed: plan.changed,
      revived: plan.revived,
      to_remove: plan.removeIds.length,
      removed: 0,
      skipped: read.skipped.length,
      guard: plan.guard,
    };
    res.account_types = a;
    if (plan.guard) res.errors.push(plan.guard);
    if (!dry) a.removed = (await writeAccountTypes(admin, plan, nowIso, (l) => d.log(`${tag}: ${l}`))).removed;
    d.log(
      `${tag}: account types ${a.listed} listed (${a.sync_listed} in /sync) · ${a.new} new · ${a.changed} changed · ${dry ? `${a.to_remove} to remove` : `${a.removed} removed`} · ${a.skipped} skipped` +
        `${plan.guard ? ` — ${plan.guard}` : ""}`,
    );
  } catch (e) {
    err("account types", e);
  }

  // ── f. the model briefs ──
  try {
    const data = await d.get("/api/v1/model-briefs");
    if (data === null) throw new Error("the agency answered /api/v1/model-briefs with 404");
    const read = readModelBriefs(data);
    if (!read.full) throw new Error("the agency's answer carried no model_briefs list");
    let note = "";
    const prev = await readModelBriefStates(admin).catch((e: unknown) => {
      // a dry run without phase-bv: no table yet — planned against nothing
      if (dry && /no trending_model_briefs yet/.test(why(e))) {
        note = " (no table yet — phase-bv not applied)";
        return [];
      }
      throw e;
    });
    const nowIso = iso();
    const plan = planModelBriefs(prev, read.entries, nowIso);
    const b: NonNullable<MirrorResult["model_briefs"]> = {
      listed: plan.listed,
      sync_listed: sync.model_briefs.length,
      new: plan.new,
      changed: plan.changed,
      revived: plan.revived,
      to_delete: plan.deleteIds.length,
      deleted: 0,
      skipped: read.skipped,
      guard: plan.guard,
    };
    res.model_briefs = b;
    if (plan.guard) res.errors.push(plan.guard);
    if (!dry) {
      await writeModelBriefs(admin, plan, nowIso);
      b.deleted = plan.deleteIds.length;
    }
    d.log(`${tag}: model briefs ${b.listed} listed · ${b.new} new · ${b.changed} changed · ${dry ? `${b.to_delete} to delete` : `${b.deleted} deleted`}${note}${plan.guard ? ` — ${plan.guard}` : ""}`);
  } catch (e) {
    err("model briefs", e);
  }

  // ── g. the copies, the doorbell, the row ──
  if (!dry) {
    try {
      if (pendingTrends.length) res.copies_queued += await d.enqueue(admin, [...new Set(pendingTrends)], "items");
      if (pendingHighlights.length) res.copies_queued += await d.enqueue(admin, [...new Set(pendingHighlights)], "highlights");
    } catch (e) {
      err("copies", e);
    }
    if (created > 0) {
      await d.ring(admin);
      res.rang = true;
    }
  }
  await close();
  d.log(`${tag}: done in ${Math.round(res.ms / 1000)} s · ${res.errors.length} errors${res.copies_queued ? ` · ${res.copies_queued} copy tasks` : ""}${res.rang ? " · rang" : ""}`);
  return res;
}
