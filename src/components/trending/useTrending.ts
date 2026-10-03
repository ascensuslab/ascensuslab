"use client";

// Trending (2026-09-30, opus5-changes/2026-09-30-trending/PLAN.md §5) — the page's data: the feed's
// pages for the current filters (the URL's), Load more by next_cursor, and the live merge.
//   · the filters drive the QUERY (like History): a filter change replaces the list; Load more appends
//     the next page (never one big fetch — 1 000 items = 20 clicks of 50, deduped by id);
//   · the poll (window focus, tab visible again, every 3 min; ≥ 20 s apart) asks the same filters with
//     status=all and `since` = the newest updated_at loaded, and merges by id: a known item is replaced
//     in place (a done one dims — nothing jumps), a new one is added when it matches the status filter;
//     more than a page of changes → a plain reload. An item marked done in another tab arrives this way.
//   · a failed fetch keeps what is shown (the same filters' last page) and says why, with Retry.
//   · marks: Mark done / todo (and the silent "done" after a Send or Copy caption) apply at once and
//     are kept in this browser (localStorage "rs.trending.marks", 30 days, ≤ 500) — so they hold while
//     the agency's PATCH (v1.1) isn't live — until the feed shows a newer change of its own. An item
//     marked in THIS visit stays on screen (dimmed) under the Todo filter; older marks filter it away.
// Profiles (2026-09-30): the hook reads a FeedSource — the Trending query, or one followed profile's reels
// (GET /api/trending/profiles/[handle]/reels): same list, Load more, marks, Sends; no poll there and no
// status filter (every reel shows; Mark done still PATCHes the agency per item).
// Profile posts (2026-10-02): a profile's FeedSource names its library — "reels" (the default) or "posts"
// (GET /api/trending/profiles/[handle]/posts — carousels); it is part of the list's key, so the two never mix.
// Profile status (2026-10-02, Daniel): a library has the Todo / Done / All seg too (src.status, default todo).
// Adam's /reels and /posts IGNORE `status` (probed: status=done answers the same todo items), so the split is
// here, over the loaded pages, with Trending's All-models semantics (the agency's status + this browser's marks);
// it is NOT in the key — switching it re-filters what is loaded, no refetch. Load more then keeps reading pages
// (50, then up to SCAN_PAGES − 1 more of 100, per click) until it found a page's worth (50) of matches or the cursor ends.
// Done by (2026-09-30, Adam's model selector): with a model X chosen (the Model chip, `model=X`) the list is
// X's assignments, fetched WHOLE (status=all upstream) and split here — Todo = not done for X, Done = done
// for X (in models_done, or retired); a page that splits to nothing loads the next (TrendingPage). With All
// models, Todo / Done is the agency's `status` as before. setModelsDone replaces an item's models_done: at
// once on screen (this visit's overrides), reverted with a toast (the agency's own words) when the PATCH fails.
// A Send marks its items done for X (with a model) or nothing (All models) — never retires (markSent).
// The source rule (Adam, 2026-10-03), client side too (the routes already apply it): the Trending list drops any
// `source: "profile"` item, a library any item the agency calls a trend (shape.inTrendingTab / inLibrary) — FIRST,
// before the marks, so a mark's "touched in this list" exception can never keep an item on the wrong tab. Marks stay
// keyed by id (status is the agency's per id) and lose to a newer `updated_at` — a source flip arrives stamped, so a
// done mark from before the flip doesn't carry over. The same id may sit in Trending AND a library (live: a profile
// reel submitted on Telegram keeps its "profile:…" id) — separate lists, separate keys.

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { parallel } from "@/lib/parallel";
import { inLibrary, inTrendingTab, querySearch, readQuery } from "@/lib/trending/shape";
import { doneFor } from "@/lib/trending/format";
import {
  NOT_DONE_BY_FILTER,
  TRENDING_MAX_LIMIT,
  TRENDING_PAGE_SIZE,
  type TrendingItem,
  type TrendingListAnswer,
  type TrendingMeta,
  type TrendingQuery,
  type TrendingSourceKind,
  type TrendingModelsAnswer,
  type TrendingProfileLibrary,
  type TrendingStatus,
  type TrendingStatusAnswer,
  type TrendingStatusFilter,
} from "@/lib/trending/types";

