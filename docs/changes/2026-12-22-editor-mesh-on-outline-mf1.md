# MF1: the mesh's points on her outline (2026-12-22)

Bartolic, 12-22: "now that we have these accurate detections cant we make the mesh be better i mean its already pretty good but
it could benefit from these detections no to put the point more accurately?"

The picture editor's Mesh tab (Lightbox and Studio). `v2/meshCage.ts` (pure).

## The points stand on her

- **+ Head, + Breasts, + Waist, + Butt / Hips** and the new **+ Thighs** used to lay an even grid over the zone, its points
  wherever the grid fell. `fitCage` bends the columns to her body-part map, row by row: the left points on her left edge, the
  right ones on her right edge, the middle ones between. The middle row stands where there is something to pull: the waist's
  narrowest line, the hips' widest. Breasts and Thighs have five columns, so each breast and each thigh has its own middle.
- **A box drawn by hand** (`fitDrawn`) puts its points on the edges of her that run through it, and is named by what it covers.
  Drawn inside her, with no edge in it, it stays an even grid.
- **After other edits** (`carryCage`) a new box stands on her as she looks now, not where she was in the original.
- Pressed while the outline is still being found, the box waits for it (the chip stays lit) and is then laid on her. Pressing
  the same part again before pulling a point gives one box, not two on top of each other.
- No outline on this picture: the even box, as before. On a phone, opening the Mesh tab starts the outline.

## A point takes the picture with it

A pulled point used to carry what lay under it less than half the way (the spline smoothed the pull over its neighbours). The
weights are now solved (`cageMover`), so what lay under a point is under it after the pull, and the other points hold their
place. The same pull therefore does about twice as much as before. The box's border still never moves, and the guard against
folds is the same one.

Nothing stored changes: a box lives in the open editor only, a saved edit is a finished picture.

## Checked

`edit-tool:golden` 68/68 (7 new), tsc, lint, `wan:golden`, build. The five boxes and a drawn one on the six test pictures, looked
at one by one. In Chromium: the same four pulls in the version before and in this one (1440, light), and at 390 in dark; no
page errors.
Not checked: a logged-in walk in the app itself (no keys in this container).
