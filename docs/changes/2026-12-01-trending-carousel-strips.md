# TC1 · Trending: carousels shown whole (2026-12-01)

**Ask (Bartolic):** "in trending carousels should show in full not just 1/5".

**First take (PR #83, replaced):** one full-width strip per carousel with every slide laid out. Bartolic, same day: it
split the page — "before it was better, where it was more like the feed". Back to the even grid.

**TC1b (PR #94, replaced):** the even grid, one tile per carousel stepping through its slides. Bartolic: "there's no
point in fitting them all into one little square" — every slide must be seen at once and be selectable in bulk.

**TC1c (this).** The Trending tab's Carousels: every slide is its own tile in the same even grid (a carousel spans as
many cells as it has slides, in order, each tile with its `n/N`, the handle and Open original). Select picks single
slides: a slide row's id is the picture's address `<id>#<n>` (1-based, Saved's `pictureRef`), so Save to, Copy ids and
the set count take it as it is; Download fetches only that file (`DownloadItem.slide`). A click opens the lightbox at
that slide. Reels, a profile's library and Saved are unchanged.

**Where.** `trendingModel.ts` (`slideRowsOf`, `lbKeyOfRow`, `ReelRow.slideOf`, `tileOf`'s corner), `TrendingPage.tsx`
(`slideView`, `gridRows` / `pool` for the grid and Select), `TrendingSelect.tsx` (`DownloadItem.slide`). The in-tile
stepping of #94 is removed (`TrendingReels.tsx`, `trending.css` back as before).

**Checked.** tsc 0, eslint 0, `next build` clean, trending goldens green (ui 278, store 208, copy 94, mirror 102); a
render of the grid with sample pictures in Select mode (21 slide tiles from 5 carousels, 4 slides picked → the set
`post0#2 post0#4 post2#1 post2#7`), 1440 and 390. The cloud can't reach production data.
