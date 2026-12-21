# UA1 · Saved: uploads are Imported, and can be counted as Generated or Original (2026-12-21)

**Why:** 15:29Z a teammate in Elena's folder: "i see some error, i am in section 'to copy' and i see content made". It
was the 36 Qwen 2.1 swap PNGs uploaded through Saved's Upload into Elena / temporary-daniel (07:38–08:06Z); since SL6
(12-17) every upload counted as To copy (now « Originals »). They are the only uploads saved in Saved (36 of 36; the
photo editor's edits are model `photo-editor` and already count as Generated).

**His word (15:37Z):** "no uploads should count as uploads/imported unless we move it to other we can move it to other
category with right click on in lightbox if that item id is in imported". Read as: an upload is its own kind,
Imported, until someone moves it; the move is in the right-click menu and in the Lightbox.

**Built:**
- **From = All · Generated · Originals · Imported** (`SAVED_COPY.fromOpts`, key `uploads`); `outputPasses` goes by
  `outputFromOf(row)`; an entry (Trending reel) is never Imported. Shelves: Generated, **Imported**
  (`[data-saved-uploads]`, heading `svd-imph`), Originals (counted-original uploads, then the Trending reels). Cards:
  `cardWords(total, outputs, imported, upOriginals)` → « 2 generated · 1 imported · 5 originals ».
- **The kind is kept on the row**: `generations.params.saved_as` (`generated` | `original`; absent = imported).
  `PATCH /api/saved/uploads` `{ids, as}`: the caller's own, live, `upload`/`edit` rows only; ≤ 200 ids; writes 10 at a
  time; `{changed, same, missing}`. No migration.
- **Right-click** (CX1's content menu): a group after Save with the two kinds the file is not; with a selection on the
  page (`LbContent.pickedRows`) the rows count the selection (« Count 36 selected as Generated »). Not shown on a file
  that is not an upload (`uploadClassOfRow` reads `model, mode, params->>saved_as` at open).
- **Lightbox** (desktop rail and the phone sheet, `SavedInRows`): « Counts as · Imported » + the two buttons
  (`LbSaved.countsAsOf` / `onCountAs`).
- **Counts**: `SavedDb.uploadSets` splits the account's uploads into imported / counted-original; the tree carries
  `imported` and `up_originals`; All generations = outputs − both.

**The 36 swaps:** not moved by SQL. Once live: Elena › temporary-daniel → From Imported → Select all → right-click →
Count 36 selected as Generated (or the same from the Lightbox one by one).

**Checks:** tsc 0, lint 0 errors, `saved:golden` 437/437 (repins: card words, From words, the tree, outputPasses, shelf
order), `saved-upload:golden` 72/72, `content-menu:golden` 66/66, `feed:ui-golden` 360/360 (sd1 repin: one FeedGrid per
shelf through `outShelf`), saved-early, studio-saved-seed, saved-rank green; walks `saved-cards-walk` 55/55 (new section
10: Lightbox, right-click, a selection of 3), `saved-lightbox` 25/25, `studio-saved` 33/33, `saved-drag` 30/30, unsave
38/38; `npm run build` clean. Red on main too (not this slice): content-menu-walk (2), saved-filters-walk check 5,
saved-upload-walk check 4.
