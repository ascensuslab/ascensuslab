# BP4 — strong edits hold: the whole head, a sharp outline, the real background (2026-12-22)

Bartolic, 02:24Z: "ok i wanna see the actual editing with these detectors now", "do some more exaggarated do tests
yourself", "so we can see how bad the image gets deformed or how good it can take". 57 edits with the local editor on seven
of Elena's pictures (each slider alone at 30 / 60 / 100; his usual fix, double and maximum together). Breasts, waist, butt
and thighs held at 100. What broke, and the fix:

- **Her hair folded when the head shrank on a turned face** (already at his usual −16 on one picture). The head box was
  measured from her ears and stopped at 1.45 × that, so its edge ran through her hair. `partZones.ts headFromMap`: the box
  now takes in every head pixel (face, hair, hat) joined to her face on the part map; it never shrinks, so earmuffs the map
  misses stay in. Moving Head now makes the map too. A head that only comes near the picture's top is no longer pinned to
  it (`cutTop`), which had pulled the crown into a point.
- **The outline was a staircase of 3 px steps** (the 512 px matte stretched over the picture). `cleanPlate.ts fineMatte`
  applies the same guided filter at the picture's own size (up to 2K).
- **The uncovered background was blurred on leaves and once blue beside a grey wall.** `v2/rimFill.ts`: beside a textured
  background, and in a plain narrow gap (waist to arm), the strip takes the real background from just outside her,
  mirrored; MI-GAN's fill stays everywhere else (mirrored walls, boats and skylines showed as a halo). `holeAround` keeps
  the middle of a narrow gap as background, so MI-GAN is told what is there.

Still true: a head cut by the picture's top edge stretches at −50 and beyond (there is no crown to bring down); at the
maximum on a busy background the strip round the head can be seen when you zoom in.

Cost: about 0.15 s more when a picture opens and 0.5 s more for the AI background (cloud CPU).
Golden: `edit-tool:golden` + 5 checks, 41/41. Sheets: project files `edit-tool-ed1/stress-*.jpg` (first run) and `compare-*.jpg` (before, live, new).
