"use client";

// Trending — the page's data: the feed's pages for the current filters (the URL's), Load more by next_cursor, and the
// live merge.
//   · the filters drive the QUERY (like History): a filter change replaces the list; Load more appends
//     the next page (never one big fetch — 1 000 items = 20 clicks of 50, deduped by id);
//   · the poll (a return to the tab — useFocusRefresh, at most once a minute for all of Trending —, every 3 min while the
//     tab is visible; ≥ 20 s apart; none while the hook is not `active`) asks the same filters with
//     status=all and `since` = the newest updated_at loaded, and merges by id: a known item is replaced
//     in place (a done one dims — nothing jumps), a new one is added when it matches the status filter;
//     more than a page of changes → a plain reload. An item marked done in another tab arrives this way.
//   · live (docs/TRENDING.md "Live"): the Trending feed (never a profile's library) also listens on the public Realtime
//     Broadcast topic `trending:live` (liveTopic.ts) — the webhook rings it when a trend arrives or an item is deleted,
//     the daily walk when it stored a new trend — and runs the same merge at once (the 20 s gap waived) after a trailing
//     debounce of 1.5 s (a burst of rings → one merge; a steady stream still merges every 6 s), never beside a merge, a
//     reload or a Load more already in flight (it waits for it and asks again). One channel per page (TrendingPage mounts
//     this hook once). The timers above stay as the fallback: a tab whose socket died catches up on focus or within 3 min.
//   · a failed fetch keeps what is shown (the same filters' last page) and says why, with Retry.
//   · READ ONLY: the page writes nothing (the agent marks and retires over the MCP); PATCH /api/trending/[id] has no UI
//     caller.
// The hook reads a FeedSource — the Trending query, or one followed profile's library: "reels" (the default) or "posts"
// (GET /api/trending/profiles/[handle]/reels | posts); the library is part of the list's key, so the two never mix; no
// poll there. A library has the Todo / Done / All seg too (src.status, default todo). The agency's /reels and /posts
// IGNORE `status`, so the split is here, over the loaded pages, with Trending's All-models semantics (the agency's
// status); it is NOT in the key — switching it re-filters what is loaded, no refetch. Load more then keeps reading pages
// (50, then up to SCAN_PAGES − 1 more of 100, per click) until it found a page's worth (50) of matches or the cursor ends.
// Done by: with a model X chosen (`model=X`) the list is X's assignments, fetched WHOLE (status=all upstream) and split
// here — Todo = not done for X, Done = done for X (in models_done, or retired). With All models, Todo / Done is the
// agency's `status`.
// The source rule, client side too (the routes already apply it): the Trending list drops any `source: "profile"` item,
// a library any item the agency calls a trend (shape.inTrendingTab / inLibrary) — FIRST, before anything else. The same
// id may sit in Trending AND a library (a profile reel submitted on Telegram keeps its "profile:…" id) — separate lists,
// separate keys.

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { onTabReturn, useFocusRefresh } from "@/components/trending/useFocusRefresh";
import { createClient } from "@/lib/supabase/client";
import { inLibrary, inTrendingTab, querySearch, readQuery } from "@/lib/trending/shape";
import { TRENDING_LIVE_EVENT, TRENDING_LIVE_TOPIC, isLivePayload } from "@/lib/trending/liveTopic";
import { doneFor } from "@/lib/trending/format";
import { FEED_PAGE_SIZE, type FeedItem, type FeedProfile, type FeedSort, type TrendingFeedAnswer } from "@/lib/trending/feed";
import { mergeContentPage } from "@/components/trending/trendingModel";
import {
  NOT_DONE_BY_FILTER,
  TRENDING_MAX_LIMIT,
  TRENDING_PAGE_SIZE,
  type TrendingItem,
  type TrendingListAnswer,
  type TrendingListSort,
  type TrendingMeta,
  type TrendingQuery,
  type TrendingSourceKind,
  type TrendingProfileLibrary,
  type TrendingStatusFilter,
} from "@/lib/trending/types";

/** the filters the page puts in its URL — the query without since / cursor / limit */
export type TrendingFilters = Omit<TrendingQuery, "since" | "cursor" | "limit">;

/** what the list shows: the Trending feed (its filters), or one followed profile's library */
export type FeedSource =
  | { kind: "trending"; filters: TrendingFilters }
  | { kind: "profile"; handle: string; network?: string; library?: TrendingProfileLibrary; status?: TrendingStatusFilter; sort?: TrendingListSort }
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
      ? `p|${src.handle}|${src.network ?? ""}|${src.library === "posts" ? "posts" : "reels"}|${src.sort ?? ""}`
      : "none";

/** a profile library's Load more under Todo / Done: at most this many pages per click (50, then 100 each) */
const SCAN_PAGES = 8;

