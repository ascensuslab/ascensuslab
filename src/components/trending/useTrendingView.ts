"use client";

// Trending — the Trending tab's data (OP6, 2026-12-07 — Bartolic: « Load on scroll »). The server computes the view of
// the page's filters (GET /api/trending/view — lib/trending/view.ts, with the page's own functions): every tile the
// filters leave, in order (`ids`), the first 60 full, and the header's and filter row's numbers (`summary`). The page
// draws the held prefix and reads the next 100 as the scroller nears its end (GET /api/trending/view/items?ids=).
// Before OP6 the browser read the whole kind (pages of 50, up to 1,000) to compute the same numbers itself.
//   · the key = the page's query (trSearch: kind, sort, every filter, the character). A new key asks the server; until
//     it answers the last answer stays on screen (`pending` — the page re-filters it at once, so a narrowing filter is
//     instant), an older answer is dropped, a failure keeps what is shown and says why (Retry);
//   · the live merge — the same triggers as before: the doorbell (`trending:live`, liveTopic.ts: a 1.5 s trailing debounce,
//     at most 6 s after a burst's first ring, the 20 s gap waived), the 3-minute poll while the tab is visible, a return
//     to the tab (useFocusRefresh, shared, once a minute), the Studio's pane shown again. Each re-asks the view with
//     `since` = the last answer's asOf: the numbers are replaced, the tiles keep their places (a gone one leaves, a new
//     one goes at the end — viewModel.keptOrder), the held items that changed are read again in place;
//   · `active` false (the Studio's Trending pane while another source is shown): no poll, no ring, no refresh;
//   · Select all reads every tile first (`loadAll`, 4 reads at a time).
// A followed profile's library (OP6 PR 3) is the same contract: its query = the page's libSearch (profile=…), the same
// routes answer it; `live: false` — a library has no poll, ring or refresh (as before). All content: useAllContent.
// HK1 (2026-12-13, trendingKept.ts): the view as it stood when this page was last left in this tab paints at once on
// the first reload, for the same keeper and query key, under 10 min, taken once; the fresh view replaces it. A failed
// read or none in 10 s takes it down. Leaving keeps the held view (the live merge's updates included) for the next visit.

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { onTabReturn } from "@/components/trending/useFocusRefresh";
import { createClient } from "@/lib/supabase/client";
import { TRENDING_LIVE_EVENT, TRENDING_LIVE_TOPIC, isLivePayload } from "@/lib/trending/liveTopic";
import type { TrendingViewAnswer, TrendingViewSummary } from "@/lib/trending/view";
import type { TrendingItem, TrendingListSort, TrendingSourceKind } from "@/lib/trending/types";
import { VIEW_MORE, drawable, keptOrder, nextToLoad, summaryWhileRead, withFresh } from "@/components/trending/viewModel";
import { earlyViewOr, takeTrendingEarly, trendingViewUrl } from "@/lib/early/trendingEarly";
import { useKeeper } from "@/components/studio/play/keep/useKept";
import { KEPT_FRESH_WAIT_MS, keeperOk } from "@/lib/keptList";
import { keptOfHeld, trendingKept } from "@/components/trending/trendingKept";
import { NO_MADE, readMadeById, type MadeById } from "@/lib/trending/made";

const POLL_MS = 3 * 60_000;
const POLL_GAP_MS = 20_000;
/** a ring refreshes this long after the LAST ring of a burst … */
const RING_DEBOUNCE_MS = 1_500;
/** … and never later than this after the burst's FIRST ring */
const RING_MAX_WAIT_MS = 6_000;
/** Select all reads this many pages at once */
const LOAD_ALL_PARALLEL = 4;

type Held = {
  /** the page's query these ids answer */
  key: string;
  ids: string[];
  byId: ReadonlyMap<string, TrendingItem>;
  /** ids read and not answered (gone since the view was read) — passed over */
  skipped: ReadonlySet<string>;
  summary: TrendingViewSummary;
  /** a library's view: the character its Status was read for */
  character: string | null;
  /** HD1: the items made from (the answer's `made`) — the page's re-filter reads it */
  made: MadeById;
  asOf: string | null;
  sorted: TrendingListSort | null;
  source: TrendingSourceKind;
  /** the last successful read, ms */
  at: number;
};

