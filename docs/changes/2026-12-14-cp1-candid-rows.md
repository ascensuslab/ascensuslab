# CP1 · Candid photos: rows that fill the width (2026-12-14)

**Ask (Adam, 12-14, a screenshot):** on a character's References › Candid photos, each photo had a fixed height of 220, so every
row stopped at a different place before the right edge.

**The rows.** The Feed's justified rows (`feedItems.ts` `tileFlex` / `ROW_FILLER`), in CSS alone (`characters.css`, `.ch-cands`): a
tile asks for its ratio × a base height and grows by its ratio, so a full row ends on both edges at one height. Nothing is cropped,
stretched or reordered; 8 px between the photos, 6 on the phone.

| Case | Answer |
| --- | --- |
| The base height | 210 (phone 115): a full row always ends a little over it, so most are near the old 220 (132) |
| The last row | stays at the base height, from the left; the dashed tiles follow the last photo |
| A dashed tile in a full row | 3:4, the row's height, grows with the photos; those that don't fit go to the next row |
| 0 to 3 photos | one row at the base height |
| A very wide photo | whole at its own shape (the old 396 px limit is gone); wider than the list: as wide as the list |
| One or two photos before a panorama | 480 high at most (phone 310): the only full row that may stop before the edge |
| A photo going up | 3:4, then its preview's shape as soon as it is read |
| Options near the right edge | the menu opens from the tile's right edge when it would pass the list's |

Goldens: `characters:ui-golden` (r). In a real browser, on fake data, no server: `scripts/candid-rows-walk.mts` (1100, 1280, 1512,
1900 and 390, then every 12 px from 800 to 2000).

## CP2 · one Add photos tile (2026-12-14)

**Ask (Adam, 12-14):** one dashed tile instead of three; pressed, it asks where the photos come from.

Add photos opens a menu (`ui/AnchoredPop`, the page's `.ch-tmenu` look): **Upload from this device**, **From her generations**,
**From Content Tracker**. Each does what its tile did, under the same condition: the Content Tracker only for a person connected in
Settings › Trend Hub (`candidSourcesOf`). With a single choice the tile would do it directly. The menu stays inside the window (above
the tile when there is no room below); Esc, a press outside or a second press closes it. The head's Upload and a drop are unchanged.
