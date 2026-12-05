# 2026-12-05 · TU1 · Trending Hub: underperforming reels (↘ below 1, an Underperforming sort)

**Ask (Adam, owner).** "Reels that underperform must be visible too, the other way round": the ↗ badge
(`stats.viral_multiplier` = views ÷ the author's median views, sent by the agency CRM) and the Trending sort only showed the
winners.

**Decision.**
- **The badge** (`BigBadge`, shared by the mix tile — the default — and `?tile=ofm`): a multiplier below 1 reads « ↘ 0.4x »
  — the arrow upside down (`TREND_DOWN_PATH`), class `down` = the glass tinted with DS1's `--m-red` (`color-mix`, 72 %; the
  "failed" colour, a token, no hex), tooltip « Views ÷ this account's usual views — below its usual reach ». 1 and up:
  unchanged (↗, the dark glass, the median tooltip). Best engagement still shows the rate, never tinted.
- **The number** (`multiplierText`): below 1 one decimal (0.42 → 0.4x), below 0.1 two (0.04x); never « 1x » under 1
  (0.96 → 0.9x, so ↘ never contradicts it) and never « 0x » above 0 (0.004 → 0.01x). 1 and up unchanged.
- **The tile's facts** (`OfmTile.down?: true`, present only below 1 — the existing goldens' objects are unchanged).
- **The Sort** gains « Underperforming » right after « Trending » (`SORT_ORDER`, `?sort=underperforming`, read / written like
  the others, Trending scope and a library's Reels / Posts, the phone's chips, the Filter badge): the multiplier low to high,
  no multiplier last (newest first among them), with the Posted window like every Sort. No views-per-hour fallback: while
  no reel carries a multiplier everything is newest first — its tooltip says so (`sortTipOf` in `TrendingFilter.tsx`).
- The Studio's Trending source has no Sort list: nothing to change there.

**Files.** `src/components/trending/trendingModel.ts`, `TrendingReels.tsx`, `TrendingFilter.tsx`, `trending.css`;
`scripts/trending-ui-golden.mts`.