/** the filters the page puts in its URL — the query without since / cursor / limit */
export type TrendingFilters = Omit<TrendingQuery, "since" | "cursor" | "limit">;

/** what the list shows: the Trending feed (its filters), or one followed profile's library */
export type FeedSource =
  | { kind: "trending"; filters: TrendingFilters }
  | { kind: "profile"; handle: string; network?: string; library?: TrendingProfileLibrary; status?: TrendingStatusFilter }
  /** nothing to list (the Profiles cards) */
  | { kind: "none" };

/** what the agency is asked for these filters: a model's list whole (status=all — split here), else as is */
function upstreamOf(f: TrendingFilters): TrendingFilters {
  if (!f.model) return f;
  const todo = (f.status ?? "todo") === "todo";
  return { ...f, status: "all", ...(NOT_DONE_BY_FILTER && todo ? { not_done_by: f.model } : {}) };
}

/** a FeedSource as one string ("t|<query>" · "p|<handle>|<network>|reels|posts") — the list's identity */
const keyOf = (src: FeedSource): string =>
  src.kind === "trending"
    ? `t|${querySearch(upstreamOf(src.filters))}`
    : src.kind === "profile"
      ? `p|${src.handle}|${src.network ?? ""}|${src.library === "posts" ? "posts" : "reels"}`
      : "none";

/** a profile library's Load more under Todo / Done: at most this many pages per click (50, then 100 each) */
const SCAN_PAGES = 8;

const POLL_MS = 3 * 60_000;
const POLL_GAP_MS = 20_000;
const MARKS_KEY = "rs.trending.marks";
const MARKS_MAX = 500;
const MARKS_DAYS = 30;

type Loaded = {
  /** the filters these items answer (querySearch of them) */
  key: string;
  items: TrendingItem[];
  next: string | null;
  total: number;
  source: TrendingSourceKind | null;
  /** the last successful fetch, ms */
  at: number;
};

/** `view`: the list + tab it was made in (this visit only) — it keeps the item on screen THERE, nowhere else */
type Mark = { status: TrendingStatus; at: string; session?: true; view?: string };

function readMarks(): Record<string, Mark> {
  if (typeof window === "undefined") return {};
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(MARKS_KEY) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const cut = new Date(Date.now() - MARKS_DAYS * 86_400_000).toISOString();
    const out: Record<string, Mark> = {};
    for (const [id, m] of Object.entries(raw as Record<string, unknown>)) {
      const v = m as Partial<Mark> | null;
      if (v && (v.status === "todo" || v.status === "done") && typeof v.at === "string" && v.at > cut) out[id] = { status: v.status, at: v.at };
    }
    return out;
  } catch {
    return {};
  }
}

