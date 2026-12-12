# PZ2 · Lightbox zoom: pinch / wheel zooms the picture, Side by side and Compare zoom together (2026-12-11)

**Ask (Bartolic, 12-11):** a trackpad pinch (or a scroll wheel) with the pointer over a Lightbox picture must zoom the
picture only, toward the pointer, never the page; in a side-by-side view, zooming one picture zooms both the same.

**State before:** PZ1 (`ZoomBox`) zoomed the single picture on ctrl + wheel / Safari gestures only. Side by side
(`ComparePair`) and the Compare grid (`CompareGrid`) had no zoom, so a pinch there zoomed the whole page.

**Change**
- `zoomModel.ts`: the offset is a fraction of the box, so ONE zoom applies to boxes of different sizes
  (`transformOf` uses `translate(%)`); `isMouseWheel` (Chrome / Safari: a trackpad's `wheelDeltaY === −3 × deltaY`;
  Firefox's wheel = lines); `wheelFactorOf` (pinch 0.01 / px, a wheel notch ≈ 1.28×).
- `ZoomBox.tsx`: controlled mode (`zoom` + `onZoom`); a plain mouse wheel zooms (`wheel="zoom"`), a trackpad's two-finger
  scroll pans when zoomed; `wheel="page"` keeps the plain wheel for the page (the grid scrolls); `gestureend` also
  prevented; a drag that moved swallows its click (a Compare tile opens on click); listeners read the latest zoom from a
  ref (several wheel events land between renders; preventDefault is no longer called inside a state updater).
- `ComparePair.tsx`: both pictures in a `ZoomBox` sharing one zoom (videos unchanged — they keep their own controls).
- `CompareGrid.tsx`: every tile (pictures and videos) in a `ZoomBox` sharing one zoom; zoomed in, tiles load the display
  variant instead of the 400 px one.
- `lightbox.css`: the pictures fill the zoom layer (a display variant's blurred thumb too); `.soft` keeps touch
  scrolling until zoomed (phone Side by side, the grid).

**Checked:** tsc 0, lint 0 errors, wan:golden 7/7, build clean; a local harness (single, pair, grid at 1440): ctrl+wheel
→ 3.32× on every box with identical transforms, page scale stays 1; drag pans all boxes the same and the grid tile does
not open; a plain wheel notch zooms the single picture 1.28× and leaves the grid alone. No logged-in walk (the walk login
is stale).
