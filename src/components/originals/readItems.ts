// OL2 (2026-12-14, docs/changes/2026-12-14-originals-lookup-ol2.md): All generations · By original's read of the
// Trending items behind the originals used (GET /api/originals, ITEMS_PAGE ids a request). Pure, no React: the golden
// (scripts/originals-lookup-golden.mts) runs it on a fake fetch.
//   readItems     the pages SIDE BY SIDE (ITEMS_LANES at a time; one after the other before: 3 requests in a row, 3.0-3.3 s
//                 on www), the answers merged in PAGE order — the same Map, in the same order, as the old loop built.
//                 A failed page: its ids are left out, and its error is the one the page shows (the old loop threw it,
//                 the view then showed every tile as gone + that toast); the other pages' items are kept.
//   originalShownOf  what a tile shows: "reading" until an answer that asked for its id is in (a plain tile: no picture,
//                 no words — it said "Gone from Trending" while the read ran), the item, or "gone" only for an id the
//                 answer left out.

import { segId } from "@/lib/originals";
import { parallel } from "@/lib/parallel";
import type { TrendingItem } from "@/lib/trending/types";

/** ids in one GET /api/originals (the route's MAX_IDS) */
export const ITEMS_PAGE = 200;
/** how many of those requests run at once */
export const ITEMS_LANES = 4;

type Answer = { ok: boolean; status: number; json(): Promise<unknown> };
export type ItemsFetch = (url: string) => Promise<Answer>;
const browserFetch: ItemsFetch = (url) => fetch(url, { cache: "no-store" });

/** the items, keyed by their stored form (segId — the uses' ids), and the first failed page's error (null = none) */
export async function readItems(ids: readonly string[], get: ItemsFetch = browserFetch): Promise<{ items: Map<string, TrendingItem>; error: string | null }> {
  const pages: string[][] = [];
  for (let i = 0; i < ids.length; i += ITEMS_PAGE) pages.push(ids.slice(i, i + ITEMS_PAGE));
  const answers: ({ items: TrendingItem[] } | { error: string })[] = pages.map(() => ({ items: [] }));
  await parallel(pages, ITEMS_LANES, async (page, i) => {
    try {
      const res = await get(`/api/originals?ids=${encodeURIComponent(page.join(","))}`);
      const b = (await res.json().catch(() => null)) as { items?: TrendingItem[]; error?: string } | null;
      answers[i] = !res.ok || !b?.items ? { error: b?.error ?? `HTTP ${res.status}` } : { items: b.items };
    } catch (e) {
      answers[i] = { error: e instanceof Error ? e.message : String(e) };
    }
  });
  const items = new Map<string, TrendingItem>();
  let error: string | null = null;
  for (const a of answers) {
    if ("error" in a) error ??= a.error;
    else for (const it of a.items) items.set(segId(it.id), it);
  }
  return { items, error };
}

/** a read's answer as the view keeps it: the ids it asked for and the items it got */
export type ItemsRead = { asked: ReadonlySet<string>; items: ReadonlyMap<string, TrendingItem> };

/** what the tile of the original `id` shows: "reading" until a read that asked for it has answered (none yet, or a use
 *  newer than the last answer), its item, or "gone" (the answer left it out) */
export const originalShownOf = (read: ItemsRead | null, id: string): TrendingItem | "reading" | "gone" =>
  !read || !read.asked.has(id) ? "reading" : read.items.get(id) ?? "gone";
