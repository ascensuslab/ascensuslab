"use client";

// Trending — All content (followed profiles' feed) and the filter lists. OP6 (2026-12-07): the Trending tab and a followed
// profile's library read the server's view (useTrendingView.ts — the tiles in order, on scroll, the numbers computed
// there; PR 3 moved the library, which read up to 1,000 here and split its Status over what it had loaded).
//   · READ ONLY: the page writes nothing here.

import { useCallback, useEffect, useRef, useState } from "react";
import { FEED_PAGE_SIZE, type FeedItem, type FeedProfile, type FeedSort, type TrendingFeedAnswer } from "@/lib/trending/feed";
import { mergeContentPage } from "@/components/trending/trendingModel";
import { NO_MADE, mergeMade, readMadeById, type MadeById } from "@/lib/trending/made";
import { TRENDING_MAX_LIMIT, type TrendingMeta } from "@/lib/trending/types";

// ── Followed profiles › All content (TH-AC1): GET /api/trending/profiles/feed ──
// One list per `qs` (contentFeedSearch: country · network · kind · sort · period): the first page (48), then 100 a page by its
// next_cursor, appended in the server's order (never re-sorted), each item once (`<network>:<handle>:<id>`), the page's
// `profiles` merged. The last list stays loaded while another view shows (a library opened from a card, and back = the
// same list, no refetch); a new `qs` reads afresh. 503 = this server has no stored feed: `unavailable`, no retry. No poll.

type ContentLoaded = { key: string; items: FeedItem[]; profiles: Record<string, FeedProfile>; made: MadeById; next: string | null; total: number; sorted: FeedSort; at: number };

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
      setData({ key: k, items: mergeContentPage([], res.items), profiles: res.profiles ?? {}, made: readMadeById(res.made), next: res.next_cursor, total: res.total, sorted: res.sorted, at: Date.now() });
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
      setData((d) => (d && d.key === qs ? { ...d, items: mergeContentPage(d.items, res.items), profiles: { ...d.profiles, ...res.profiles }, made: mergeMade(d.made, readMadeById(res.made)), next: res.next_cursor, total: res.total, at: Date.now() } : d));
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
    /** HD1: the loaded pages' items made from (the Status filter's Done) */
    made: current?.made ?? NO_MADE,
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
