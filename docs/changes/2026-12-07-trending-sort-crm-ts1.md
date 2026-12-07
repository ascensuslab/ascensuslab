# 2026-12-07 · TS1 · The Trending tab's Sort = the CRM's Trend Hub

**Ask (Adam, owner).** The Trending page's Sort menu offers the same sorts, words and order as the agency CRM's Trend Hub:
Trending now · Trending (all time) · Latest · Recently added · Most viewed · Most liked.

**Decisions**
- `TrSort` gains `latest` (posted on the network — `postedAtOf`: `stats.posted_at`, else the day it was added — newest
  first). « Recently added » is the old « Newest » (`newest`, which always ordered by when the reel was added: the server's
  `agency_created_at`, the page's `item.created_at`). « Trending now » (TH-AC2's `trendingNowScore`, score ÷ (1 + age ÷
  14 d)²) is now offered on the Trending tab too; reels with no score go last, newest first, as Trending.
- The default stays **Trending (all time)** (TB4 — never in the URL). « Best engagement » stays removed (TB3, both apps);
  no « Oldest first ».
- URL: `sort=trending_now|latest` read and written; `trending|views|likes|newest` unchanged; `engagement|underperforming`
  → Trending as before.
- Server: `shape.readQuery` takes `trending_now` and `latest`; `order.ts orderIds` gains `latest` (posted high → low,
  unknown last, newest breaking ties). The agency source never forwards `sort` (unchanged).
- Each row has a one-line hint (`SORT_TIP`). A library keeps Newest and has no Latest (`?sort=latest` → its default);
  All content's Newest / Oldest keep no hint (they read the posted date there).

**Files**: `src/components/trending/trendingModel.ts`, `TrendingFilter.tsx`, `TrendingContent.tsx`;
`src/lib/trending/order.ts`, `shape.ts`, `types.ts`; goldens `trending-ui-golden`, `trending-feed-golden`,
`trending-library-viral-golden`; `docs/TRENDING.md`.

**Gates**: `npx tsc --noEmit` 0 · eslint on the changed files 0 · `trending:ui-golden` 337/340 (+9 TS1; the 3 failures —
(p), (q), TB2 colours — fail the same on main 48d6f0e5) · `trending:feed-golden` all passed · `trending:library-viral-golden`
all passed (+3) · `trending:store-golden` 236/236 · `wan:golden` 7/7. No `npm run build`, no logged-in walk (no dev server
on this machine for this slice).

**Migration?** None.