**Gates.** `npx tsc --noEmit` 0 · `npm run lint` 0 errors (41 warnings, none new) · `trending:ui-golden` 319/320 (+8 TU1
checks: the number, the tile's facts, the sort with the window and in a library, the URL, the words and tooltips, the
dropdown, the ↘ / ↗ markup on mix and ofm, the token tint; repin: « EN1 the words » lists Underperforming after Trending;
the one failure is still (p)'s `onPaint`, failing since ea6662fa) · `trending:store-golden` 218/218 ·
`trending:mirror-golden` 102/102 · `saved:golden` 224/224. No logged-in walk on this clone (no Playwright); the markup is
pinned in the golden. `npm run build` not runnable in this worktree (symlinked `node_modules`); the Action builds it.

**Migration?** None.

**TB1 (same day — Adam: the badge « too big »).** `.tr-o-p.big` loses its own height / font-size / weight / padding (the
base rule and the three container steps): it is sized by `.tr-o-p` like the views / likes / comments, its icon 14 / stroke 2
like theirs (`BigBadge`, shared by mix and `?tile=ofm`). `.big.down`'s red tint kept; the mix stack's order (↗, then the
chip) unchanged. Golden +2 (no `.big` size rule, the badge's icon = the views icon on mix and ofm, the stack's order):
`trending:ui-golden` 321/322 (the one failure still (p)'s `onPaint`) · store 218/218 · mirror 102/102 · tsc 0 · lint 0 errors.

**TB2 (same day — Adam: colour the badge by level).** `viralTier(m)` (trendingModel, pure, exported with `VIRAL_TIER_NAME`)
reads the RAW multiplier, never `multiplierText`'s rounding (9.96 reads « 10x » but stays Trending): ≥ 10 viral · ≥ 3
trending · ≥ 1.5 good · ≥ 0.7 normal · ≥ 0.3 weak · below poor (NaN → normal). `OfmTile.tier` is set whenever a multiplier
shows; `BigBadge` adds `.v-{tier}` (not on the Best-engagement rate) and puts the tier's English name first in the tooltip.
CSS: `.tr-o-p.big.v-viral` rgba(21,128,61,1), `.v-trending` .75, `.v-good` .45, `.v-normal` rgba(0,0,0,.45) (the stats'
glass, exactly `.tr-o-p`'s), `.v-weak` rgba(153,27,27,.55), `.v-poor` rgba(153,27,27,1); text white from `.tr-o-p`.
TU1's `.big.down` red tint removed (↘ / ↗ unchanged: below 1 / from 1). TB1's size and the stack's order kept. Golden:
TU1's tint check replaced by TB2's (boundaries 0.29/0.3, 0.69/0.7, 1.49/1.5, 2.99/3, 9.99/10; raw vs rounded; the tile's
tier; the six colours, normal = the stats' glass, no `.down` tint), the badge regexes repinned with the tier class and
tooltip: `trending:ui-golden` 324/325 (the one failure still (p)'s `onPaint`) · store 218/218 · mirror 102/102 · copy 94/97
(the three `DM` failures pre-existing, identical without this change) · tsc 0 · lint 0.

**TB3 (same day — Adam: fewer sorts, a smarter Trending, a short hover).**
- **Sorts removed:** « Underperforming » (TU1) and « Best engagement » (EN1) — menu, chips, sort code, copy, and the
  engagement-% badge that only showed under Best engagement. The Sort is Newest · Trending · Most views · Most likes. An old
  `?sort=underperforming` / `?sort=engagement` reads as Trending (`sortParam`, exported; written back as `sort=trending`);
  any other unknown value still reads as Newest. The sort lives only in the URL (no saved state to migrate).
- **Trending = a mix** (`trendingScore(m, e, E)`, pure, exported): m × clamp(√(e ÷ E), 0.7, 1.3) — m the raw
  `stats.viral_multiplier`, e the reel's engagement ratio (`engagementOfRow` = statsOfItem's `engagement_rate`), E the
  median of the list being sorted that has one (`medianEngagement`, the filtered rows; Trending scope and a library). e or E
  missing / 0 → m. No multiplier → last, newest first; no multiplier anywhere → views per hour, as before.
- **The badge** still shows m with TB2's six tier colours (the bordeaux ↘ kept); its tooltip is now the tier's short label
  only (`VIRAL_TIER_TIP`: « Viral · top performer » … « Poor · far below usual »), whatever the Sort. The Trending sort's hint
  is one line, « Hottest reels first » (also while it falls back to views per hour; `SortDrop` loses its `fallback` prop).
- Golden: +7 TB3 checks (the score: no engagement → m, the 0.7 / 1.3 clamps, 20x high-engagement over 25x low; the order with
  the list's median in Trending and a library; the URL fallback both scopes; the words; the dropdown; the six tooltips);
  repins: EN1's Sort / URL / words, OFM / MX1 / TU1 / TB2's badge tooltips, the Best-engagement checks removed.
  `trending:ui-golden` 325/326 (the one failure still (p)'s `onPaint`) · copy 94/97 (the three `DM`, pre-existing) · store
  218/218 · mirror 102/102 · tsc 0 · eslint 0 on the trending files. No migration.

**TB4 (same day — Adam: Trending is the default Sort).**
- `DEFAULT_SORT = "trending"` (trendingModel, exported): a missing `?sort=` (and a missing `sort` in the filters — `sortRows`
  / `sortedBy`) = Trending, in the feed and a library, desk (`SortDrop`, lit only off the default) and phone (`SortChips`,
  both sheets). The URL stays clean: Trending is never written; Newest is now written and read as `sort=newest`
  (`sortParam`); an unknown value reads as the default. The phone's Filter badge counts any Sort but Trending.
- Highlights (no Sort control) keep Newest (the page passes `sort: "newest"` for that kind). Note: the feed's « To do »
  queue (the default Status) was Newest-first before — it now opens hottest first too; `?sort=newest` gives the old order.
- Golden: +3 TB4 checks (the default both scopes, `sort=newest` round trip, Trending never written; the badge; the page's
  four Sort controls on `DEFAULT_SORT`, Highlights on Newest); repins: (e)'s filter checks pinned on Newest, EN1's Sort /
  URL / page, OFM's URL, TB3's URL. `trending:ui-golden` 328/329 (the one failure still (p)'s `onPaint`) · copy 94/97 (the
  three `DM`, pre-existing) · store 218/218 · mirror 102/102 · tsc 0 · eslint 0 on the changed files. No migration.