function writeMarks(marks: Record<string, Mark>) {
  try {
    const keep = Object.entries(marks)
      .sort((a, b) => b[1].at.localeCompare(a[1].at))
      .slice(0, MARKS_MAX)
      .map(([id, m]) => [id, { status: m.status, at: m.at }]);
    localStorage.setItem(MARKS_KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch {
    // private window: the marks live for this visit only
  }
}

const byNewest = (a: TrendingItem, b: TrendingItem) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id);

async function fetchList(q: TrendingQuery): Promise<TrendingListAnswer> {
  const res = await fetch(`/api/trending?${querySearch(q)}`, { cache: "no-store" });
  const data = (await res.json().catch(() => null)) as (TrendingListAnswer & { error?: unknown }) | null;
  if (!res.ok || !data || !Array.isArray(data.items)) {
    throw new Error(typeof data?.error === "string" ? data.error : `The feed didn't load (HTTP ${res.status}).`);
  }
  return data;
}

/** One page of the list a key names: the Trending query, or a profile's reels / posts (from `cursor`). */
async function fetchPage(k: string, cursor?: string, limit = TRENDING_PAGE_SIZE): Promise<TrendingListAnswer> {
  if (k.startsWith("t|")) return fetchList({ ...readQuery(new URLSearchParams(k.slice(2))), limit, ...(cursor ? { cursor } : {}) });
  const [, handle, network, lib] = k.split("|");
  const sp = new URLSearchParams();
  if (network) sp.set("network", network);
  if (cursor) sp.set("cursor", cursor);
  sp.set("limit", String(limit));
  const what = lib === "posts" ? "posts" : "reels";
  const res = await fetch(`/api/trending/profiles/${encodeURIComponent(handle)}/${what}?${sp}`, { cache: "no-store" });
  const data = (await res.json().catch(() => null)) as (TrendingListAnswer & { error?: unknown }) | null;
  if (!res.ok || !data || !Array.isArray(data.items)) {
    throw new Error(typeof data?.error === "string" ? data.error : `The profile's ${what} didn't load (HTTP ${res.status}).`);
  }
  return data;
}

/** PATCH an item's models_done through our route (the list replaces its list). */
export async function patchModelsDone(id: string, names: string[], keepalive = false): Promise<TrendingModelsAnswer> {
  const res = await fetch(`/api/trending/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ models_done: names }),
    keepalive,
  });
  const data = (await res.json().catch(() => null)) as (TrendingModelsAnswer & { error?: unknown }) | null;
  if (!res.ok || !data || (data.result !== "ok" && data.result !== "unsupported")) {
    throw new Error(typeof data?.error === "string" ? data.error : `the done-by update failed (HTTP ${res.status})`);
  }
  return data;
}

/** PATCH the status through our route. `keepalive`: the page is navigating away (a Send). */
export async function patchStatus(id: string, status: TrendingStatus, keepalive = false): Promise<TrendingStatusAnswer> {
  const res = await fetch(`/api/trending/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
    keepalive,
  });
  const data = (await res.json().catch(() => null)) as (TrendingStatusAnswer & { error?: unknown }) | null;
  if (!res.ok || !data || (data.result !== "ok" && data.result !== "unsupported")) {
    throw new Error(typeof data?.error === "string" ? data.error : `the status update failed (HTTP ${res.status})`);
  }
  return data;
}