const POLL_MS = 3 * 60_000;
const POLL_GAP_MS = 20_000;
/** a ring merges this long after the LAST ring of a burst … */
const RING_DEBOUNCE_MS = 1_500;
/** … and never later than this after the burst's FIRST ring */
const RING_MAX_WAIT_MS = 6_000;

type Loaded = {
  /** the filters these items answer (querySearch of them) */
  key: string;
  items: TrendingItem[];
  next: string | null;
  total: number;
  source: TrendingSourceKind | null;
  /** TO1: the order the server gave the whole list (absent = the page sorts what it loaded) */
  sorted?: TrendingListSort;
  /** the last successful fetch, ms */
  at: number;
};

/** TO1: the list came in the server's order — the page keeps it (Newest is newest first either way) */
const kept = (s: TrendingListSort | undefined): boolean => !!s && s !== "newest";

/** the same item as far as the page can tell (a poll answers the newest one again, unchanged) */
const sameItem = (a: TrendingItem, b: TrendingItem): boolean => a === b || (a.updated_at === b.updated_at && JSON.stringify(a) === JSON.stringify(b));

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
  const [, handle, network, lib, sort] = k.split("|");
  const sp = new URLSearchParams();
  if (network) sp.set("network", network);
  if (sort) sp.set("sort", sort);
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

/** `active` false (OP3 / TR-9: the Studio's Trending pane while another source is shown): no poll, no focus refresh, no
 *  live merge — what is loaded stays, and the next return to it catches up */
