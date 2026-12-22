# BP5 + BP6 + SP1: a sharp background behind her that never moves, cropped heads, and a faster editor (2026-12-22)

**Changed the same day by SF1 (`2026-12-22-editor-memory-sf1.md`): the models no longer run on the graphics chip.**

Bartolic on picture 22 (a turned head in a park): "do you see the blur around this? … is this not already acounted for?",
"we need this to work fast and in real time i cant be having some image generator generate a background that takes 1min". On
a first try that pulled the real background in with her: "it meshes the background we must be able preserve the background
localy". So the background stays exactly where it is, and only the place she leaves is filled.

## BP5: the fill

- **LaMa** (big-lama, Apache-2.0) instead of MI-GAN when the browser has a graphics chip with half precision (`shader-f16`:
  Chrome on any recent Mac). Fences, window lines, brickwork and hedges go on through the hole. 55.6 MB, downloaded once and
  kept, $0 per picture, made once per picture; a slider only redraws.
- `v2/fillTiles.ts`: one to three 512 px squares cover her from the head down; each later square reads the earlier fill.
- The hole now also holds everything her part map calls her (a nose tip the matte missed used to grow into the fill).
- `glCompositor.ts uPlateWhole`: LaMa's plate is the background wherever she moved, right up to the picture's own pixels.
  The shader used to stop a few pixels short, which left a thin line of her old outline and half fence posts. The same
  while a slider is dragged, so no old outline flashes then.
- Without such a chip: MI-GAN with the mirrored strip (BP4), as before, now in a worker.
- The model files: `scripts/ops/edit-models/` remakes all three byte for byte.

## BP6: a head the picture's top edge cuts

Bartolic: "when her head is like cropped a little on the top and then we try to make it smaller but it kinda pulls down". It
was pinned to the edge and shrunk towards the chin, so it came out narrow and long. `warpEngine.ts cutHeadLift`: it shrinks
towards the top edge, the same in both directions; the chin comes up and her body follows, evenly longer from the chin to
the bottom edge (head -16 on a head a quarter of the picture high: 1 %; -50: 4 %). The other sliders read the picture
through the lift, so they stay on their part of her. A whole head, or a bigger one, moves as before.

Known: her hand on a railing moves up with her by up to that much, the railing does not.

## SP1: the speed

- Every model runs in a worker (`v2/modelWorker.ts`), so the page never freezes; on the graphics chip when there is one,
  else on the processor as before.
- FASHN and SCHP have half-precision files for the chip, packed to the size of the old ones (the old INT8 files give wrong
  labels on WebGPU). Same labels: 99.97 % and more on WebGPU, 99.88 % and more on the processor.
- The part map and the fill start when the picture opens, not at the first slider move (a phone still waits for the move).
  The first download is kept in the browser.
- A map from the chip that does not lie on her matte (`mapOnMatte` below 0.4) is thrown away and made on the processor.
- Fixed on the way: a slider moved while the background was being filled threw the finished fill away for good.

Not measured here: seconds on a real Mac's chip (the cloud has none). Checked on an emulated half-precision WebGPU for the
results, and in the editor with the same files on the processor for the pictures.

Opening a picture, profiled in the editor on a machine without a graphics chip: our own code takes about 0.3 s of the page's
thread; the rest is MediaPipe's pose and cut-out, which draw on the graphics chip and are slow only without one.

Golden: `edit-tool:golden` + 7 checks, 48/48. Sheets: project files `edit-tool-ed1/fill-*.jpg` and `cropped-head.jpg`
(original, before, now).
