# TC1 · Trending: carousels shown whole (2026-12-01)

**Ask (Bartolic):** "in trending carousels should show in full not just 1/5".

**First take (PR #83, replaced):** one full-width strip per carousel with every slide laid out. Bartolic, same day: it
split the page — "before it was better, where it was more like the feed". Back to the even grid.

**TC1b (this).** The Trending page keeps its uniform grid, one tile per carousel. The tile steps through all the slides
in place: ‹ › on hover (desktop), a sideways swipe (phone), ← → on a focused tile; the corner reads `n/N` for the slide
shown and a row of dots sits at the foot. A click opens the lightbox at the slide shown (key `<id>#<n>`, the key the
lightbox already used).

**Where.** `TrendingReels.tsx` (`ReelTileView`'s `slides` + `onOpenAt`, `GridRow.slides`), `TrendingPage.tsx` (every
carousel row passes all its media), `trending.css` (`.tr-step`, `.tr-dots`), `trendingModel.ts` (`prevSlide` /
`nextSlide`). Saved passes no `slides`: unchanged. The Studio's Trending tab can reuse the same tile by passing `slides`.

**Checked.** tsc 0, eslint 0, `next build` clean; a client render of the grid with sample pictures (next ×2 → 3/10,
prev → 2/10, a click opens `<id>#1`, ← → step), 1440 light / dark and 390. The cloud can't reach production data.