export function useTrending(src: FeedSource, active = true) {
  const key = keyOf(src);
  const filters: TrendingFilters = src.kind === "trending" ? src.filters : {};
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [busy, setBusy] = useState<"reload" | "more" | null>(null);
  const modelX = src.kind === "trending" ? filters.model : undefined;
  /** the status tab: Trending's filter, a profile library's seg (split here — see the header) */
  const want: TrendingStatusFilter = src.kind === "trending" ? (filters.status ?? "todo") : src.kind === "profile" ? (src.status ?? "todo") : "all";
  /** bumps on every reload: an older answer (a slow page, a poll) is dropped */
  const gen = useRef(0);
  const lastFetch = useRef(0);
  /** a live merge in flight — never two at once */
  const polling = useRef(false);

  const reload = useCallback(async (k: string) => {
    const my = ++gen.current;
    setBusy("reload");
    lastFetch.current = Date.now();
    try {
      const res = await fetchPage(k);
      if (gen.current !== my) return;
      // TO1: a list the server ordered keeps its order (the first page IS the top); else newest first, as ever
      setData({ key: k, items: kept(res.sorted) ? res.items : [...res.items].sort(byNewest), next: res.next_cursor, total: res.total, source: res.source, sorted: res.sorted, at: Date.now() });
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
        // OP3 / TR-2: every page after the first is read 100 at a time (the first, 50, paints the grid; the read-ahead
        // to the cap then takes half the requests it did)
        const res = await fetchPage(key, next, TRENDING_MAX_LIMIT);
        if (gen.current !== my) return;
        setData((d) => {
          if (!d || d.key !== key) return d;
          const have = new Set(d.items.map((i) => i.id));
          const add = res.items.filter((i) => !have.has(i.id));
          // TO1: an ordered list's next page goes after it (never re-sorted)
          const items = kept(d.sorted) ? [...d.items, ...add] : [...d.items, ...add].sort(byNewest);
          return { ...d, items, next: res.next_cursor, total: res.total, source: res.source, at: Date.now() };
        });
        setError(null);
        next = res.next_cursor;
        // a match: the agency's status (the list's own rule, below)
        found += res.items.filter((i) => inLibrary(i) && i.status === want).length;
        if (found >= TRENDING_PAGE_SIZE) break;
      }
    } catch (e) {
      if (gen.current !== my) return;
      setError({ key, message: e instanceof Error ? e.message : String(e) });
    } finally {
      if (gen.current === my) setBusy(null);
    }
  }, [busy, data, key, scan, want]);

  // the live merge (see the header) — an effect event, so the timers always see the current list. `rung`: a ring asked
  // for it, the 20 s gap is waived. → false only when something already in flight made it stand down (the ring then asks
  // again); true when it merged, reloaded or had nothing to do.
  const poll = useEffectEvent(async (rung = false): Promise<boolean> => {
    if (src.kind !== "trending") return true; // a profile's library: no poll, a plain Load more
    if (!active) return true; // the Studio's pane not shown: it catches up when it is
    if (busy || polling.current) return false;
    if (!rung && Date.now() - lastFetch.current < POLL_GAP_MS) return true;
    if (!data || data.key !== key || data.items.length === 0) {
      void reload(key);
      return true;
    }
    const newest = data.items.reduce((m, i) => (Date.parse(i.updated_at) > Date.parse(m) ? i.updated_at : m), data.items[0].updated_at);
    const my = gen.current;
    lastFetch.current = Date.now();
    polling.current = true;
    try {
      const res = await fetchList({ ...upstreamOf(filters), status: "all", since: newest, limit: TRENDING_MAX_LIMIT });
      if (gen.current !== my) return true;
      if (res.next_cursor) {
        void reload(key); // more changed than one page holds
        return true;
      }
      const want = filters.status ?? "todo";
      const stateOf = (i: TrendingItem) => (modelX ? (doneFor(i, modelX) ? "done" : "todo") : i.status);
      setData((d) => {
        if (!d || d.key !== key) return d;
        const fresh = new Map(res.items.map((i) => [i.id, i]));
        const have = new Set(d.items.map((i) => i.id));
        const add = res.items.filter((i) => !have.has(i.id) && (want === "all" || stateOf(i) === want));
        // OP3 / TR-8: `since` is inclusive, so a quiet poll answers the newest item again — an answer that changes
        // nothing keeps the list as it is (no new array, no redraw)
        const byId = new Map(d.items.map((i) => [i.id, i]));
        if (!add.length && res.items.every((i) => !have.has(i.id) || sameItem(byId.get(i.id)!, i))) return d;
        const updated = d.items.map((i) => {
          const f = fresh.get(i.id);
          return f && !sameItem(i, f) ? f : i;
        });
        // TO1: an ordered list keeps every card where it is; a new one goes at the end
        const items = kept(d.sorted) ? [...updated, ...add] : [...add, ...updated].sort(byNewest);
        return { ...d, items, total: d.total + add.length, source: res.source, at: Date.now() };
      });
      setError(null);
    } catch (e) {
      if (gen.current === my) setError({ key, message: e instanceof Error ? e.message : String(e) });
    } finally {
      polling.current = false;
    }
    return true;
  });

  // the Studio's pane shown again: catch up (the poll's own 20 s gap still holds)
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) void poll();
    wasActive.current = active;
  }, [active]);
  useEffect(() => {
    if (!active) return;
    // every 3 min while the tab is visible (a hidden tab skips; its return is a focus refresh)
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void poll();
    }, POLL_MS);
    const off = onTabReturn(() => void poll());
    return () => {
      clearInterval(t);
      off();
    };
  }, [active]);

  // the doorbell (see the header) — the Trending feed only (a library, or nothing listed, never subscribes)
  const live = src.kind === "trending";
  useEffect(() => {
    if (!live) return;
    const supabase = createClient();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let first = 0;
    const fire = () => {
      timer = null;
      if (cancelled) return;
      void poll(true).then((ran) => {
        if (!ran && !cancelled) ring(); // something was in flight: once more, after it
      });
    };
    const ring = () => {
      const now = Date.now();
      if (timer) clearTimeout(timer);
      else first = now;
      timer = setTimeout(fire, Math.max(0, Math.min(RING_DEBOUNCE_MS, first + RING_MAX_WAIT_MS - now)));
    };
    // the browser client is a singleton and channel(topic) hands back a channel it already holds under that topic
    // (realtime-js 2.110): this hook is the topic's one holder (TrendingPage mounts it once). removeChannel takes the
    // channel off the client in the same tick (phoenix closes a leaving channel locally), so a remount — StrictMode, a
    // library and back — always gets a fresh one
    const channel = supabase
      .channel(TRENDING_LIVE_TOPIC)
      .on("broadcast", { event: TRENDING_LIVE_EVENT }, ({ payload }) => {
        if (isLivePayload(payload)) ring();
      })
      .subscribe();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [live]);

  // what the page shows: this filter's items, split by the status tab
  const current = data && data.key === key ? data : null;
  // (memoized: the page's derived lists and tiles key on this array — a new one each render redrew the whole grid)
  const items = useMemo(
    () =>
      current
        ? current.items
            // the source rule, before anything else (see the header)
            .filter((i) => (src.kind === "trending" ? inTrendingTab(i) : inLibrary(i)))
            // with a model chosen, Todo / Done is that model's (see the header)
            .filter((i) => want === "all" || (modelX ? (doneFor(i, modelX) ? "done" : "todo") : i.status) === want)
        : null,
    [current, src.kind, want, modelX],
  );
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
    /** TO1: the order the server gave these items (null = none — the page sorts them itself) */
    sorted: current?.sorted ?? null,
    reload: () => void reload(key),
    loadMore: () => void loadMore(),
  };
}

// ── Followed profiles › All content (TH-AC1): GET /api/trending/profiles/feed ──
// One list per `qs` (contentFeedSearch: country · network · kind · sort · period): the first page (48), then 100 a page by its
// next_cursor, appended in the server's order (never re-sorted), each item once (`<network>:<handle>:<id>`), the page's
// `profiles` merged. The last list stays loaded while another view shows (a library opened from a card, and back = the
// same list, no refetch); a new `qs` reads afresh. 503 = this server has no stored feed: `unavailable`, no retry. No poll.

