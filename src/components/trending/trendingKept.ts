// HK1 (2026-12-13; his yes 05:56Z, lib/keptList.ts): the Trending view as it stood when the page was LEFT, kept in this
// tab so that coming back paints its tiles at once while the view read (always made, always the one that counts) runs.
//   - What: the held view for the page's query key (trSearch, a library's libSearch): every id the filters leave (gone
//     ones out), the first TRENDING_KEPT_ITEMS tiles drawn (the view's first page — a return starts at the top), the
//     numbers, the character, asOf, the order and the source — the live merge's updates included. Its time is the last
//     read's (`at`), not the leave's.
//   - useTrendingView's first reload takes it (once, this keeper, this key, under 10 min) and paints it one task later
//     unless the fresh view is already in; the fresh view then replaces it (never a merge). A failed read or none in
//     10 s → it is taken down and the page says why, as without it. While it shows, the hook is "reloading": no
//     refresh, ring or next page runs on it.

import { keptList } from "@/lib/keptList";
import { isViewAnswer } from "@/lib/early/trendingEarly";
import type { TrendingViewSummary } from "@/lib/trending/view";
import type { MadeById } from "@/lib/trending/made";
import type { TrendingItem, TrendingListSort, TrendingSourceKind } from "@/lib/trending/types";

/** the sessionStorage key */
export const TRENDING_KEPT_KEY = "trending-kept:v1";
/** the tiles kept: the view's first page (lib/trending/view.ts VIEW_FIRST_PAGE, pinned equal) */
export const TRENDING_KEPT_ITEMS = 60;

export type KeptView = {
  ids: string[];
  items: TrendingItem[];
  summary: TrendingViewSummary;
  character: string | null;
  /** HD1: the items made from (absent in a view kept before it) */
  made?: MadeById;
  asOf: string | null;
  sorted: TrendingListSort | null;
  source: TrendingSourceKind;
  /** the last read of it, ms */
  at: number;
};
/** the hook's held view (useTrendingView Held, the fields kept) */
export type HeldView = Omit<KeptView, "items"> & { byId: ReadonlyMap<string, TrendingItem>; skipped: ReadonlySet<string> };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strOrNull = (v: unknown) => v === null || typeof v === "string";

/** the kept shape: a view (isViewAnswer) whose ids are strings and whose tiles each carry an id, plus its fields. Pure. */
export function isKeptView(v: unknown): v is KeptView {
  if (!isViewAnswer(v) || !isObj(v)) return false;
  const o = v as Record<string, unknown> & { ids: unknown[]; items: unknown[] };
  return (
    o.ids.every((x) => typeof x === "string") &&
    o.items.every((i) => isObj(i) && typeof i.id === "string") &&
    strOrNull(o.character) && strOrNull(o.asOf) && strOrNull(o.sorted) && typeof o.source === "string" && typeof o.at === "number"
  );
}

export const trendingKept = keptList<KeptView>(TRENDING_KEPT_KEY, isKeptView);
/** sign-out (AccountMenu) */
export const clearTrendingKept = (): void => trendingKept.clear();

/** the held view → what is kept: the ids without the gone ones, the drawn prefix's first TRENDING_KEPT_ITEMS tiles. Pure. */
export function keptOfHeld(h: HeldView): KeptView {
  const ids = h.skipped.size ? h.ids.filter((id) => !h.skipped.has(id)) : [...h.ids];
  const items: TrendingItem[] = [];
  for (const id of ids) {
    if (items.length >= TRENDING_KEPT_ITEMS) break;
    const it = h.byId.get(id);
    if (!it) break;
    items.push(it);
  }
  return { ids, items, summary: h.summary, character: h.character, made: h.made, asOf: h.asOf, sorted: h.sorted, source: h.source, at: h.at };
}
