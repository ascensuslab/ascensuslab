# PZ3 · Lightbox: zoom moves the whole picture; videos too; Compare zooms one (2026-12-22)

**Bartolic, 12-22 03:49Z** (with a screen recording of a Saved Instagram picture): "make it more responsive and dont make it
zoom in the image make it so we cna move the image around when i zoom … the image needs move not zoom inside the image".
03:53Z: "zoom should work on videos and when we have compare on it shold zoom only one probably". The second replaces the
12-11 wish for a zoom shared by both sides (PZ2).

**Why it felt slow:** Chrome sends a trackpad pinch as ctrl + wheel with deltaY = −100 × ln(scale) and a `wheelDeltaY` of
±120, a mouse notch's (`components/input/touchpad_pinch_event_queue.cc`). PZ2 told a mouse from a trackpad by
`wheelDeltaY` alone, so every pinch got the mouse's rate: 0.0025 per pixel instead of 0.01, a quarter of the fingers'
movement. Each event also went through a React render.

**Built:**
- `zoomModel.ts` (pure): `wheelKindOf` = pinch · notch · scroll, ctrl looked at first; a pinch at the fingers' own rate; a
  mouse notch 1.1–1.5× whatever the system says it scrolled. The offset is bounded by the room round the frame, not by
  the frame (`bound`): part of the picture always shows, and zooming out brings it home with no jump.
- `zoomMotion.ts`: the zoom's frames outside React (requestAnimationFrame, the transform written to the element). A pinch,
  two fingers and a drag are drawn as they come; a mouse notch and the way home glide.
- `ZoomBox.tsx`: the picture leaves its frame and is cut only at the stage's edges (`data-zoom-room`: `.lb-mid`, the phone's
  pair, the Compare grid). A pinch anywhere on the stage counts. The click that ends a drag is swallowed wherever it lands.
- **Videos** (the single player, Side by side): in a `ZoomBox`; their controls stay where they are, on a plain dark bar
  while zoomed. A click still plays / pauses, a drag does not.
- **Side by side:** each side has its own zoom and its half of the stage, so neither covers the other. **Compare:** the tile
  under the pointer alone, over its neighbours; zooming another sends the first home.
- **Black bars:** some feeds call every picture 9:16 for want of its size. The frame now takes the file's own shape as it
  loads, and the neighbours' shapes are read when they are loaded ahead, so a step opens in the right frame. References
  keep their slot's frame.

**To zoom both sides together again:** `const [link] = useState(zoomMotion)` in `ComparePair`, `link={link}` on its boxes.

**Not changed:** the phone's single picture has no zoom of its own (as before); the Edit stage has its own.

**Checked:** `scripts/lightbox-zoom-walk.mts` (new; the real Lightbox and Compare in Chromium, light and dark): the spot under
the pointer stays put, drawn over the stage but not over the bars, drag, two fingers, double click, a step, videos, both
kinds of pair, Swap sides, the grid, and a pinch made by the browser itself. Repinned: raw-done (the preload's effect also
depends on `noteShape`).