export function useTrending(src: FeedSource) {
  const key = keyOf(src);
  const filters: TrendingFilters = src.kind === "trending" ? src.filters : {};
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [busy, setBusy] = useState<"reload" | "more" | null>(null);
  const [marks, setMarks] = useState<Record<string, Mark>>(readMarks);
  /** this visit's models_done changes, until the feed shows a newer change of its own */
  const [doneBy, setDoneBy] = useState<Record<string, { names: string[]; at: string; view: string }>>({});
  const modelX = src.kind === "trending" ? filters.model : undefined;
  /** the status tab: Trending's filter, a profile library's seg (split here — see the header) */
  const want: TrendingStatusFilter = src.kind === "trending" ? (filters.status ?? "todo") : src.kind === "profile" ? (src.status ?? "todo") : "all";
  /** the list AND its tab: a change made here keeps its item on screen here (not in another tab) */
  const viewKey = `${key}|${want}`;
  /** bumps on every reload: an older answer (a slow page, a poll) is dropped */
  const gen = useRef(0);
  const lastFetch = useRef(0);

  const reload = useCallback(async (k: string) => {
    const my = ++gen.current;
    setBusy("reload");
    lastFetch.current = Date.now();
    try {
      const res = await fetchPage(k);
      if (gen.current !== my) return;
      setData({ key: k, items: [...res.items].sort(byNewest), next: res.next_cursor, total: res.total, source: res.source, at: Date.now() });
      setError(null);
    } catch (e) {
      if (gen.current !== my) return;
      setError({ key: k, message: e instanceof Error ? e.message : String(e) });
    } finally {
      if (gen.current === my) setBusy(null);
    }
  }, []);

  useEffect(() => {
    // a microtask, like the neighbours: reload sets its busy flag at once (no setState in the effect body)
    if (key !== "none") queueMicrotask(() => void reload(key));
  }, [key, reload]);

  // a profile library split by status (see the header): Load more reads on until a page's worth matches
  const scan = src.kind === "profile" && want !== "all";
  const loadMore = useCallback(async () => {
    if (!data || data.key !== key || !data.next || busy) return;
    const my = gen.current;
    setBusy("more");
    try {
      let next: string | null = data.next;
      let found = 0;
      for (let p = 0; next && p < (scan ? SCAN_PAGES : 1); p++) {
        // the first page as ever (50); the scan's further pages 100 at a time
        const res = await fetchPage(key, next, p > 0 ? TRENDING_MAX_LIMIT : TRENDING_PAGE_SIZE);
        if (gen.current !== my) return;
        setData((d) => {
          if (!d || d.key !== key) return d;
          const have = new Set(d.items.map((i) => i.id));
          const add = res.items.filter((i) => !have.has(i.id));
          return { ...d, items: [...d.items, ...add].sort(byNewest), next: res.next_cursor, total: res.total, source: res.source, at: Date.now() };
        });
        setError(null);
        next = res.next_cursor;
        // a match: the agency's status, or this browser's newer mark (the list's own rule, below)
        found += res.items.filter((i) => {
          if (!inLibrary(i)) return false;
          const m = marks[i.id];
          return (m && Date.parse(m.at) > Date.parse(i.updated_at) ? m.status : i.status) === want;
        }).length;
        if (found >= TRENDING_PAGE_SIZE) break;
      }
    } catch (e) {
      if (gen.current !== my) return;
      setError({ key, message: e instanceof Error ? e.message : String(e) });
    } finally {
      if (gen.current === my) setBusy(null);
    }
  }, [busy, data, key, scan, marks, want]);

  // the live merge (see the header) — an effect event, so the timers always see the current list
  const poll = useEffectEvent(async () => {
    if (src.kind !== "trending") return; // a profile's library: no poll, a plain Load more
    if (busy || Date.now() - lastFetch.current < POLL_GAP_MS) return;
    if (!data || data.key !== key || data.items.length === 0) {
      void reload(key);
      return;
    }
    const newest = data.items.reduce((m, i) => (Date.parse(i.updated_at) > Date.parse(m) ? i.updated_at : m), data.items[0].updated_at);
    const my = gen.current;
    lastFetch.current = Date.now();
    try {
      const res = await fetchList({ ...upstreamOf(filters), status: "all", since: newest, limit: TRENDING_MAX_LIMIT });
      if (gen.current !== my) return;
      if (res.next_cursor) {
        void reload(key); // more changed than one page holds
        return;
      }
      const want = filters.status ?? "todo";
      const stateOf = (i: TrendingItem) => (modelX ? (doneFor(i, modelX) ? "done" : "todo") : i.status);
      setData((d) => {
        if (!d || d.key !== key) return d;
        const fresh = new Map(res.items.map((i) => [i.id, i]));
        const have = new Set(d.items.map((i) => i.id));
        const add = res.items.filter((i) => !have.has(i.id) && (want === "all" || stateOf(i) === want));
        const items = [...add, ...d.items.map((i) => fresh.get(i.id) ?? i)].sort(byNewest);
        return { ...d, items, total: d.total + add.length, source: res.source, at: Date.now() };
      });
      setError(null);
    } catch (e) {
      if (gen.current !== my) return;
      setError({ key, message: e instanceof Error ? e.message : String(e) });
    }
  });

  useEffect(() => {
    const t = setInterval(() => void poll(), POLL_MS);
    const onFocus = () => void poll();
    const onVis = () => {
      if (document.visibilityState === "visible") void poll();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  /** Set (or, with null, restore / drop) marks: into state, AND into localStorage right away — outside the
   *  state updater, because a Send navigates away and an unmounting page never runs it. */
  const applyMarks = useCallback((patch: Record<string, Mark | null>) => {
    const put = (m: Record<string, Mark>) => {
      const next = { ...m };
      for (const [id, v] of Object.entries(patch)) {
        if (v) next[id] = v;
        else delete next[id];
      }
      return next;
    };
    setMarks(put);
    writeMarks(put(readMarks()));
  }, []);
  const mark = useCallback(
    (id: string, status: TrendingStatus) => applyMarks({ [id]: { status, at: new Date().toISOString(), session: true, view: viewKey } }),
    [applyMarks, viewKey],
  );
  const unmark = useCallback((id: string, prev: Mark | undefined) => applyMarks({ [id]: prev ?? null }), [applyMarks]);

  /** Mark done / todo. `silent`: after a Send or Copy caption — best effort, no toast either way. */
  const setStatus = useCallback(
    async (it: TrendingItem, status: TrendingStatus, opts: { silent?: boolean; keepalive?: boolean } = {}) => {
      const prev = marks[it.id];
      mark(it.id, status);
      try {
        const r = await patchStatus(it.id, status, opts.keepalive);
        if (r.result === "unsupported" && !opts.silent) {
          toast({ kind: "ok", title: "Status sync isn't live yet on the agency side", detail: `marked ${status} here, in this browser` });
        }
      } catch (e) {
        if (opts.silent) return; // the local mark stays
        unmark(it.id, prev);
        toast({ title: `Couldn't mark it ${status}`, detail: e instanceof Error ? e.message : String(e) });
      }
    },
    [mark, marks, unmark],
  );

  /** Multi-select "Mark n done / todo": one PATCH per item, 4 at a time; each item's local state flips as
   *  ITS answer lands; `onEach(done)` counts them for the Selbar. One toast at the end: "unsupported"
   *  (kept here) and / or the ones that failed. */
  const setStatusMany = useCallback(
    async (list: TrendingItem[], status: TrendingStatus, onEach?: (done: number) => void) => {
      let n = 0;
      let unsupported = 0;
      const failed: string[] = [];
      await parallel(list, 4, async (it) => {
        try {
          const r = await patchStatus(it.id, status);
          if (r.result === "unsupported") unsupported++;
          mark(it.id, status);
        } catch {
          failed.push(it.author_handle);
        }
        onEach?.(++n);
      });
      if (failed.length) {
        toast({ title: `Couldn't mark ${failed.length} of ${list.length} ${status}`, detail: [...new Set(failed)].slice(0, 6).join(", ") });
      } else if (unsupported) {
        toast({ kind: "ok", title: "Status sync isn't live yet on the agency side", detail: `marked ${list.length} ${status} here, in this browser` });
      }
    },
    [mark],
  );

  /** After a Send (the page is leaving — Fable's rule, 2026-09-30): with a model X chosen the sent items are
   *  done FOR X (models_done ∪ X: on screen at once, one keepalive PATCH each, fire and forget, `onFail(n)`
   *  once if any fail); with All models nothing is marked (retiring = done for every model — never a
   *  Send's side effect). Copy caption marks nothing either. */
  const markSent = useCallback(
    (list: TrendingItem[], onFail?: (n: number, of: number) => void) => {
      if (!modelX) return;
      const todo = list.filter((i) => !doneFor(i, modelX));
      if (todo.length === 0) return;
      const at = new Date().toISOString();
      const next = new Map(todo.map((i) => [i.id, [...i.models_done, modelX]]));
      setDoneBy((d) => ({ ...d, ...Object.fromEntries([...next].map(([id, names]) => [id, { names, at, view: viewKey }])) }));
      let bad = 0;
      let left = todo.length;
      for (const it of todo) {
        patchModelsDone(it.id, next.get(it.id)!, true)
          .catch(() => void bad++)
          .finally(() => {
            if (--left === 0 && bad) onFail?.(bad, todo.length);
          });
      }
    },
    [modelX, viewKey],
  );

  /** Replace an item's models_done: on screen at once, the PATCH, reverted if it fails. → what happened. */
  const saveModelsDone = useCallback(
    async (it: TrendingItem, names: string[]): Promise<{ ok: true; unsupported: boolean } | { ok: false; error: string }> => {
      const prev = doneBy[it.id];
      setDoneBy((d) => ({ ...d, [it.id]: { names, at: new Date().toISOString(), view: viewKey } }));
      try {
        const r = await patchModelsDone(it.id, names);
        return { ok: true, unsupported: r.result === "unsupported" };
      } catch (e) {
        setDoneBy((d) => {
          const n = { ...d };
          if (prev) n[it.id] = prev;
          else delete n[it.id];
          return n;
        });
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    [doneBy, viewKey],
  );

  /** Done by — one item (a chip, the picker, Done for X): the agency's refusal shown in its own words. */
  const setModelsDone = useCallback(
    async (it: TrendingItem, names: string[]) => {
      const r = await saveModelsDone(it, names);
      if (!r.ok) toast({ title: "Done by wasn't saved", detail: r.error });
      else if (r.unsupported) toast({ kind: "ok", title: "Done-by sync isn't live yet on the agency side", detail: "kept here for this visit" });
    },
    [saveModelsDone],
  );

  /** Done by — several items (the multi-select), one after the other; ONE toast if any fail. */
  const setModelsDoneMany = useCallback(
    async (list: { item: TrendingItem; names: string[] }[], onEach?: (done: number) => void) => {
      let n = 0;
      let unsupported = 0;
      const failed: { who: string; error: string }[] = [];
      for (const { item, names } of list) {
        const r = await saveModelsDone(item, names);
        if (!r.ok) failed.push({ who: item.author_handle, error: r.error });
        else if (r.unsupported) unsupported++;
        onEach?.(++n);
      }
      if (failed.length) {
        toast({ title: `Done by wasn't saved for ${failed.length} of ${list.length}`, detail: `${failed[0].who}: ${failed[0].error}` });
      } else if (unsupported) {
        toast({ kind: "ok", title: "Done-by sync isn't live yet on the agency side", detail: `kept here for this visit (${list.length})` });
      }
    },
    [saveModelsDone],
  );

  /** an item the source no longer has (the copy route's 404): off the list */
  const drop = useCallback((id: string) => {
    setData((d) => (d ? { ...d, items: d.items.filter((i) => i.id !== id), total: Math.max(0, d.total - 1) } : d));
  }, []);

  // what the page shows: this filter's items with the marks applied (a mark wins until the feed shows
  // a newer change of its own); an item marked away from the status filter in an EARLIER visit is hidden
  const current = data && data.key === key ? data : null;
  const items = current
    ? current.items
        // the source rule, before anything else (see the header)
        .filter((i) => (src.kind === "trending" ? inTrendingTab(i) : inLibrary(i)))
        .map((i) => {
          let x = i;
          const m = marks[i.id];
          if (m && Date.parse(m.at) > Date.parse(i.updated_at) && m.status !== i.status) x = { ...x, status: m.status };
          const d = doneBy[i.id];
          if (d && Date.parse(d.at) > Date.parse(i.updated_at)) x = { ...x, models_done: d.names };
          return x;
        })
        // with a model chosen, Todo / Done is that model's (see the header); touched this visit → stays
        .filter(
          (i) =>
            want === "all" ||
            (modelX ? (doneFor(i, modelX) ? "done" : "todo") : i.status) === want ||
            (marks[i.id]?.session && marks[i.id].view === viewKey) ||
            doneBy[i.id]?.view === viewKey,
        )
    : null;
  const err = error && error.key === key ? error.message : null;

  return {
    /** null = the first page of these filters hasn't arrived (or failed — see `error`) */
    items,
    total: current?.total ?? 0,
    hasMore: !!current?.next,
    loadingMore: busy === "more",
    reloading: busy === "reload",
    error: err,
    /** the last successful fetch of these filters (ms) */
    updatedAt: current?.at ?? null,
    source: current?.source ?? data?.source ?? null,
    reload: () => void reload(key),
    loadMore: () => void loadMore(),
    setStatus,
    setStatusMany,
    markSent,
    setModelsDone,
    setModelsDoneMany,
    drop,
  };
}

/** The filter lists (GET /api/trending/meta), once; `retry` after a failure. */
export function useTrendingMeta() {
  const [meta, setMeta] = useState<TrendingMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let on = true;
    fetch("/api/trending/meta", { cache: "no-store" })
      .then(async (res) => {
        const d = (await res.json().catch(() => null)) as (TrendingMeta & { error?: unknown }) | null;
        if (!res.ok || !d || !Array.isArray(d.countries)) throw new Error(typeof d?.error === "string" ? d.error : `HTTP ${res.status}`);
        if (on) {
          setMeta(d);
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (on) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      on = false;
    };
  }, [tick]);
  return { meta, error, retry: () => setTick((t) => t + 1) };
}
