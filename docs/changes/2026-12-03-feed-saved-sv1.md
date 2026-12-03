# SV1 · Saved on the Feed's tiles: the saved tag and the quick Save (2026-12-03)

**Asked (the owner, dictated, about Media › All generations = the Feed):** (A) a finished output that is in any Saved
folder wears a small tag with the bookmark, in the style of the tile's name tag; hovering it shows exactly which
folder(s) (full paths). (B) Hovering an unsaved finished tile (desktop) shows a small save button; one click opens the
folder picker right there — without Select mode, without opening the lightbox — starting on her Generations folder;
after the save, the toast and the tag at once. Clicking the saved tag opens the same picker to save it somewhere else too.

**Built:**
- `components/feed/useSavedMarks.ts` — `useSavedMarks(rowIds)`: `saved_items (generation_id, folder_id)` read straight
  from the browser (RLS select-own, ≤ 100 ids a read) for the finished rows in the Feed, each once per page visit;
  `refresh(rows)` / `add(rows, folderId)` after a save. Pure: `savedInOf` (folder ids → paths through the Saved tree,
  sorted; a folder not in the tree is left out; a folder just made is named from the save's answer until the tree's
  re-read), `savedTagOf` (the first path +N; the tooltip "Saved in" + every path), `quickSaveHomeOf` — the ONE place the
  Feed asks for the start folder: "<her folder>/Generations", her folder = the top-level folder linked to her (CF1,
  `saved_folders.character_id`; not made yet → her name's, made by the picker on Save), the Studio's Save's start;
  no character → "Generations".
- `FeedGrid` / `FeedTile`: `savedIn` (the row's paths; `sameTileProps` compares it by its entries, so unchanged tiles
  still skip) and `onQuickSave(key, rect)` (desktop only, never in Select mode). The saved tag = `TileTag`
  `tr-sv fd-svd` with `Glyph.bookmark(10, true)`; it is a button when the quick Save is on (`TileTag onPress`, new: the
  same look; its pointerdown / keydown / click stop at it, so no hold, paint, pick or lightbox). The quick Save button
  `fd-qsave` (bookmark outline, 20 × 20 white square, like the tag's chip) shows on hover / keyboard focus only.
- Place: **top-right** for both (top 7 / right 7; the phone 5 / 5). The top-left is the hover box / Select's checkbox,
  the foot the length (right) and the team name tag (left). The tag gives way to the checkbox (max-width 100 % − 41 px);
  on a tile under 84 px wide it keeps the bookmark alone.
- `FeedNext`: the tree (`useSavedTree`), the marks, the quick picker (`SavePicker` mode
  `{ kind: "save", ids: [], characterId: null, outputs: [row], home }`, anchored at the button), the toast
  `Saved to {path}` · Open. Every save from the page — the quick Save, the set bar's, the lightbox's — marks its rows at
  once (`savedNow`) and reads them again.
- The phone: the tag (not a button); no quick Save (its Select mode saves).

**Goldens:** `feed:ui-golden` 300/300 — two FeedNext source pins repinned for the grid's new props (`savedIn`,
`onQuickSave`); new `(sv)` checks (savedInOf, savedTagOf, quickSaveHomeOf, the tile's markup desktop / phone / Select,
sameTileProps on savedIn, FeedNext's wiring).
