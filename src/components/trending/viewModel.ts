// Trending's view, browser side (OP6, 2026-12-07) — pure: what useTrendingView keeps between answers. The server says
// which tiles the filters leave, in order (GET /api/trending/view — lib/trending/view.ts); the page holds the full items
// of a prefix of them and reads the next ones on scroll.

import type { TrendingItem } from "@/lib/trending/types";

/** the tiles a read past the loaded ones asks for at most (the items route's cap) */
export const VIEW_MORE = 100;

/** A quiet refresh of the SAME filters: the tiles keep their places (nothing jumps under the reader), a tile the
 *  filters no longer leave goes, a new one goes at the end — the rule the poll always had (TO1). A new filter set is
 *  never merged: it starts from the server's order. */
export function keptOrder(was: readonly string[], now: readonly string[]): string[] {
  const still = new Set(now);
  const had = new Set(was);
  return [...was.filter((id) => still.has(id)), ...now.filter((id) => !had.has(id))];
}

/** how many of `ids`, from the top, have their item here — the tiles the grid can draw without a gap */
export function loadedCount(ids: readonly string[], byId: ReadonlyMap<string, TrendingItem>): number {
  let n = 0;
  while (n < ids.length && byId.has(ids[n])) n++;
  return n;
}

/** the next ids to read: the first VIEW_MORE past the drawable prefix that are not held (an id gone since the view was
 *  read stays missing — `skipped` holds those, so the prefix can pass them) */
export function nextToLoad(ids: readonly string[], byId: ReadonlyMap<string, TrendingItem>, skipped: ReadonlySet<string>, n = VIEW_MORE): string[] {
  const out: string[] = [];
  for (const id of ids) {
    if (out.length >= n) break;
    if (!byId.has(id) && !skipped.has(id)) out.push(id);
  }
  return out;
}

/** the items to draw: the ids in order, while each is held (a skipped id — gone since — is passed over) */
export function drawable(ids: readonly string[], byId: ReadonlyMap<string, TrendingItem>, skipped: ReadonlySet<string>): TrendingItem[] {
  const out: TrendingItem[] = [];
  for (const id of ids) {
    const it = byId.get(id);
    if (it) out.push(it);
    else if (!skipped.has(id)) break;
  }
  return out;
}

/** the same item as far as the page can tell (a refresh answers the same item again, unchanged) */
export const sameItem = (a: TrendingItem, b: TrendingItem): boolean => a === b || (a.updated_at === b.updated_at && JSON.stringify(a) === JSON.stringify(b));

/** `byId` with `fresh` in place of the held ones (an unchanged one keeps its identity — its tile does not redraw);
 *  the same map when nothing changed */
export function withFresh(byId: ReadonlyMap<string, TrendingItem>, fresh: readonly TrendingItem[], addNew = true): ReadonlyMap<string, TrendingItem> {
  let out: Map<string, TrendingItem> | null = null;
  for (const it of fresh) {
    const had = byId.get(it.id);
    if (had ? sameItem(had, it) : !addNew) continue;
    out ??= new Map(byId);
    out.set(it.id, it);
  }
  return out ?? byId;
}
