# SV2 · the Saved tag on the Studio's session tiles (2026-12-03)

**Ask (Bartolic):** a try saved into Saved from the Image Studio's sessions should show the mark All generations shows:
the small "Saved" tag naming the folder.

**Built**
- `TileMarks` (every session tile: the strip under Output and the Sessions full view, Image and Video Studio) draws
  All generations' tag (`savedTagOf`, filled bookmark, first folder · +N, every folder in the tooltip), top right.
  Not a button on the Studio tile (the tile is one).
- `useSavedFiles(urls)` (feed/useSavedMarks.ts): tries are known by their files, so each file's generation row is read
  from the browser (RLS select-own, `image_urls` overlap, the same lookup as the store's `rowIdsOfUrls`), then the
  same `useSavedMarks` + Saved tree as the Feed. A carousel try shows the folders of any of its slides.
- No reload: `useSaved.onOutputsChanged` — `saveOutputsToFolder`, `moveSavedItems` and `unsaveItems` announce the rows
  they touched; every saved-marks reader reads them again (the Studio's Save, the Lightbox, the Feed's quick save).

**Gates:** tsc 0 · lint 0 errors · wan:golden 7/7 · feed:ui-golden 321/321 · build clean. saved:golden (p) 223/224,
studio:ui-golden and studio:play-golden fail the same way on `main` before this change (not touched here). No walk (no app
env in the cloud container).
