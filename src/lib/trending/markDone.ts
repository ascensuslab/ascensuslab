// A Done mark for a character on a trending source (the lightbox's For row — POST /api/trending/mark through
// hub.ts markTrend): OUR source_marks row (marks.ts) + the agency's models_done for a feed item (its answer never fails
// the call; it comes back in `agency`). A refusal is an McpRefusal (the route answers 400 with its words).
import { McpRefusal } from "@/lib/mcp/types";
import { agencyNameFor, keysOfItem, postKeyOfItem, trendingKey, type MarkRow, type MarksStore } from "@/lib/trending/marks";
import type { TrendingSource } from "@/lib/trending/source";

type Obj = Record<string, unknown>;

/** What markDone reaches the feed through (the golden passes a fake). */
export type MarkDoneDeps = { source: (userId: string) => TrendingSource };

const UNSUPPORTED = "The agency has no sync for this yet (its PATCH answered 404 / 405 / 501) — nothing was saved on their side.";

/** the item (a feed or library item's id; the route checked it against ITEM_ID_RE) and the character */
export type MarkDoneArgs = { trending_id: string; character_id: string };
const NO_CHARACTER = "No character with that id in your account.";

const markView = (m: MarkRow): Obj => ({
  source_key: m.source_key,
  character_id: m.character_id,
  ...(m.trending_id ? { trending_id: m.trending_id } : {}),
  ...(m.network ? { network: m.network } : {}),
  ...(m.handle ? { handle: m.handle } : {}),
  marked_at: m.marked_at,
});

/** Done (`undo` false) / Undo (`undo` true) for a character: our mark, + the agency's models_done for the item. */
export async function markDone(deps: MarkDoneDeps, marks: MarksStore, userId: string, args: MarkDoneArgs, undo: boolean): Promise<Obj> {
  const tid = args.trending_id.trim();
  const cid = args.character_id.trim().toLowerCase();
  const character = (await marks.characters(userId)).find((c) => c.id === cid);
  if (!character) throw new McpRefusal(NO_CHARACTER);

  // the feed item: its post key decides (the same reel, however it is named)
  const source = deps.source(userId);
  const item = await source.get(tid);
  const key = item ? (postKeyOfItem(item) ?? trendingKey(item.id)) : (postKeyOfItem({ id: tid, original_url: "" }) ?? trendingKey(tid));

  // our mark
  let mark: MarkRow | null = null;
  let removed = 0;
  if (undo) {
    // every key the item has (a mark made by post id and one made by feed id are the same source)
    const keys = item ? keysOfItem(item) : [key];
    for (const k of new Set(keys)) if (await marks.remove(userId, k, cid)) removed++;
  } else {
    mark = await marks.upsert({
      user_id: userId,
      source_key: key,
      character_id: cid,
      handle: item?.author_handle?.replace(/^@/, "") || null,
      network: item?.network ?? null,
      post_id: null,
      trending_id: tid,
      run_id: null,
    });
  }

  // the agency's done-by (its answer never fails the call)
  let agency: Obj;
  const name = item ? agencyNameFor(character, item) : null;
  if (!item) agency = { result: "skipped", note: "The item is not in the agency's feed now — only our mark changed." };
  else if (!name) agency = { result: "skipped", note: "The agency knows this character by no model name (its agency names are empty) — only our mark changed." };
  else {
    const has = item.models_done.some((n) => n.trim().toLowerCase() === name.toLowerCase());
    const names = undo ? item.models_done.filter((n) => n.trim().toLowerCase() !== name.toLowerCase()) : has ? item.models_done : [...item.models_done, name];
    if (undo ? !has : has) agency = { result: "unchanged", name, models_done: item.models_done };
    else {
      try {
        const result = await source.setModelsDone(item.id, names);
        agency = { result, name, models_done: result === "ok" ? names : item.models_done, ...(result === "unsupported" ? { note: UNSUPPORTED } : {}) };
      } catch (e) {
        agency = { result: "refused", name, error: e instanceof Error ? e.message : String(e) };
      }
    }
  }
  return { ...(undo ? { removed: removed > 0, source_key: key, character_id: cid } : { mark: mark ? markView(mark) : null }), agency };
}
