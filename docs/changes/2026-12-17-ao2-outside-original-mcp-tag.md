# AO2 · outside work: its original, its engine, the MCP mark (2026-12-17)

**The ask.** Bartolic, 11:56Z, with a screenshot of the Elena biker video's Side by side showing "Original input_3" (the
depth map): "the imported image doesnt work well with side by side we need to know what was used and ideally it would
have the fact that this was used in motion control or we could a special mcp tag that we know this was generated through
mcp".

**Why it showed the depth map.** A row's original comes from its run (`fromOfRun`). An added row has no run, so
`withOriginal` fell back to the request's first video labelled Clip: `input_3`, the depth clip.

**The decision.**
- `add_generation` takes `engine` (the app's engine it was made the way of, "Motion control") and `source` (the reel or
  picture it reproduces). `source`: a Trending ref is copied as the Studio's drop does; the account's or the store's own
  file is kept after a HEAD (a mistyped folder is refused, not shown black); any other https file is copied in
  (`source.<ext>`). Both kept in `params.outside`.
- `feedItems.ts`: `mcpOf(params)` (outside rows, and connector runs via `params.via`); `fromOfOutside` sets the item's
  `from` with `exact`, so `withOriginal` takes that file and never the Clip; the name = the engine; Details' Made row
  "Motion control · MCP · outside the app" (MCP before the panel's cut), a connector run "MCP"; `withByTags` adds the
  `mcp` mark and the tooltip words.
- `TileTag` mark `"mcp"` (a black 11 px "MCP" chip, `trending.css .tr-sv .mcp`); the tag shows in team mode, as before.
- History's bar: `barWorkflowOf` = "<engine> · MCP".
- Live data: `43c2009c` got `outside.engine` "Motion control" and `outside.source`
  `trends/profiles/instagram_senyamarin/DeaHQ-gSCSV.mp4` — found by frame match (0.5 s, mean diff 0.2 vs ≥ 43 for the
  other 20) among Elena's Saved folder "Biker girl". The first write named the wrong profile folder (404 → a black
  Original in the walk); fixed, and the HEAD check above now refuses that.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · feed-ui 356/356 (**AO2 REPIN** in (t): its fixture row was run
through the connector, so its Details gain the Made row; 7 new AO2 checks) · history-ui 160/160 (1 new) · the rest in
the PR · build clean.

**Test.** Offline MCP client, DB writes captured, a fake S3 seeded with the two files: a mistyped folder, another
account's upload and a non-media page refused with nothing written; the store's reel URL kept, engine + source on the
row, the label "[video] Motion control · Elena". A Trending ref goes through AG1's `resolveFiles` (the mock feed here
cannot list storage, so that case is covered by AG1's own test). Walk against the live data, 1440 light + dark and 390:
the tile tag "MCP daniel · 17 Dec" (also on the connector's Seedream run), the Lightbox title "Motion control", Made
from: Original (DeaHQ-gSCSV, its still) then the Clip, Side by side plays the reel (9.08 s) beside the output (9.04 s),
History "43c2 · Motion control · MCP · Elena · $1.62"; 0 console errors. At 390 the tile tag stays hidden, as before.
