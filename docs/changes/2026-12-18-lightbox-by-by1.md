# BY1 · Who made it, in every Lightbox of our outputs — 2026-12-18

**Asked (Bartolic 12-18 07:51Z, a screenshot of Made from this › Side by side of a HappyWan reel): "we dont see who made
the reel in lightbox".** The Info rail listed Run, Date, Output, Length, the model and its settings, Cost and File, and
no person.

## Why

The Feed (`/feed`), Saved and History hand `lightboxItemsOf` a `byOf` (team mode: "By | daniel · 5 Nov", the last Info
row — docs/TEAM.md "Who did it"). The other Lightboxes built off the Feed's items never did: Made from this
(`originals/OriginalFamily.tsx` — the ✦ use badge on Trending, Saved, the Studio's Trending / Saved, and the Studio's
Already made), All generations › By original (`OriginalsView.tsx`), her page's Made with (`characters/MadeWith.tsx`)
and ⌘K's opened id (`mediaOpen/MediaOpener.tsx`).

## What changed

- `components/feed/rowMakers.ts` (new): who made a generations row, read off the row itself (`generations.started_by`;
  since UF1 every row a run makes carries its run's maker — 0 of the last 10 days' 1,779 rows without one), ≤ 100 ids a
  read, team mode only, once per row for the page's life, one store every hook sees (`useSyncExternalStore`); a failed
  batch is asked again on the next pass. `useByOf(items)` → the `byOf` for `lightboxItemsOf` (the row's maker, the row's
  day; undefined on an individual account).
- FeedNext's own reader of the rows no run stands for (`useFeedRowStarters`) is now that store (same read, same rule).
- The four Lightboxes above pass `useByOf(...)`.
- Made from's line under "Original" names who posted it: "Reel by @handle" / "Picture by @handle" (`originalFromOf`;
  no handle → "The reel it was made from" as before).

## Gates

tsc 0 · lint 0 · wan 7/7 · originals all passed (3 new BY1 checks) · feed:ui 360/360 (2 repins: By original's walk takes
`byOf`; the rows' read moved to rowMakers.ts) · build. Data check on production: the screenshot's output
`01c1dd43…` carries `started_by` = Simon. No logged-in walk (the walk account's login is refused on the live site).
