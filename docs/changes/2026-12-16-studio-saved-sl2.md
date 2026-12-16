# SL2 · Studio › Saved IS the Saved page · SL3 · Generations first among subfolders (2026-12-16)

**Asks (the owner, 12-16):** 06:23Z, with his "yes" to shipping SL1: "also the saved in studio must be exactly the same as
the saved there ok". 06:50Z: "okay make sure the generations are priority on top in subfolder".

**Before:** Studio › Saved was its own copy of the page (SVS1 then SL1: the folder pane browse-only, compact cards, the
folder's reels and outputs, a few rules ported by hand). Two copies drift: the Kind · From row, Sort, search, Filters,
Select mode, the folder tags, the Trash were never in the Studio's.

**Decision (built) — SL2, the page itself (the ST1 precedent: the Studio's Trending is the Trending Hub):**
- `SavedPage.tsx` is split: `SavedPage()` (the /saved route: its query = the URL) and **`SavedView({ nav, embed })`**, the
  whole page. `SavedNav` = the query string + replace / push (the page: `history.replaceState` / `router.push`).
  `SavedEmbed` = the host's hooks: `wrapEntry` / `wrapOutput` (a tile's media wrapped — a drag into the bar),
  `lbEntry` / `lbOutput` (the lightbox's top row), `putAll` (Select mode's "Put N in the bar"), `character`.
- `studio/play/source/saved/SavedSource.tsx` mounts it in the source pane: the query lives in the Studio's kept view
  (`KeptView.svq`, read like `trq`; a view kept before SL2 opens on its `folder`), never in the URL. The pane is the
  scroller (`scrollerEl()` = the closest `.src-pane`: the lazy pages and the hover stills). `savedSource.css`: the title
  rows sticky at the pane's top on the feed bar's glass, the folder pane sticky beside the grid (`--sts-ph` / `--sts-top`
  from a ResizeObserver), cards two to a row, the phone's folder row as wide as the pane.
- In the Studio: every reel, picture and output drags into the bar by its media (the desktop; `useDragItem`) or takes +
  (the phone); the lightbox gets "Put in the bar"; Select mode gets "Put N in the bar" (`useBar().landAll`, the grid's
  order). Not there: "Do in the Studio" / "Open in the Studio" (you are in it), the page's floating control and tab-bar
  hiding (`SavedShell`, /saved only), hover tips, the page's own drag onto a folder. The grid's shape is the rows one.
- `FeedGrid` gains `wrapMedia(it, media, select)` for the outputs' tiles (the reels' `TrendingReels.wrapMedia` existed).
- `SourcePane.tsx` loses its own Saved feed (≈ 300 lines); `SavedSource` is loaded on demand (`next/dynamic`).

**SL3, Generations first:** `model.buildTree` sorts a folder's children with **Generations** first (any case, spaces
around ignored — `isGenerationsName`), whatever its `sort`; the others keep sort → name; the top level keeps the models'
folders first. One rule for every reader: the pane, the cards, the Studio, the Save picker, the MCP. A folder opened (in
the pane or by a card) now also opens its branch in the pane, so its subfolders show there too.

**Checks:** saved 389/389 (SL3 order check added; SL2 repins: (n) the scroller, SVS1, (t), (sd1)), studio-keep 51/51 (svq
read back, too long → none, kept before SL2 → its folder), feed:ui 349/349 ((sd1) none in the Studio), trending:ui
352/352 (MX1b: Saved's media wrapped), studio:source 73, studio-saved-seed 76, unified-studio 39, saved-rank 38,
saved-early 106, library:ui 196, save-guard 30, feed-early 118, feed-light 40, progress 36, wan 7/7; reds unchanged from
`main` (trending:copy 62/65, team 308/310). Walks on fake data (Playwright): new `scripts/studio-saved-walk.mts` 26/26
(the kept folder, cards Generations first, the pane's branch, the sticky folder pane, Kind kept, paging by the pane's
scroll with no runaway, drag of an output and of a reel into the bar, Put 2 in the bar, the lightbox's Put, the phone's +,
light + dark + 390, nothing written, no error); `saved-cards-walk` 19/19 (its tree now drawn by the app's `buildTree`).
tsc 0, lint 0 errors, build clean. No logged-in walk of the live data (the walks answer every request themselves).

**SL4 (the owner 12-16 09:24Z: "when we drag and drop it automatically turn on the selection mode"):** in the Studio a
mouse drag on a Saved tile both lifted it into the bar AND started Saved's paint-select (a press moved 8 px = the hold's
action, Select mode on with that tile picked). Now, as the Studio's Trending (ST1): embedded, the reels' and outputs'
`onPaint` is given only while Select mode is on — a drag is only "into the bar"; in Select mode a drag paints and never
lifts. The hold (450 ms still) and the hover box still enter Select mode; /saved itself is unchanged (SD1).
`studio-saved-walk` 30/30 (a drag into the bar and one across four reels leave Select mode off; in Select mode a drag
paints); saved 389/389 (SP1, (l) repinned).
