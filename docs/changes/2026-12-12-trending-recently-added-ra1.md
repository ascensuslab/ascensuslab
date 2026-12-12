# RA1 · The Trending Hub opens on « Recently added » (2026-12-12)

**Asked (Bartolic, 15:07Z).** "In Trending Hub, the recently added should probably be the default view."

**Decision.** The Trending tab's Sort default moves from « Trending (all time) » (`trending`) to « Recently added »
(`newest`: added to the Hub, newest first). It is the tab's own constant, `TR_DEFAULT_SORT` in `trendingModel.ts`, read
through `trSortOf(f)`; `DEFAULT_SORT` (Trending) stays the default of a followed profile's library and of All content's
Reels, whose menus have no « Recently added ». The Studio's Trending source is the same Hub with the same query string,
so it follows with no change of its own.

- The URL: an absent `sort` on the tab = Recently added, never written; Trending (all time) is now written as
  `sort=trending`. `sort=newest` in an old link reads the same and is dropped on the next write. Old values
  (`engagement`, `underperforming`) still read as Trending and are written back as `sort=trending`.
- Nothing remembers a Sort outside the URL (no localStorage key). A query the Studio kept without a `sort` (it was
  Trending's) now opens on Recently added, like a fresh open.
- The Sort control lights when the pick differs from the tab's own default (`SortDrop`: `lib ? DEFAULT_SORT :
  TR_DEFAULT_SORT`); the phone's Filter badge counts the same way.
- The server's view (`view.ts readView` / `viewOf`) asks the stored index for `trSortOf(f)` and treats it as presorted.

**Speed.** The view's database read is the same query for every Sort (`stored.ts index`: the kind whole, every Status,
then `order.ts orderIds` in memory), so it uses the same index as before. Only the in-memory order changes: `newest` is
a date sort, measured 0.4 ms for 1,000 reels against 1.6 ms for `trending` (median engagement + scores).

**Files.** `src/components/trending/trendingModel.ts` (TR_DEFAULT_SORT, trSortOf, trSearch, filterRows, filterBadge) ·
`TrendingFilter.tsx` (SortDrop's lit state) · `TrendingPage.tsx` (the tab's SortDrop / SortChips) ·
`src/lib/trending/view.ts` · goldens `trending-ui-golden.mts` (9 checks repinned, `RA1` comments),
`trending-view-golden.mts` (the reference reads `trSortOf`; a no-sort pass added: 2,398 checks) and
`trending-view-parity.mts` (same reference).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · trending:ui-golden 351/351 · trending:view-golden 2398/2398 ·
trending:feed-golden all passed · `npm run build` clean. Migration? No.
