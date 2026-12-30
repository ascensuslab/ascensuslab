# RG1 · The Reel grids: no more empty tiles in Safari, pictures ready before they are seen (2026-12-30)

**The report (Adam, from the managers).** Scrolling the Reels is not smooth, some do not show, and hovering some is buggy.
Not for him. The screenshot is Saved in Safari: tiles at rest with the region and the name, but no picture, no icons, no
numbers. He is on Chrome.

**The cause.** `content-visibility:auto` on the tiles (OP1, 2026-12-07), measured in Chromium only. In Safari's engine a
tile the pointer or the scroll touches is left half painted, its picture loaded and never drawn. Reproduced on the real
Saved page (300 fake reels) in the system's WebKit, reading what the window shows: 4 to 5 of 18 tiles empty after a hover, and
still empty after a tab change. Without the rule: none. `container-type` was tried apart: not the cause.
A second, smaller one: `loading="lazy"` inside a scroller starts a picture when its tile is already on screen, so a normal
scroll showed grey tiles for a moment.

**The change.**
- `content-visibility` only in Chrome's engine, behind `@supports` (the three places that had it).
- `src/lib/ui/loadAhead.ts`: a grid's pictures are asked for 2.5 screens ahead, those on screen first. The same observer
  rests the far tiles where the browser does not (`data-far`: nothing drawn inside the box, whose size does not change).
- The next page of Saved and Trending is asked for 1 600 px before the end (it was 800).
- One date formatter for the page instead of one per call (two per tile): a third of the pause when 60 more Reels land.

**Measured** (fake data, this Mac).

| | before | after |
|---|---|---|
| Safari engine, empty tiles after a hover, a tab change, a resize, a folder change | 4–5 of 18 | 0 |
| Safari engine, 1 000 Reels, empty tiles during a scroll (4 pictures of the window) | 25–31 of 66 | 0 |
| Safari engine, 1 000 Reels, one frame (median) | 19–21 ms | 17 ms |
| Chrome slowed 4 times, the longest pause while 60 more Reels land | 184 ms | 88 ms |

A very hard flick (5 000 px in a fifth of a second) can still outrun the pictures for a moment; they are there at rest.
Not measured: the managers' own computers and connections, an older Safari, Firefox (it had the rule; it now has the
`data-far` rest instead).

**The gates.** tsc · eslint · `npm run reel-grid:golden` (the rule never outside its guard; loadAhead on a fake page) · the
`saved*`, `trending*`, `feed*` goldens.

**Migration?** None.
