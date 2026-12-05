# 2026-12-05 · OF1 · The OFM-style tile (preview behind `?tile=ofm`), a Trending sort and a posted window

**Ask (Adam, owner).** EN1's engagement line is too small. He wants the Trending tile to look like OFM Pro's (his
screenshot: everything overlaid on the 9:16 media, dark rounded badges) and to **preview it on the real Trending Hub with
real data before deciding**. Also: a « Trending » sort (the CRM's trend multiplier) and a Day / Week / Month / All window.

**Decision: a URL flag, nothing changes without it.** `?tile=ofm` on `/trending` (Trending tab, a profile's Reels / Posts)
and `/saved`. It lives only in the URL: both pages' `to()` keep it on every rewrite (`withOfmTile`); no storage, no
setting. Without it the markup is byte-for-byte EN1's (`tr-cell` class unchanged, the golden checks it).

**The tile (flag on)** — `TrendingReels.tsx` `OfmOverlay` + the cell's `.tr-o-acts`, `trending.css` (end of file):
- top-left: calendar + « 1 day ago » (`stats.posted_at`, else the day it was added; tooltip « Posted 4 Dec 2026 » / « Added … »
  + who added it), the region code after it; then our character's chip, Done / Queued, Saved's who-saved tag.
- top-right: Mute (the app's ONE volume, `toggleVolumeMuted`), Download original, Open original — real buttons beside the
  media's `<button>` (never nested), then the existing select box (hover box / Select mode). Select mode hides the actions.
- bottom-right, stacked: ▶ views, ♡ likes, 💬 comments (outline glyphs, compact numbers, the full numbers in the tooltip).
- bottom-left: « ↗ 661x » (`stats.viral_multiplier`, tooltip with `author_median_views`; absent → no pill; Sort = Best
  engagement → the rate « 2.6% », tooltip « (likes + comments + shares + saves) ÷ views »), then the network glyph +
  « @handle », then « ♫ Sound: Original audio · 0:05 » (`stats.sound` when sent; the length alone otherwise).
- badges: black .45 + blur, white 600, radius `--r-ctl` (DESIGN says « no pills »: kept at the kit's 6 px, rounded, not
  a capsule); 14 px, 15 px on tiles ≥ 240 px, smaller under 190 / 160 px (container queries). Always 9:16 (no square crop).
- hover play, hold, paint and Saved's drag unchanged (the overlays sit inside the media's button; the actions are the
  cell's own layer, `draggable=false`).

**The data.** `TrendingStats` gains optional `viral_multiplier`, `author_median_views`, `sound` — `readStats` keeps each
only when sent with a value, so a stats without them reads exactly as before (store golden unchanged + 1 check). The CRM
fills them later; until then the ↗ pill and the sound name stay hidden.

**Sort + window (with or without the flag)** — `trendingModel.ts`, `TrendingFilter.tsx`, `TrendingPage.tsx`:
- Sort gains **Trending** (second): `stats.viral_multiplier` high → low, none last. While no loaded reel carries it
  (`trendingFallback`), it ranks by views per hour since posting, and the Sort's tooltip says so. `?sort=trending`.
- **Posted** window: Past day · Past week · Past month · All time (default, never in the URL); `?window=day|week|month`;
  on the posted date (`stats.posted_at`, else `created_at`); in `passes` (counts follow) and the library's rows; a Drop
  beside Sort (Trending row, a library's Reels / Posts) and chips in the phone sheet; the phone badge counts it.

**Gates.** `npx tsc --noEmit` 0 · `npm run lint` 0 errors (41 warnings, none new) · `trending:ui-golden` 303/304 (+12 OFM
checks; repin: « EN1 the words » now lists Trending; the one failure is (p)'s `onPaint` line, failing since ea6662fa, as
EN1 noted) · `trending:store-golden` 218/218 (+1) · `trending:mirror-golden` 102/102 · `wan:golden` 7/7 ·
`trending:copy-golden` 94/97 as before (the Studio links, not this slice) · `npm run build` clean. No logged-in walk on
this clone (no Playwright); the markup is pinned in the golden.

**Migration?** None.
