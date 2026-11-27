# BP11 · Blueprints: the reel preview gets the room (2026-11-27)

Bartolic, with a screenshot of the Reel step on a laptop: the 9:16 preview was "very small… this is not okay"; the
"Drag along the strip…" line is useless; maybe shorten the top reel section so the video gets the space.

- The picker card's header row is gone: "@handle · N s" and Use this frame sit at the right end of the play bar.
- The "Drag along the strip…" line is gone, and so is the "← → one frame · Shift 10 · Space play" hint (the buttons'
  tooltips keep it).
- The frames taken are a column on the reel's right instead of a card under the picker (a row under the reel on the
  phone, where Use this frame is a full-width button).
- The reel strip on top loses its "N reels · N done" summary (now its accessible label) and some padding; tiles stay
  64 × 96.
- The filmstrip is 56 px tall (was 64).

Result at 1280 × 720: the preview goes from 111 × 198 to 192 × 342 (≈ 1.7×); at 1440 × 900 213 × 378 → 294 × 522.
Gates: tsc 0, lint 0 errors, blueprints:golden 34/34, wan:golden 7/7, build clean. Screens: project files
studio-blueprints/reel-preview-*.png.
