// Saved · the Trending Hub's sorts in the browser (SV3, 2026-12-14; docs/SAVED.md). PURE (useSavedRank holds the state).
// The server answers the whole ORDER as ids beside its first page (GET /api/saved/items?sort=…&order=1 → SavedRank): the
// page on screen is final, and every next page is read by the ids that follow (POST /api/saved/page). The order is never
// made twice, so a tile on screen never moves.

import { appendSavedPage, entryIdOf, type SavedEntry, type SavedPageAnswer, type SavedUrl } from "@/lib/saved/model";
import { entriesWithViral } from "@/lib/saved/viral";
import type { ListAnswer } from "@/components/saved/useSaved";

/** one ranked view read: `tick` = the page's re-read count it was read at; `reasked` (SV4) = its partial order was asked again */
export type RankView = { key: string; tick: number; data: ListAnswer | null; error: string | null; setup: boolean; reasked?: boolean };
/** a ranked view's key: its folder (`listKey`), its sort and what the server filters by (the Filters popover's stay here) */
export const rankKeyOf = (listKey: string, u: Pick<SavedUrl, "sort" | "type" | "character" | "q">): string => [listKey, u.sort, u.type ?? "", u.character ?? "", u.q.trim()].join("|");

/** where the grid's list comes from. `rank` = the server's order (its view is here); `list` = the saved list (no ranked
 *  sort, or every entry of it is loaded: ranked here by the model's own rule, at once); `wait` = the order is not here yet */
export type SavedSource = "rank" | "list" | "wait";
export const savedSourceOf = (o: { ranked: boolean; view: Pick<RankView, "data"> | undefined; listWhole: boolean }): SavedSource => (!o.ranked ? "list" : o.view?.data ? "rank" : o.listWhole ? "list" : "wait");

/** the ids the next `limit` of each list are read by; null = all of it is here */
export function nextIdsOf(d: ListAnswer | null | undefined, limit: number): { ids: string[]; generationIds: string[] } | null {
  if (!d?.has_more || !d.order) return null;
  const from = d.offset + d.limit;
  return { ids: d.order.entries.slice(from, from + limit), generationIds: d.order.outputs.slice(from, from + limit) };
}
/** the page read by those ids, joined at the end of `d`, its reels with the multipliers the order came with */
export function joinNext(d: ListAnswer, got: { entries: SavedEntry[]; outputs: SavedPageAnswer["outputs"] }, limit: number): ListAnswer | null {
  const order = d.order;
  if (!order) return null;
  const offset = d.offset + d.limit;
  const at = new Map(order.viral ? order.entries.slice(offset, offset + limit).map((id, i) => [id, order.viral![offset + i]]) : []);
  const mult = new Map(got.entries.map((e) => [e.item.id, at.get(entryIdOf(e)) ?? null]));
  return appendSavedPage(d, {
    entries: entriesWithViral(got.entries, mult),
    outputs: got.outputs ?? [],
    offset,
    limit,
    has_more: offset + limit < Math.max(order.entries.length, order.outputs.length),
    entry_total: order.entries.length,
    output_total: order.outputs.length,
    total: order.entries.length + order.outputs.length,
  });
}

const sameIds = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id, i) => id === b[i]);
/** SV4: a view whose order was `partial`, asked again (`got`). The same order → its missing multipliers alone. Another one →
 *  taken only while the grid is as it was first shown (`still`) and `got` has all that is loaded; else the view stays */
export function settleRank(d: ListAnswer, got: ListAnswer, still: boolean): ListAnswer {
  if (!d.order || !got.order) return d;
  if (sameIds(d.order.entries, got.order.entries) && sameIds(d.order.outputs, got.order.outputs)) {
    const at = new Map(got.order.entries.map((id, i) => [id, got.order!.viral?.[i] ?? null]));
    const mult = new Map(d.entries.map((e) => [e.item.id, at.get(entryIdOf(e)) ?? null]));
    return { ...d, order: got.order, entries: entriesWithViral(d.entries, mult) };
  }
  return still && got.offset + got.limit >= d.offset + d.limit ? got : d;
}

/** the reels on screen whose multiplier was not asked yet (Most viewed · Most liked: the tiles don't wait for it) */
export const bareReels = (entries: readonly SavedEntry[], asked: ReadonlySet<string>): string[] => [
  ...new Set(entries.filter((e) => e.item.type === "reel" && !!e.item.stats && typeof e.item.stats.viral_multiplier !== "number" && !asked.has(e.item.id)).map((e) => e.item.id)),
];
/** one list of what several hold, the first holder's version kept (a pick stays known when the sort changes) */
export function unionOf<T>(idOf: (x: T) => string, ...lists: (readonly T[] | null | undefined)[]): T[] {
  const by = new Map<string, T>();
  for (const l of lists) for (const x of l ?? []) if (!by.has(idOf(x))) by.set(idOf(x), x);
  return [...by.values()];
}
