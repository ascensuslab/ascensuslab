// SV2b (2026-12-05 — Daniel: "store the file itself"; docs/changes/2026-12-05-sv2-saved-picture-file.md): the screens'
// and the routes' one reading of a saved picture's OWN stored file (saved_items.file, SV2a). PURE.
//   pinnedOf        — a list entry → its pinned file (a picture entry only; own storage only), else null: the caller
//                     then does exactly what it did before (media[slide], the positional copy)
//   pinnedByPicture — saved_items rows → "<post id>#<n>" (1-based, the address) → the newest pinned file (the set's zip)

import { entryMedia, entryFileOf, pictureRef, type EntryMediaShown, type SavedEntryFile, type SavedFile } from "@/lib/saved/model";

/** a picture entry's pinned file (the list's `SavedEntryFile` or the column's `SavedFile`; own storage only) — null for
 *  a whole post / a reel, an entry without one, or one not on our storage. */
export function pinnedOf(e: { slide: number | null; file?: SavedEntryFile | SavedFile | null }): EntryMediaShown | null {
  if (e.slide === null || e.slide < 0 || !e.file) return null;
  return entryMedia({ item: { media: [] }, slide: 0, file: e.file });
}

/** the user's picture pointers (item_id, media_index ≥ 0, file, created_at) → each picture's address → its file: the
 *  newest pointer's that has one (as groupSaves picks it). Rows without a file, whole posts and foreign files left out. */
export function pinnedByPicture(rows: readonly { item_id: string | null; media_index: number | null; file?: unknown; created_at?: string | null }[]): Map<string, EntryMediaShown> {
  const out = new Map<string, EntryMediaShown>();
  const sorted = [...rows].sort((a, b) => Date.parse(b.created_at ?? "") - Date.parse(a.created_at ?? "") || 0);
  for (const r of sorted) {
    if (!r.item_id || typeof r.media_index !== "number" || r.media_index < 0) continue;
    const key = pictureRef(r.item_id, r.media_index);
    if (out.has(key)) continue;
    const f = entryFileOf(r.file);
    if (f) out.set(key, { url: f.url, poster_url: f.poster_url, kind: f.kind });
  }
  return out;
}
