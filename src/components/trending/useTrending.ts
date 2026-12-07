"use client";

// Trending — a followed profile's library (and, below, All content, the filter lists). OP6 (2026-12-07): the Trending
// tab itself reads the server's view (useTrendingView.ts — the tiles in order, on scroll, the numbers computed there); this
// hook kept the library's part (PR 3 of OP6 moves the library to the same contract).
//   · the list = one followed profile's "reels" (the default) or "posts" (GET /api/trending/profiles/[handle]/reels |
//     posts) in the sort asked; the library and the sort are the list's key, so two never mix. Load more appends the next
//     page by next_cursor (50 first, then 100); a failed read keeps what is shown and says why, with Retry. No poll.
//   · a library has the To do / Done / All seg too (src.status, default todo). The agency's /reels and /posts IGNORE
//     `status`, so the split is here, over the loaded pages, with Trending's All-models semantics (the agency's status);
//     it is NOT in the key — switching it re-filters what is loaded, no refetch. Load more then keeps reading pages (up to
//     SCAN_PAGES per click) until it found a page's worth (50) of matches or the cursor ends.
//   · the source rule, client side too (the routes already apply it): a library drops any item the agency calls a trend
//     (shape.inLibrary) — first, before anything else.
//   · READ ONLY: the page writes nothing here.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { inLibrary } from "@/lib/trending/shape";
import { FEED_PAGE_SIZE, type FeedItem, type FeedProfile, type FeedSort, type TrendingFeedAnswer } from "@/lib/trending/feed";
import { mergeContentPage } from "@/components/trending/trendingModel";
import {
  TRENDING_MAX_LIMIT,
  TRENDING_PAGE_SIZE,
  type TrendingItem,
  type TrendingListAnswer,
  type TrendingListSort,
  type TrendingMeta,
  type TrendingSourceKind,
  type TrendingProfileLibrary,
  type TrendingStatusFilter,
} from "@/lib/trending/types";

/** what the list shows: one followed profile's library, or nothing (every other view — the Trending tab reads its view,
 *  useTrendingView) */
export type FeedSource =
  | { kind: "profile"; handle: string; network?: string; library?: TrendingProfileLibrary; status?: TrendingStatusFilter; sort?: TrendingListSort }
  | { kind: "none" };

/** a FeedSource as one string ("p|<handle>|<network>|reels|posts|<sort>") — the list's identity */
const keyOf = (src: FeedSource): string =>
  src.kind === "profile" ? `p|${src.handle}|${src.network ?? ""}|${src.library === "posts" ? "posts" : "reels"}|${src.sort ?? ""}` : "none";

/** a profile library's Load more under Todo / Done: at most this many pages per click (50, then 100 each) */
const SCAN_PAGES = 8;

type Loaded = {
  /** the list these items answer (keyOf) */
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

const byNewest = (a: TrendingItem, b: TrendingItem) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id);

/** One page of the library a key names (from `cursor`). */
async function fetchPage(k: string, cursor?: string, limit = TRENDING_PAGE_SIZE): Promise<TrendingListAnswer> {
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

/** a followed profile's library (`src`; "none" = nothing listed — what was loaded stays) */
export function useTrending(src: FeedSource) {
  const key = keyOf(src);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [busy, setBusy] = useState<"reload" | "more" | null>(null);
  /** the library's status seg (split here — see the header) */
  const want: TrendingStatusFilter = src.kind === "profile" ? (src.status ?? "todo") : "all";
  /** bumps on every reload: an older answer (a slow page) is dropped */
  const gen = useRef(0);

  const reload = useCallback(async (k: string) => {
    const my = ++gen.current;
    setBusy("reload");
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

  // a library split by status (see the header): Load more reads on until a page's worth matches
  const scan = want !== "all";
  const loadMore = useCallback(async () => {
    if (!data || data.key !== key || !data.next || busy) return;
    const my = gen.current;
    setBusy("more");
    try {
      let next: string | null = data.next;
      let found = 0;
      for (let p = 0; next && p < (scan ? SCAN_PAGES : 1); p++) {
        // OP3 / TR-2: every page after the first is read 100 at a time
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

  // what the page shows: this library's items, split by the status seg
  const current = data && data.key === key ? data : null;
  // (memoized: the page's derived lists and tiles key on this array — a new one each render redrew the whole grid)
  const items = useMemo(
    () => (current ? current.items.filter(inLibrary).filter((i) => want === "all" || i.status === want) : null),
    [current, want],
  );
  const err = error && error.key === key ? error.message : null;

  return {
    /** null = the first page of this library hasn't arrived (or failed — see `error`) */
    items,
    total: current?.total ?? 0,
    hasMore: !!current?.next,
    loadingMore: busy === "more",
    reloading: busy === "reload",
    error: err,
    /** the last successful fetch (ms) */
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
