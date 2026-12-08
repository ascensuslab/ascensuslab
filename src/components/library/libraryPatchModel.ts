// OP10 / LIB-10 (2026-12-08): a write's answer patched into the Library on screen, instead of reading the whole Library
// again (753 kB, 0.6–0.8 s live, 12-08). Pure (scripts/library-patch-golden.mts).
//   - Rename, Move to and Tag as answer the updated row (PATCH /api/wardrobe → { item }): its own columns replace the
//     picture's; what the Library read adds to a row (`characters`, `paths`, `uploaded_by`) is kept from the picture on
//     screen, since the answer does not carry it.
//   - an answer for a picture not on screen changes nothing (it was removed meanwhile); the order is the list's own.
import type { WardrobeItem } from "@/lib/wardrobe";

/** the columns a PATCH answer carries that the Library shows or sorts by */
export const PATCHED_KEYS = ["name", "folder", "kind", "sort", "url", "width", "height", "labels", "tags", "description", "made_by"] as const;

/** the pictures with each answered row's own columns in place (by id); the same array when nothing changed */
export function patchItemsOf(items: readonly WardrobeItem[], rows: readonly WardrobeItem[]): WardrobeItem[] {
  if (!rows.length) return items as WardrobeItem[];
  const by = new Map(rows.map((r) => [r.id, r]));
  let changed = false;
  const out = items.map((it) => {
    const r = by.get(it.id);
    if (!r) return it;
    const next: WardrobeItem = { ...it };
    for (const k of PATCHED_KEYS) if (k in r) (next as Record<string, unknown>)[k] = (r as Record<string, unknown>)[k];
    changed = true;
    return next;
  });
  return changed ? out : (items as WardrobeItem[]);
}
