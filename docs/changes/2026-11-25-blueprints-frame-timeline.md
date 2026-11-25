# 2026-11-25 · Blueprints: a real frame picker (BP4)

Bartolic: "the frame picker should be a lot easier to use. It should have a timeline, and I'm able to select frame in
the timeline … it's literally impossible to select the frame well enough."

`src/components/blueprints/FramePicker.tsx` replaces the browser's video controls on the Reel tab:
- **A filmstrip timeline** under the reel: stills across the whole reel (one per ~40 px), drawn from a hidden copy of
  the reel seeked through once and painted into canvases (nothing is read back, so storage needs no CORS). Tap or drag
  anywhere on it (mouse or finger; `touch-action:none`) and the reel lands there; a white playhead follows.
- **One-frame steps:** the ◀ / ▶ buttons and ← / → (Shift = 10 frames; 30 fps assumed), Space plays / pauses, a click
  on the reel plays / pauses. The time shows to the hundredth with the frame number.
- **The frames already taken** are marks on the strip (the one in use filled); a mark jumps there and uses it.
- "Use this frame" (the card's header) still takes the exact current time at full size.

Checked in the harness with a seekable copy of a reel: a drag to 55 % lands at 4.95 s, two → presses at 5.017 s.
Gates: tsc 0 · lint 0 errors · blueprints:golden 23/23 · build clean.
