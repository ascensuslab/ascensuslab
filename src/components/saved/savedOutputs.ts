// Saved — a folder's outputs (its saved generation rows) as tiles: the Feed's model over the saved rows, one tile per
// output, in the list's order (a row's outputs together, by their index). Read by the Saved page (and Saved › Trash) and
// by the Studio's Saved source (SVS1), so both show the same outputs.

import { rowIdOf, savedItemsOf, type FeedItem } from "@/components/feed/feedItems";
import { mergeRows } from "@/lib/jobs";
import type { SavedOutput } from "@/lib/saved/model";

export function savedOutputTiles(list: readonly SavedOutput[]): FeedItem[] {
  const order = new Map(list.map((o, i) => [o.row.id, i]));
  return [...savedItemsOf(mergeRows([], list.map((o) => o.row)))].sort((a, b) => (order.get(rowIdOf(a)) ?? 0) - (order.get(rowIdOf(b)) ?? 0) || a.k - b.k);
}
