# OP6 · Trending loads on scroll — PR 3: a followed profile's library (2026-12-07)

Bartolic's « Load on scroll » (12-07 14:21Z), overnight go 15:32Z. PR 1 (#225) and PR 2 (#226) put the Trending tab on
a server view; this PR puts a followed profile's library (Reels, Posts) on the same contract. Highlights unchanged.

## Why
A library read 50, then 100 a page by itself up to 1,000 (PROFILE_CAP), and split To do / Done over what it had
loaded (SCAN_PAGES per Load more). Live sizes (12-07): median 69 rows, 90th percentile 600, largest 3,293; 45 of the
picked libraries' sort reads were over 1,000 — there the counts and the Status split saw only the first 1,000.

## What changed
- `lib/trending/stored.ts`: the library read is one function (`libraryRows`: owned + shared rows, live, a file,
  visible) used by the page read (ORDER_COLS), the new `libraryIndex` (LIGHT_COLS → lightItemRow → itemOut as the
  library answers it, the same order and LV1 multipliers, kept ORDER_TTL_MS) and `libraryItems(ids)` (full rows of ids
  the library holds, in order; copies asked for as a page asks).
- `lib/trending/view.ts`: `libraryViewOf` (pure: inLibrary, reelRowsOf, libRows, To do = window + Status) and
  `readLibraryView` / `readLibraryItems`. GET /api/trending/view answers a library's query (`profile=…`; 404 when not
  followed); /view/items takes the library query beside the ids. `character` absent → the profile's own For character,
  else `last` (the page's rule), and the answer says which one it used.
- The page: `useTrendingView(libViewSearch(…), …, { live: false })` (no poll, as before); the To do count and the
  count lines from the view; the short-grid backstop, the Lightbox's read-ahead and Select mode's read-all now serve
  both views. `useTrending` (the library hook) and PROFILE_CAP are removed.

## Proof
- `trending-view-golden` 1,994 → 2,134: 135 library combinations (sort × Status × character × window) = the page's
  own libRows; a trend row never in a library; the query round trip (character given, `last`, highlights, a bad `last`).
- Live store, read-only (`scripts/trending-library-parity.mts <account>`, no copy queued): 24 libraries (the largest
  and a spread), 115,250 rows, 720 combinations: identical except 2, both `trending_now` on the largest library — its
  order moves between two reads (checked: two reads of the same library 31 s apart differ from position 75, same set).
  First-page full items (`libraryItems`) = the page route's items, field for field, in all 120 sort reads.

## Local walk (main 3a6870c vs this branch, `next start`, the live DB, admin by a one-time link)
Header text and the first 60 tile ids for 7 library views (a 1,574-reel library: default, To do, Done by Views; a
219-reel one: default, To do · month; a posts library: default, Done by Likes): first 60 **identical** in all 7;
header identical in 4, and in the 3 views of the big library main says 1,050 (what it had read) where the branch says
1,574 (the library). Big library, all reads done: main 7.8–12.0 s, 17–18 requests, 1,050 tiles, 37,463 DOM nodes ·
branch 1.8–3.5 s, 7–8 requests, 60 tiles, 2,331 nodes. Console errors identical on both (local image hosts).

## Gates
tsc 0 · lint 0 errors · wan 7/7 · build clean · goldens identical to main except `trending-view` (2,134, +140).
