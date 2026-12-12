// RS1 (2026-12-08, Adam) · Raw sort for pictures ALREADY in the Library (they predate RS1) — the picking, PURE.
// POST /api/wardrobe/raw-sort { item_ids: string[] (1…100) } (src/app/api/wardrobe/raw-sort/route.ts) reads the body here,
// then the pictures, their links and (for the unassigned ones) the pairs, and picks with pickRawSortIds:
//   not_found   not one of the account's pictures
//   sorted      a Raw sort answer is stored already (labels.sort) — never read twice
//   not_outfit  unassigned and not in All outfits (a general Library picture: wardrobeAllOutfits.ts isOutfitItem)
//   not_raw     its status is not Raw (wardrobeAllOutfits.ts outfitStatusOf: a link in Clean or Done; unassigned Done
//               through the pairs, or a Studio copy)
// The rest go to rawSortServer.startRawSort, which also leaves out a picture with a sort on its way (`sorting`).
import { isSorted } from "@/lib/rawSort/decide";
import { isOutfitItem, outfitStatusOf, type PairIndex, type Unlinked } from "@/lib/wardrobeAllOutfits";
import type { WardrobeItem } from "@/lib/wardrobe";

/** at most this many pictures in one request (one run of "raw-sort": a batch ≤ 100) */
export const RAW_SORT_PICK_MAX = 100;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const RAW_SORT_PICK_ERR = {
  body: `The request needs JSON { item_ids: string[] } (1 to ${RAW_SORT_PICK_MAX} picture ids).`,
  id: "An id is not a picture id.",
} as const;

export type RawSortSkipReason = "not_found" | "sorted" | "not_outfit" | "not_raw" | "sorting";
export type RawSortSkip = { id: string; reason: RawSortSkipReason };

/** The body: 1…100 ids, each a uuid; lowercased, each once (first wins). Pure. */
export function readRawSortBody(raw: unknown): { ok: { itemIds: string[] } } | { error: string; status: 400 } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: RAW_SORT_PICK_ERR.body, status: 400 };
  const ids = (raw as Record<string, unknown>).item_ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > RAW_SORT_PICK_MAX) return { error: RAW_SORT_PICK_ERR.body, status: 400 };
  if (ids.some((x) => typeof x !== "string" || !UUID_RE.test(x.trim()))) return { error: RAW_SORT_PICK_ERR.id, status: 400 };
  return { ok: { itemIds: [...new Set(ids.map((x) => (x as string).trim().toLowerCase()))] } };
}

/** a picture as the picking reads it: its row (labels = the sort answer at most) and its links */
export type PickItem = Pick<WardrobeItem, "id" | "url" | "kind" | "characters" | "paths"> & { labels?: Record<string, unknown> };

/** Of the asked ids, those to sort and those left out, with why (see the header). `pairs` / `unlinked`: the account's
 *  pairs and the pictures an unlink took a link from (only the unassigned ones need them). Pure. */
export function pickRawSortIds(
  ids: readonly string[],
  items: readonly PickItem[],
  pairs?: PairIndex,
  unlinked?: Unlinked,
): { pick: string[]; skipped: RawSortSkip[] } {
  const byId = new Map(items.map((it) => [it.id.toLowerCase(), it]));
  const pick: string[] = [];
  const skipped: RawSortSkip[] = [];
  for (const raw of ids) {
    const id = raw.toLowerCase();
    if (pick.includes(id) || skipped.some((s) => s.id === id)) continue;
    const it = byId.get(id);
    if (!it) skipped.push({ id, reason: "not_found" });
    else if (isSorted(it)) skipped.push({ id, reason: "sorted" });
    else {
      const judged = { ...it, tags: [] as string[] };
      if (!isOutfitItem(judged, unlinked)) skipped.push({ id, reason: "not_outfit" });
      else if (outfitStatusOf(judged, pairs).status !== "raw") skipped.push({ id, reason: "not_raw" });
      else pick.push(id);
    }
  }
  return { pick, skipped };
}
