"use client";

// Saved · the state of a ranked view (SV3; savedRank.ts has the rules). The last views read are kept, so going back to a
// sort is at once; another folder drops them, a write (`tick`) all but the one on screen, which stays until its new answer is in.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LIST_MAX, LIST_PAGE, isRankSort, type SavedUrl } from "@/lib/saved/model";
import { entriesWithViral } from "@/lib/saved/viral";
import { bareReels, joinNext, nextIdsOf, rankKeyOf, savedSourceOf, settleRank, type RankView, type SavedSource } from "@/components/saved/savedRank";
import { readSavedPage, readSavedRank, readSavedViral, type ListAnswer } from "@/components/saved/useSaved";

const VIEWS_KEPT = 4;
/** a search is asked once the typing pauses */
const TYPING_MS = 250;
/** SV4: a partial order is asked again after this */
const REASK_MS = 4_000;
const NO_NUMBERS: ReadonlyMap<string, number> = new Map();

export function useSavedRank(o: {
  url: Pick<SavedUrl, "folder" | "sort" | "type" | "character" | "q">;
  recursive: boolean;
  listKey: string;
  tick: number;
  /** Saved › Trash: nothing is ranked */
  off: boolean;
  /** every entry of the saved list is loaded */
  listWhole: boolean;
  /** Trending now's clock */
  now: number;
  /** a view came in: the whole saved list when the answer is it (with its multipliers), else null */
  onFresh: (whole: ListAnswer | null) => void;
  /** a next page came in */
  onPage: () => void;
  /** SV4: nothing scrolled, opened or selected: the tiles may still change places */
  still: () => boolean;
}): { source: SavedSource; data: ListAnswer | null; error: string | null; setup: boolean; seen: readonly RankView[]; next: (limit: number) => void } {
  const { recursive, listKey, tick, now, onFresh, onPage, still } = o;
  const { folder, sort, type, character } = o.url;
  const q = o.url.q.trim();
  const key = rankKeyOf(listKey, o.url);
  const ranked = isRankSort(sort) && !o.off;
  const [views, setViews] = useState<readonly RankView[]>([]);
  const view = ranked ? views.find((v) => v.key === key) : undefined;
  const source = savedSourceOf({ ranked, view, listWhole: o.listWhole });
  const [at, setAt] = useState({ tick, listKey });
  if (at.tick !== tick || at.listKey !== listKey) {
    setAt({ tick, listKey });
    setViews((vs) => vs.filter((v) => v === view && !!v.data)); // (Reload after an error: the wait, not its words)
  }

  // ── the order and its first page ──
  const held = useRef<RankView | undefined>(undefined);
  useEffect(() => {
    held.current = view;
  }, [view]);
  const on = ranked && source !== "list";
  useEffect(() => {
    if (!on || !isRankSort(sort)) return;
    const was = held.current;
    if (was && was.tick === tick) return; // read, or said why not
    let live = true;
    const again = !!was?.data;
    const keep = was?.data ? was.data.offset + was.data.limit : 0;
    const put = (v: RankView) => setViews((vs) => [v, ...vs.filter((x) => x.key !== key)].slice(0, VIEWS_KEPT));
    const read = async () => {
      try {
        // (a re-read keeps the page's own clock: an hour on screen does not move the tiles)
        let data = await readSavedRank({ folder, recursive, sort, type, character, q, limit: Math.min(LIST_MAX, Math.max(LIST_PAGE, keep)), ...(again ? { now } : {}) });
        // a re-read brings back the whole loaded window
        while (live && data.limit < keep) {
          const ids = nextIdsOf(data, LIST_MAX);
          const more = ids && joinNext(data, await readSavedPage(folder, recursive, ids), LIST_MAX);
          if (!more) break;
          data = more;
        }
        if (!live) return;
        put({ key, tick, data, error: null, setup: false });
        onFresh(!data.has_more && !type && !character && !q && !!data.order?.viral && !data.order.partial ? data : null);
      } catch (e) {
        if (!live) return;
        const setup = !!(e as { setup?: boolean }).setup;
        put({ key, tick, data: was?.data ?? null, error: setup ? null : e instanceof Error ? e.message : String(e), setup });
      }
    };
    const timer = q && !again ? setTimeout(() => void read(), TYPING_MS) : null;
    if (!timer) void read();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [on, key, tick, folder, recursive, sort, type, character, q, now, onFresh]);

  // ── SV4: an order some multipliers are missing from: asked again once, quietly (savedRank.settleRank) ──
  const partial = view && !view.reasked && view.data?.order?.partial ? view.data.order : null;
  useEffect(() => {
    if (!on || !partial || !isRankSort(sort)) return;
    let live = true;
    const timer = setTimeout(async () => {
      const loaded = held.current?.data;
      const limit = Math.min(LIST_MAX, Math.max(LIST_PAGE, loaded ? loaded.offset + loaded.limit : 0));
      const got = await readSavedRank({ folder, recursive, sort, type, character, q, limit }).catch(() => null);
      if (!live) return;
      const may = still();
      setViews((vs) => vs.map((v) => (v.key === key && v.data?.order === partial ? { ...v, reasked: true, data: got ? settleRank(v.data, got, may) : v.data } : v)));
    }, REASK_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [on, partial, key, folder, recursive, sort, type, character, q, still]);

  // ── the next pages, by their ids (one read at a time) ──
  const paging = useRef(false);
  const next = useCallback(
    (limit: number) => {
      const d = view?.data;
      const ids = nextIdsOf(d, limit);
      if (!d || !ids || paging.current) return;
      paging.current = true;
      readSavedPage(folder, recursive, ids)
        .then((got) => {
          paging.current = false;
          setViews((vs) => vs.map((v) => (v.key === key && v.data?.order === d.order ? { ...v, data: joinNext(v.data!, got, limit) ?? v.data } : v)));
          onPage();
        })
        .catch(() => {
          paging.current = false; // the sentinel asks again when it next comes into view (Select all: a second press)
        });
    },
    [view, key, folder, recursive, onPage, setViews],
  );

  // ── Most viewed · Most liked: the multipliers after the tiles ──
  const [numbers, setNumbers] = useState(NO_NUMBERS);
  const asked = useRef<Set<string>>(new Set());
  const late = sort === "views" || sort === "likes" ? view?.data : undefined;
  useEffect(() => {
    if (!late) return;
    const ids = bareReels(late.entries, asked.current).slice(0, LIST_MAX);
    if (!ids.length) return;
    ids.forEach((id) => asked.current.add(id));
    readSavedViral(ids)
      .then((got) => setNumbers((n) => new Map([...n, ...Object.entries(got)])))
      .catch(() => {}); // the tiles stay without a badge
  }, [late]);

  const data = useMemo(() => (view?.data && late && numbers.size ? { ...view.data, entries: entriesWithViral(view.data.entries, numbers) } : (view?.data ?? null)), [view, late, numbers]);
  return { source, data, error: view?.error ?? null, setup: !!view?.setup, seen: views, next };
}