async function getJson<T>(url: string, what: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { cache: "no-store", signal });
  const data = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
  if (!res.ok || !data) throw new Error(typeof data?.error === "string" ? data.error : `${what} didn't load (HTTP ${res.status}).`);
  return data;
}
const fetchView = (qs: string, extra: Record<string, string>, signal?: AbortSignal) =>
  getJson<TrendingViewAnswer>(trendingViewUrl(qs, extra), "The feed", signal);
/** the full items of `ids` (≤ VIEW_MORE), in that order — `qs` the view's query (a library's names the library) */
async function fetchItems(qs: string, ids: readonly string[]): Promise<TrendingItem[]> {
  const out: TrendingItem[] = [];
  for (let k = 0; k < ids.length; k += VIEW_MORE) {
    const d = await getJson<{ items: TrendingItem[] }>(`/api/trending/view/items?ids=${ids.slice(k, k + VIEW_MORE).map(encodeURIComponent).join(",")}${qs ? `&${qs}` : ""}`, "The next reels");
    out.push(...d.items);
  }
  return out;
}

/** `qs` = the view's query (the Trending tab's trSearch, a library's libSearch); null = not on screen (what is held
 *  stays). `live` false: no poll, ring or refresh (a library) */
export function useTrendingView(qs: string | null, active = true, { live: liveOn = true }: { live?: boolean } = {}) {
  const [held, setHeld] = useState<Held | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [busy, setBusy] = useState<"reload" | "more" | null>(null);
  /** the key asked last; an answer for another key is dropped */
  const asked = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const lastFetch = useRef(0);
  /** a quiet refresh in flight — never two at once */
  const refreshing = useRef(false);
  const heldRef = useRef(held);
  useEffect(() => {
    heldRef.current = held;
  }, [held]);
  // HK1: the keeper (the kept view is this keeper's); the key whose kept view is on screen (no read has answered it yet)
  const who = useKeeper();
  const whoRef = useRef(who);
  useLayoutEffect(() => {
    whoRef.current = who;
  });
  const painted = useRef<string | null>(null);
  /** the first reload of this page takes the kept view (later ones: a filter, Retry — none) */
  const firstReload = useRef(true);

  const reload = useCallback(async (k: string) => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    asked.current = k;
    setBusy("reload");
    lastFetch.current = Date.now();
    // HK1: the view kept when this page was last left (trendingKept.ts), taken once for this keeper and key, painted one
    // task later unless the fresh view is in by then (a document load's boot read); a keeper of "me" takes nothing
    const kept = firstReload.current && keeperOk(whoRef.current) ? ((firstReload.current = false), trendingKept.take(whoRef.current, k)) : null;
    let answered = false;
    let late: ReturnType<typeof setTimeout> | null = null;
    const unpaint = () => {
      if (late) clearTimeout(late);
      if (painted.current !== k) return;
      painted.current = null;
      setHeld((h) => (h && h.key === k ? null : h));
    };
    if (kept)
      setTimeout(() => {
        if (answered || asked.current !== k || ctl.signal.aborted) return;
        painted.current = k;
        setHeld({ key: k, ids: kept.ids, byId: new Map(kept.items.map((i) => [i.id, i])), skipped: new Set(), summary: kept.summary, character: kept.character, made: readMadeById(kept.made), asOf: kept.asOf, sorted: kept.sorted, source: kept.source, at: kept.at });
        late = setTimeout(() => {
          if (answered || asked.current !== k) return;
          unpaint();
          setError({ key: k, message: `The feed did not answer in ${KEPT_FRESH_WAIT_MS / 1000} s.` });
        }, KEPT_FRESH_WAIT_MS);
      }, 0);
    try {
      // SP-W5 6: a document load of /trending started this read with the document (lib/early/trendingEarly.ts) — taken
      // once, used only for this key, under 10 s, when it is a clean view; else the read as before
      const v = await earlyViewOr(takeTrendingEarly(k), () => fetchView(k, {}, ctl.signal));
      answered = true;
      if (asked.current !== k || ctl.signal.aborted) return;
      if (late) clearTimeout(late);
      painted.current = null;
      setHeld({ key: k, ids: v.ids, byId: new Map(v.items.map((i) => [i.id, i])), skipped: new Set(), summary: v.summary, character: v.character ?? null, made: readMadeById(v.made), asOf: v.asOf, sorted: v.sorted ?? null, source: v.source, at: Date.now() });
      setError(null);
    } catch (e) {
      answered = true;
      if (asked.current !== k || ctl.signal.aborted) return;
      unpaint(); // HK1: a kept view never stands for a read that failed
      setError({ key: k, message: e instanceof Error ? e.message : String(e) });
    } finally {
      if (asked.current === k && !ctl.signal.aborted) setBusy(null);
    }
  }, []);

  // HK1: leaving keeps the held view for the next visit in this tab — a read's answer (never a kept view nobody read
  // again), for the keeper of this render; a cleanup that runs because the keeper changed keeps nothing, and neither does
  // one after a sign-out (the store's epoch moved)
  useEffect(() => {
    const since = trendingKept.epoch();
    return () => {
      if (whoRef.current !== who) return;
      const h = heldRef.current;
      if (!h || painted.current === h.key) return;
      trendingKept.keep(who, h.key, keptOfHeld(h), { since });
    };
  }, [who]);

  useEffect(() => {
    // a microtask, like the neighbours: reload sets its busy flag at once (no setState in the effect body)
    if (qs !== null && asked.current !== qs) queueMicrotask(() => void reload(qs));
  }, [qs, reload]);

  const current = held && held.key === qs ? held : null;

  /** read the next `n` tiles past the held prefix → whether there was anything to read */
  const readNext = useCallback(async (h: Held, n: number): Promise<boolean> => {
    const want = nextToLoad(h.ids, h.byId, h.skipped, n);
    if (!want.length) return false;
    const got = await fetchItems(h.key, want);
    const answered = new Set(got.map((i) => i.id));
    setHeld((d) => {
      if (!d || d.key !== h.key) return d;
      const missing = want.filter((id) => !answered.has(id));
      return { ...d, byId: withFresh(d.byId, got), skipped: missing.length ? new Set([...d.skipped, ...missing]) : d.skipped, at: Date.now() };
    });
    return true;
  }, []);

  const loadMore = useCallback(async () => {
    if (!current || busy) return;
    setBusy("more");
    try {
      await readNext(current, VIEW_MORE);
      setError(null);
    } catch (e) {
      setError({ key: current.key, message: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }, [busy, current, readNext]);

  /** every tile of the view held (Select all) — `LOAD_ALL_PARALLEL` reads at a time */
  const loadAll = useCallback(async () => {
    const h = heldRef.current;
    if (!h || h.key !== qs) return;
    const want = nextToLoad(h.ids, h.byId, h.skipped, h.ids.length);
    if (!want.length) return;
    setBusy("more");
    try {
      const chunks: string[][] = [];
      for (let k = 0; k < want.length; k += VIEW_MORE) chunks.push(want.slice(k, k + VIEW_MORE));
      for (let k = 0; k < chunks.length; k += LOAD_ALL_PARALLEL) {
        const parts = await Promise.all(chunks.slice(k, k + LOAD_ALL_PARALLEL).map((ids) => fetchItems(h.key, ids)));
        const got = parts.flat();
        const asked = chunks.slice(k, k + LOAD_ALL_PARALLEL).flat();
        const answered = new Set(got.map((i) => i.id));
        setHeld((d) => {
          if (!d || d.key !== h.key) return d;
          const missing = asked.filter((id) => !answered.has(id));
          return { ...d, byId: withFresh(d.byId, got), skipped: missing.length ? new Set([...d.skipped, ...missing]) : d.skipped, at: Date.now() };
        });
      }
      setError(null);
    } catch (e) {
      setError({ key: h.key, message: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }, [qs]);

  // the live merge (see the header) — an effect event, so the timers always see the current list. `rung`: a ring asked
  // for it, the 20 s gap is waived. → false only when something in flight made it stand down (the ring then asks again)
  const refresh = useEffectEvent(async (rung = false): Promise<boolean> => {
    if (!active || !liveOn || qs === null) return true;
    if (busy || refreshing.current) return false;
    if (!rung && Date.now() - lastFetch.current < POLL_GAP_MS) return true;
    const h = heldRef.current;
    if (!h || h.key !== qs) {
      void reload(qs);
      return true;
    }
    lastFetch.current = Date.now();
    refreshing.current = true;
    try {
      const v = await fetchView(h.key, h.asOf ? { since: h.asOf } : {});
      if (asked.current !== h.key) return true;
      // the held tiles that changed since (all of them when too many did), read again in place
      const fresh = new Set(v.items.map((i) => i.id));
      const stale = [...h.byId.keys()].filter((id) => !fresh.has(id) && (v.changed === null || (v.changed ?? []).includes(id)));
      const again = stale.length ? await fetchItems(h.key, stale) : [];
      if (asked.current !== h.key) return true;
      setHeld((d) => {
        if (!d || d.key !== h.key) return d;
        const byId = withFresh(withFresh(d.byId, v.items), again, false);
        const ids = keptOrder(d.ids, v.ids);
        const madeNow = readMadeById(v.made);
        const made = JSON.stringify(madeNow) === JSON.stringify(d.made) ? d.made : madeNow;
        const same = byId === d.byId && made === d.made && ids.length === d.ids.length && ids.every((id, i) => id === d.ids[i]) && JSON.stringify(v.summary) === JSON.stringify(d.summary);
        return same ? { ...d, asOf: v.asOf, at: Date.now() } : { ...d, ids, byId, made, summary: v.summary, asOf: v.asOf, source: v.source, at: Date.now() };
      });
      setError(null);
    } catch (e) {
      if (asked.current === h.key) setError({ key: h.key, message: e instanceof Error ? e.message : String(e) });
    } finally {
      refreshing.current = false;
    }
    return true;
  });

  // the Studio's pane shown again: catch up (the 20 s gap still holds)
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) void refresh();
    wasActive.current = active;
  }, [active]);
  useEffect(() => {
    if (!active || !liveOn) return;
    // every 3 min while the tab is visible (a hidden tab skips; its return is a focus refresh)
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const off = onTabReturn(() => void refresh());
    return () => {
      clearInterval(t);
      off();
    };
  }, [active, liveOn]);

  // the doorbell — one channel per page (TrendingPage mounts this hook once). The browser client is a singleton and
  // channel(topic) hands back a channel it already holds under that topic (realtime-js 2.110); removeChannel takes it off
  // in the same tick, so a remount (StrictMode, a library and back) always gets a fresh one
  const live = active && liveOn && qs !== null;
  useEffect(() => {
    if (!live) return;
    const supabase = createClient();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let first = 0;
    const fire = () => {
      timer = null;
      if (cancelled) return;
      void refresh(true).then((ran) => {
        if (!ran && !cancelled) ring(); // something was in flight: once more, after it
      });
    };
    const ring = () => {
      const now = Date.now();
      if (timer) clearTimeout(timer);
      else first = now;
      timer = setTimeout(fire, Math.max(0, Math.min(RING_DEBOUNCE_MS, first + RING_MAX_WAIT_MS - now)));
    };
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

  // what the page shows: this query's held tiles; while a new query is read, the last answer (the page re-filters it)
  const shown = current ?? (qs !== null && held && (!error || error.key !== qs) ? held : null);
  const items = useMemo(() => (shown ? drawable(shown.ids, shown.byId, shown.skipped) : null), [shown]);
  const err = error && error.key === qs ? error.message : null;
  const held_ = shown ? shown.ids.length - shown.skipped.size : 0;

  return {
    /** null = nothing to show yet for this query (or it failed — see `error`) */
    items,
    /** every tile the filters leave, in order (null = not read yet) */
    ids: current?.ids ?? null,
    /** the header's and the filter row's numbers: this query's; while it is read, the last answer's (a Type switch swaps
     *  the two kinds' counts — summaryWhileRead); null before the first answer */
    summary: current ? current.summary : shown && qs !== null ? summaryWhileRead(shown.summary, shown.key, qs) : null,
    /** the tiles the filters leave */
    total: current ? current.summary.shown : 0,
    hasMore: !!current && (items?.length ?? 0) < held_,
    loadingMore: busy === "more",
    reloading: busy === "reload",
    /** the tiles on screen answer an older query (the page dims them) */
    pending: !!shown && shown !== current,
    error: err,
    updatedAt: current?.at ?? null,
    source: current?.source ?? held?.source ?? null,
    /** the order the server gave (the page never re-sorts it) */
    sorted: current?.sorted ?? null,
    /** a library's view: the character the server read its Status for (null = none, or not answered yet) */
    character: shown?.character ?? null,
    /** HD1: the items made from, as the server read them with the tiles shown */
    made: shown?.made ?? NO_MADE,
    reload: () => {
      if (qs !== null) void reload(qs);
    },
    loadMore: () => void loadMore(),
    loadAll,
  };
}
