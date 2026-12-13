# SP-W5 14 · Trending: the first screen's pictures start when the view answer lands (2026-12-13)

**Why.** Measured on www (3834123, cold loads, Chromium traces): the Trending tab's early view read (SP-W5 6) lands near
the last JS file, but the first tile's picture is only asked once the page's code has evaluated (~35 ms), hydrated and
read its kept choices (~40-50 ms), rendered the 60 tiles (~55-60 ms) and laid them out (~75 ms): the lazy `<img>`
starts 33-43 ms after the first tile, so the first picture lands 0.2-0.45 s after the answer was ready. Plan:
`/mnt/project-files/audit-1207/wave4-1212/b-results/trending-first-tile-plan.md` (F1, the audit's go with six conditions).

**What.**
- `src/lib/tileStill.ts` (new, pure): `stillSteps` moved here from VideoStill unchanged (VideoStill imports it);
  `TILE_THUMB_WIDTH` (400, what Trending's tiles ask); `tileStillOf(media)` = the first file a tile's media loads (a
  picture's thumb, a video's still chain's first picture, null when it would probe); `tileStillsOf(items)` = the first
  12 tiles' (one entry per tile).
- `GET /api/trending/view` (readView, the Trending tab only) answers `stills: tileStillsOf(items)` too (additive; the
  page never reads it).
- The early boot (`lib/early/trendingEarly.ts`), when its answer lands: counts the first screenful — the page's columns
  (2 on the phone, else the kept zoom of TRENDING_COLS, read as the page reads it) × the rows that start inside the
  window (TRENDING_FIRST_SCREEN, the grid's top and the line under a tile, measured at 1440 and 390), at most 12 — and
  starts those files with `new Image()`: the same URL, no crossorigin, the default referrer policy and priority, each
  once; the Image objects stay on window (`__rsTrendingWarm`, dropped at sign-out). The tile's own lazy `<img>` then
  finds the request in the memory cache (the variants are cached a year), so no file loads twice. A missing or
  malformed `stills`, no Image, a throw: nothing, and the answer the page takes is unchanged.
- TrendingPage reads the zoom and shape under the boot's keys (TRENDING_COLS_KEY / TRENDING_SHAPE_KEY).

**Pins.** `npm run trending:view-golden` section (j), 12 checks: tileStillOf per media kind = the chain's first step;
the grid's own server markup (desktop and phone) draws tileStillOf of each tile, no srcset/crossorigin/referrerpolicy;
readView's answer carries tileStillsOf(items); the boot's counts (1440×900 → 12, phone 390×664 → 4, 9 cols → 12, 4 cols
→ 8, squares, bad zoom, refused storage), once per URL, only src set, one fetch, the same answer object; malformed input
and throws → nothing; sign-out drops it; the boot's numbers = the page's (TR_COLS, PHONE_QUERY, keys, the 12). Red on
main 12 of 13 (one more there: the file is missing; the srcset one is a guard); 21 of 22 plants red (the green one is equivalent). feed-light and media-ui
read stillSteps from its new home.

**Measured on www.** Before/after in `b-results/trending-first-picture.md`.
