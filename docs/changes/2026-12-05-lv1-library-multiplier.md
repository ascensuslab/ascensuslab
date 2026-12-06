# 2026-12-05 · LV1 · A followed profile's reels get the Trending grid's ↗ / ↘ multiplier

**Ask (Adam, owner).** On a followed profile's page (Trending › a profile's library), each reel card shows what a Trending
Reels card shows: the ↗ / ↘ multiplier badge, views, likes, comments — same components, look, order, tooltips. Posts show the
stats they have; no badge for them (the Trending grid shows none for posts).

**What was missing.** The library already draws its tiles with the Trending grid's `ReelTileView` (mix tile: `BigBadge`
top-left, `OfmStats` bottom-right, the tier colours and `VIRAL_TIER_TIP`). Only the data lacked the multiplier: the CRM's
mirror sends `stats.viral_multiplier` for the Trending tab's trends, never for a library reel (0 of harleyystein's 715 reels
had one). Views / likes come through; comments are null on most library reels because the CRM sends none — shown when known.

**Decision.** The Lab computes the multiplier with the CRM's library rule (pathlight `lib/trend-viral.ts`
`libraryViralMultipliers`, ported — the CRM is not touched): views ÷ the median views of the 12 reels that profile posted
just before the reel (the reel excluded, reels < 24 h old left out, ≥ 4 needed); fewer older reels or no date → the profile's
current baseline (median of its 12 latest reels ≥ 24 h). No views → no badge. Rounded to 0.1 like the CRM's export. A
multiplier the mirror sent is kept. Nothing is dropped: a reel without a badge is answered as before; deleted rows still
count as history for the median.

**Code.**
- `src/lib/trending/libraryViral.ts` (pure): `libraryMultipliers`, `currentBaseline`, `needsCurrent`, `sampleOfRow`,
  `sampleOfItem`, `withLibraryViral`. Golden: `npm run trending:library-viral-golden` (24 checks).
- `src/lib/trending/stored.ts` `library()` → `withMultipliers` (reels only): one light read (`id, agency_created_at,
  stats:raw->stats`) of the profile's reels up to the page's newest, page size + `LIBRARY_VIRAL_WINDOW` (60); a second read of
  its 40 latest ≥ 24 h only when a reel has < 4 older ones. A failed read answers the page without badges (one warn line).
- The client is unchanged: the badge, its tier colour and tooltip, and the Trending sort (now ranked by the multiplier in a
  library too, instead of the views-per-hour fallback) come from the existing tile and sort code.

**Not done.** The agency (non-store) source answers library reels as the CRM sends them (no multiplier); production reads
the store. No migration.
