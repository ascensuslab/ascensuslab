# TC1 · Trending: carousels shown whole (2026-12-01)

**Ask (Bartolic):** "in trending carousels should show in full not just 1/5".

**What changed.** The Trending tab's Carousels view is no longer a grid of slide-1 tiles. Each carousel is a strip:
slide 1 is the usual tile (region, who added it + day, character chip, marks, `@handle`, Open original), then every other
slide as a bare tile with its `n/N`. One line per carousel: the strip's columns are `max(page columns, longest carousel
shown)`, so slides keep one size and nothing wraps. A slide opens the lightbox at itself (`<id>#<n>`, the key the
lightbox already used); the page scrolls the open slide into view. Phone: one strip scrolls sideways. On narrow slides the
who-added tag drops the day (container query) so the name stays readable.

**Where.** `TrendingReels.tsx` (`strips`, `SlideTile`, `GridRow.slides`), `TrendingPage.tsx` (`strips` = Trending tab +
type carousel; slides passed), `trending.css` (`.tr-strip`), `trendingModel.ts` (`TR_COPY.openSlide`). Reels, Saved and
a profile's library are untouched.

**Checked.** tsc 0, eslint 0, `next build` clean; a static render of the component with sample pictures at 1440 light /
dark and 390 (the cloud can't reach production data).
