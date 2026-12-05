# 2026-12-05 · TO1 · Trending order of the whole list, collab reels, first paint in final order, badge tip

**Ask (Adam, owner).** @harleyystein's Lab page, Sort « Trending », started 25x, 8.1x, 8x, 4.2x… (not descending, the strongest
reels missing) while the CRM starts 868x (15.2M views), 842x (13.7M), 356x, 300x…; « To do · 50 » and « 50 » for a profile of
763 reels. Both apps must show the same multipliers and the same Trending order. Then: a reload of a Trending-sorted page must
paint at once in its final order (cards popped into the middle as pages arrived), and the ↗ / ↘ badge's hover must show the
tier label like the CRM's (nothing showed).

**Causes (measured).**
1. The Sort ran in the browser over the pages loaded so far (50 newest, then 200): the old viral reels were never in the
   ranked set, and every later page re-sorted the grid (cards jumping in).
2. LV1 computed the multipliers over a 50 + 60-reel window, not the profile's whole history.
3. 47 of the CRM's 762 @harleyystein reels (incl. the 13.7M / 842x one, 6.3M, 3.4M) sit in the Lab under @galgool_: a collab
   reel is in BOTH CRM libraries, but `trending_items` has one row per id and `profile_handle` is kept by the profile that
   brought it first. The Lab's library listed 715.
4. Stale library rows: the CRM's `updated_at` of a library item is now its POSTING date; rows stored when it was the
   mirroring time (e.g. 2026-10-16) looked newer than every later answer, so a walk never took a new version —
   136 793 live library rows have NO stats (no views, no multiplier; all 3 369 of @galgool_'s, and the 47 collab reels
   @harleyystein shares with it: the 842x one had no views in the Lab).
5. The badge relied on the browser's native `title`; over the tile's hover video preview it did not show.

**Decisions.**
- `src/lib/trending/order.ts` (pure): the stored source orders the WHOLE list first (light columns `id, agency_created_at,
  stats`), then answers it page by page (offset cursor `o1.`): Newest, Trending (the CRM's `trendingScore` = m × clamp(√(e/E),
  0.7, 1.3), m unrounded, e = the CRM's engagementRatio on the raw counts (a library: likes ÷ views, as the CRM's
  sortReels — never the exported rate, rounded to 0 for a 3-like reel), E = median engagement > 0 of the list; no multiplier → last; no multiplier anywhere → views per
  hour), Most views, Most likes. Libraries AND the Trending feed (`?sort=`; a poll's `since` read stays keyset). Order kept
  30 s per server instance so Load more re-reads nothing. `total` = the real count.
- Library multipliers: `libraryMultipliersRaw` over all the profile's reels (the CRM's `libraryViralMultipliers(all)`); the
  badge shows them rounded to 0.1. `trendingScore` moved to `libraryViral.ts` (trendingModel re-exports it — one rule).
- Collab reels, no DDL: a profile lists the ids it shares under `trending_profiles.raw.lab_shared_items` (store.ts
  `sharedItemIds` / `withShared`); a library walk that meets a row owned by another profile records it; the profiles walk
  carries the key over the agency's row; `library()` reads them with its own. One-off: `npm run trending:shared-backfill
  [-- --handle h] [-- --apply]` (CRM ids only; dry run by default). Never removed (KP1).
- `store.ts libraryCurrent` + `planItem`: a LIBRARY read (walk / the mirror's library refresh — the CRM's current list,
  never an event) with a DIFFERENT etag (a first one included) is a new version whatever the dates; the update is then
  unconditional; a collab row keeps its owner. Webhooks keep the date order. The daily walk (≤ 20 pages a library) and the
  hourly library refresh heal the stale rows as they pass.
- Client (`useTrending`, `TrendingPage`, `trendingModel`): the Sort is part of the list's key and sent to the server; a list
  the server ordered (`sorted`) is never re-sorted: next pages and polled new items append at the end, known items update
  in place. A library reads up to 1 000 by itself (was 200) so its counts reach the real total.
- Badge tip (TT1): `BigBadge` also carries `data-tip` (the same CRM label, `VIRAL_TIER_TIP` = CRM `VIRAL_TIER_LABEL`), and
  the Trending page mounts the Lab's `HoverTips` (300 ms, the tip glass) on desktop; the Studio's embedded hub keeps the title.

**Check against the CRM export** (762 reels, the CRM's own data through the Lab's order): 868x, 842x, 356x, 306x, 145x,
140x, 129x, 117x… (Adam's CRM screen: 868, 842, 356, 300, 145, 140, 129, 117).

**Goldens.** `trending:library-viral-golden` + cross-page ordering, offset cursor, shared ids (40 checks). `trending:store-golden` + 5 (libraryCurrent). REPINS:
`trending:store-golden` j (the store orders the library itself: equal dates → id), `trending:ui-golden` badge markup
(+ `data-tip`). Known failing unchanged: ui-golden onPaint (1), copy-golden « DM » (3). Local `next build` cannot run in this
worktree (node_modules symlink — Turbopack refuses it); tsc + lint clean, the Action builds.

**Not done.** The agency (non-store) and mock sources ignore `sort` (no `sorted` → the page sorts as before).
E is the median over the server's list (the feed's type, all statuses; the whole library), not over what a client-side
window / status filter leaves — the CRM's library uses the listed reels; equal when no window is chosen. No migration.
