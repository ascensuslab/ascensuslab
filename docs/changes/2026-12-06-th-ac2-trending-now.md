# TH-AC2 · « Trending now » in the libraries and All content (2026-12-06)

Adam: the CRM's new sort (pathlight `1a9361b`, `lib/trends-profiles-browse.ts`) in the Lab — a profile's library and
Followed profiles › All content.

**The sort**: `trendingNowScore(score, postedAt, now) = score ÷ (1 + ageDays ÷ 14)²`, `ageDays = max(0, (now − posted) ÷
1 day)` (a date to come = 0; an unknown date = 0 ms, as the CRM's `reelTime`), posted = `stats.posted_at`, else the day it
was added; `score` = the Trending score (`trendingScore`: multiplier × engagement nudge, E = the list's median). No
multiplier → last, newest first; a list with no multiplier at all → views per hour, as Trending.

**Decisions**
- One function in `src/lib/trending/libraryViral.ts` (beside `trendingScore`), used by the server (`order.ts orderIds`,
  sort `trending_now`) and the page (`trendingModel.ts sortRows`, only when the source did not order the list).
- Wire value `trending_now`; `trending` keeps its value and stays the default (old URLs and settings unchanged).
- Menus: a library's and All content's Reels — « Trending now », « Trending (all time) », Newest, Most views, Most likes
  (+ Oldest in All content). The Trending tab keeps Newest · Trending · Most views · Most likes (its list route does not
  take `trending_now`; `?sort=trending_now` there reads as Trending).
- Posts: as `trending` does today — a library's Posts accept it (views-per-hour fallback or a mirrored multiplier);
  All content's Posts refuse it (400) and the page falls back to Newest.

**Files**: `libraryViral.ts`, `order.ts`, `feed.ts`, `types.ts`, the reels route's comment; `trendingModel.ts` (TrSort,
LIB_SORT_ORDER / LIB_SORT_WORD, CONTENT_SORTS, URL), `TrendingFilter.tsx` (SortDrop / SortChips `lib`),
`TrendingPage.tsx` (the library's two Sort controls), `TrendingContent.tsx` (the hint); goldens; `docs/TRENDING.md`.

**Gates**: tsc 0 · lint 0 errors · `trending:feed-golden` (+9, the reels-sorts check repinned) · `trending:library-viral-golden` (+7) ·
`trending:store-golden` · `wan:golden` 7/7 · `trending:ui-golden` 329/330 and `trending:copy-golden` 94/97 as on main.

No migration. Not verified on screen (no dev server / walk in this slice).
