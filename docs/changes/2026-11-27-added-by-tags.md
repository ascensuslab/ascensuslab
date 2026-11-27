# 2026-11-27 · Who added it, on the tile (AB1)

Asked (a teammate's chat, forwarded by Bartolic): "a tag visible on here just next to "US" on the right, that show who
added this … same for clothes … we already have this when we click on the details but we need a faster visibility".

- **Trending Hub and Saved reel tiles**: right of the region code, a small dark tag with who added the trend
  (`trendingModel.addedTagOf`: a member's first name, a followed profile's `@handle`; the tooltip is the full "Added by"
  label). Not on a profile's library (one profile). The tag rides inside `.tr-rg`, so Select mode's shift still works.
- **Library tiles** (the page, her folders, the Studio's pick window): bottom-right on the picture, the same tag with
  `uploaded_by`'s name (`team.saverName`, team mode only, as the detail's "Added by" line).
- This lifts the 2026-11-04 "never on a tile" rule for these two places only; saves, references, the Feed and History
  still show who did it only once opened.

Gates: tsc 0 · lint (touched files) 0 · trending:ui 277/277 (+1 check) · library:ui 162/162 · wan 7/7 · build clean ·
team:golden 301/302 (the one failure, EM4, fails on main too). Look checked on a static render of the real components and
CSS at 1440 light/dark and 390 (no production login in the cloud container).
