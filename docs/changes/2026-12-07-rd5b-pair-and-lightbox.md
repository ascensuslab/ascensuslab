# RD5b — raw ↔ clean pair in the detail, click to enlarge, Done for unassigned raws (2026-12-07)

Adam: « when a cleaned outfit is shown, I should also see its RAW version … and in Raw the clean version » · « when you
click a picture it must open the image bigger, like in the other sections » · (found) an unassigned raw never left Raw
after its clean, so it could be cleaned — and paid for — twice.

## What
- **Pair block** in the detail panel (All outfits and a model's folders, same block): under a Clean outfit « Raw photo »,
  under a Raw / Done photo « Clean outfit » — ≤ 3 thumbnails then « +n »; hover = its name and where it lives; click = the
  side by side Lightbox (main | that picture); its ↗ = that picture in the panel (the grid stays). No pair → no block;
  the read still running → one placeholder tile of the same size. All outfits uses the page's pair index (no request);
  a model's folder reuses the existing extracted-from reads (Clean → its raws, Done → its outfits). The old two-tile pair
  on top is gone; « See extracted outfit » / « See raw photo » stay (they are the main actions).
- **View larger**: the panel's picture is a button (zoom-in cursor, tip, Enter / Space) → THE site Lightbox over the grid
  shown (← → in its order and filters). A picture with a known pair carries it as its original: the Side by side button
  reads « Compare with raw photo » / « Compare with clean outfit » (`LbItem.compareLabel`). Closing it leaves the panel on
  the picture last shown (when the panel was open). Esc closes only the Lightbox (`[data-lightbox]` layer rule). Also the
  first row of the right-click menu (one picture).
- **Done for unassigned raws**: `outfitStatusOf` — no link, not a Studio copy, an outfit extracted from it → Done
  (Unassigned). Linked pictures keep RD1p (links only). `allOutfitsOf` and `assignPlanOf` now pass the pairs. The Raw tab
  shows skeletons until the pairs are read, so nothing flashes Raw → Done under a selection. Server: clean-batch dry run
  and launch skip such a raw as `not_raw` (the account's outfit index, made_from first, read only when a photo has no
  link); the panel's skip word is now « Already cleaned, or not a raw photo ».
- **Also fixed** (found on the way): an unassigned agency intake raw (`…/outfit/raw-<16 hex>`) was refused by the server
  (`isCleanableRaw` only accepted unlinked pictures) although the Raw tab offered Clean outfits on it — now cleanable.
- **Leftovers of RD5a**: the menu key (no pointer) anchors the menu to the focused tile (`menuPointOf`);
  `scripts/library-ui-golden.mts` runs again (a `.css` resolve stub, `scripts/fixtures/css-stub.mts`) — 147/162, the 15
  red ones are stale pins of earlier slices (same list before and after RD5b), not repinned here.

## Where
`src/components/library/pairViewModel.ts` (pure) · `LibraryDetail.tsx` (PairBlock, the picture button) · `LibraryPage.tsx`
(pairPicsOf, comparePair, the viewer) · `AllOutfits.tsx` (idx out, menu point) · `LibraryBody.tsx` (menu point) ·
`pictureMenuModel.ts` + `PictureMenu.tsx` (« View larger » row) · `ExtractedOutfits.tsx` (`start`) · `libraryModel.ts`
(unassigned outfit → All outfits link) · `lightbox/Lightbox.tsx`, `PhoneLightbox.tsx`, `lightboxModel.ts` (`compareLabel`)
· `lib/wardrobeAllOutfits.ts` · `lib/wardrobeCleanBatch.ts` + `wardrobeCleanBatchServer.ts` · `cleanBatchModel.ts` · `library.css`.

## Check by hand
1. All outfits › Clean: open an outfit → « Raw photo » block with its raw; hover (name — where); click → side by side; ↗ →
   the raw in the panel. Raw / Done tab: « Clean outfit » block.
2. A model's Clean, then Raw › Done: the same block (a placeholder first, then the thumbnails).
3. Click the panel's picture → large Lightbox; ← → walk the grid; « Compare with … » when paired; Esc → Lightbox closed,
   panel and selection unchanged; the panel shows the picture last viewed. Right-click a tile → « View larger » first.
4. Clean an intake raw with no destination → after the save it moves to Done (Unassigned); pressing Clean again on it
   (another tab still on Raw) → the panel lists it as skipped « Already cleaned, or not a raw photo ».

Goldens: `pair-view:golden` (new, 20) · raw-done 158 · clean-batch 42 · context-menu 55 · model-list 57 · handoff 29 ·
wardrobe-links 55 · raw-intake 37 · wan 7/7 · library-ui 147/162 (runs again; 15 stale, see above).

## RD5c — raw left / clean right in every side by side, readable Delete in dark (2026-12-07)
After the browser walk: the Lightbox's « Compare with clean outfit » (View larger on a raw photo) put the clean outfit on
the LEFT tagged « Original ». Now every Library side by side — View larger from a raw or a clean, the pair thumbnail,
See raw photo / See extracted outfit — shows the **raw photo left, the clean outfit right**, tagged « Raw photo » /
« Clean outfit »; ⇄ Swap sides still turns it over.
- `LbItem.compareSides` (optional, like `compareLabel`): the two tags + `outputFirst`; `compareLayoutOf(item, swapped)`
  (pure, `lightboxModel.ts`) gives the flip and tags; `ComparePair.tsx` reads it (desktop and phone). Absent = « Original »
  left / « Output » right — History, Saved, Studio… unchanged.
- `libCompareSidesOf("raw" | "clean")` (`libraryModel.ts`) by what the item is; set by `extractedLbItems` and
  `viewerItemsOf` (`pairViewModel.ts`).
- The All outfits bar's Delete (`.ctx-del`, desktop + phone): the app's danger button (white on `--m-red`, as
  `.rs-btn.danger`), armed = a red ring. The menu's Delete row (red text on the popup glass) left as is.
- The right-click menu's header: already at the rows' left (8 px inside the menu's 6 px, rows have no icon) — unchanged.

Goldens: pair-view 28 (+8, section F, repins "RD5c") · context-menu 55 · raw-done 158 · handoff 29 · model-list 57 ·
slots-lightbox 51 · wan 7/7 · feed-ui 325/326 (the one fail, (w) feedKindShape, is the feed's kind backfill — not touched).
