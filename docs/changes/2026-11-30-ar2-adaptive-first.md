# AR2 · The engine-picks tile first (2026-11-30, Adam; agency agent)

Adam: "la version adaptive doit toujours être en première, et ensuite on suit l'ordre qu'on a défini".

- `src/lib/studio/play.ts`: `shapeRank("auto", kind)` = -1 (auto / adaptive before every tile); "auto" left `SHAPE_ORDER`
  (now pictures 3:4 · 9:16 · 4:5 · 1:1 · 2:3, videos 9:16 · 3:4 · 1:1 · 16:9), whose first is still the start shape
  (`startShapeOf`: 3:4 pictures, 9:16 videos — unchanged). New pure `orderShapeTiles`: tiles by rank (stable), "Picture 1"
  right after the auto tile (first when there is none, or no kind).
- `ShapePicker` lays its tiles out with `orderShapeTiles`. Video example: adaptive, 9:16, 3:4, 1:1, 16:9, 21:9, 4:3.
  Image with "Picture 1": Picture 1, 3:4, 9:16, …; with both: auto, Picture 1, then the most-used.
- Shared by every ShapePicker with a kind: both Studios, Edit, the Blueprints step panel and the Playground (auto first
  there too; the Playground has no "Picture 1"). The rule "a default that adapts keeps it" is untouched.
- Golden: `studio:play-golden` repins "AR1 the two orders" and the two "AR1 pictures / videos" rank checks (auto moved
  from after the most-used to first); 8 AR2 cases added (tile orders, start shape unchanged).