type ContentLoaded = { key: string; items: FeedItem[]; profiles: Record<string, FeedProfile>; next: string | null; total: number; sorted: FeedSort; at: number };

async function fetchContent(qs: string, cursor?: string, limit = FEED_PAGE_SIZE): Promise<TrendingFeedAnswer> {
  const sp = new URLSearchParams(qs);
  sp.set("limit", String(limit));
  if (cursor) sp.set("cursor", cursor);
  const res = await fetch(`/api/trending/profiles/feed?${sp}`, { cache: "no-store" });
  const data = (await res.json().catch(() => null)) as (TrendingFeedAnswer & { error?: unknown }) | null;
  if (res.status === 503) throw new ContentUnavailable();
  if (!res.ok || !data || !Array.isArray(data.items)) throw new Error(typeof data?.error === "string" ? data.error : `All content didn't load (HTTP ${res.status}).`);
  return data;
}
class ContentUnavailable extends Error {}

/** `qs` = the list to show (null = All content is not on screen — what is loaded stays) */
export function useAllContent(qs: string | null) {
  const [data, setData] = useState<ContentLoaded | null>(null);
  const [error, setError] = useState<{ key: string; message: string; unavailable: boolean } | null>(null);
  const [busy, setBusy] = useState<"reload" | "more" | null>(null);
  const gen = useRef(0);
  /** the list asked last (a remount of the view with the same list reads nothing) */
  const asked = useRef<string | null>(null);

  const reload = useCallback(async (k: string) => {
    const my = ++gen.current;
    asked.current = k;
    setBusy("reload");
    try {
      const res = await fetchContent(k);
      if (gen.current !== my) return;
      setData({ key: k, items: mergeContentPage([], res.items), profiles: res.profiles ?? {}, next: res.next_cursor, total: res.total, sorted: res.sorted, at: Date.now() });
      setError(null);
    } catch (e) {
      if (gen.current !== my) return;
      setError({ key: k, message: e instanceof Error ? e.message : String(e), unavailable: e instanceof ContentUnavailable });
    } finally {
      if (gen.current === my) setBusy(null);
    }
  }, []);

  useEffect(() => {
    if (qs && asked.current !== qs) queueMicrotask(() => void reload(qs));
  }, [qs, reload]);

  const loadMore = useCallback(async () => {
    if (!qs || !data || data.key !== qs || !data.next || busy) return;
    const my = gen.current;
    setBusy("more");
    try {
      const res = await fetchContent(qs, data.next, TRENDING_MAX_LIMIT);
      if (gen.current !== my) return;
      setData((d) => (d && d.key === qs ? { ...d, items: mergeContentPage(d.items, res.items), profiles: { ...d.profiles, ...res.profiles }, next: res.next_cursor, total: res.total, at: Date.now() } : d));
      setError(null);
    } catch (e) {
      if (gen.current !== my) return;
      setError({ key: qs, message: e instanceof Error ? e.message : String(e), unavailable: e instanceof ContentUnavailable });
    } finally {
      if (gen.current === my) setBusy(null);
    }
  }, [busy, data, qs]);

  const current = qs && data && data.key === qs ? data : null;
  const err = qs && error && error.key === qs ? error : null;
  return {
    /** null = this list's first page hasn't arrived (or failed — see `error`) */
    items: current?.items ?? null,
    /** the loaded pages' profiles, by "<network>:<handle>" */
    profiles: current?.profiles ?? {},
    total: current?.total ?? 0,
    hasMore: !!current?.next,
    loadingMore: busy === "more",
    reloading: busy === "reload",
    error: err ? err.message : null,
    /** the route answered 503 — this server has no stored feed */
    unavailable: !!err?.unavailable,
    /** the order the server gave the list */
    sorted: current?.sorted ?? null,
    reload: () => {
      if (qs) void reload(qs);
    },
    loadMore: () => void loadMore(),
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

/** A kind's size for the Type control's counts (`Reels · 22` ∣ `Carousels · 3`) — the page loads one kind at a time,
*  so the other one's count is ONE read of the same route (status=all, limit 1) and its `total`; again when the window
*  regains focus. null until it answered (the segment then shows no count — never a guess). */
export function useKindTotal(type: "reel" | "carousel" | null): number | null {
  const [got, setGot] = useState<{ type: string; total: number } | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!type) return;
    let on = true;
    fetchList({ type, status: "all", limit: 1 })
      .then((d) => {
        if (on && Number.isFinite(d.total)) setGot((g) => (g && g.type === type && g.total === d.total ? g : { type, total: d.total }));
      })
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [type, tick]);
  useFocusRefresh(() => setTick((t) => t + 1), !!type);
  return got && got.type === type ? got.total : null;
}
