# BP13 · Blueprints: a step's pictures open large (2026-11-27)

Bartolic: "when clicking on the images in Pictures, so the references, it should also make them bigger just like the output
so i can see them".

- Tapping a picture in a step's Pictures opens it in THE lightbox (the one the Feed, History and the Studio's references
  use), ← → through the step's pictures in their order; Download saves the original. A missing picture's tile opens Add.
- In / out moved from the whole tile to its own corner tick (a 28 px button, the same 16 px box drawn inside), so the
  tile itself is free to open the picture.
- `src/app/(app)/blueprints/page.tsx` now loads `lightbox.css`.

Files: `src/components/blueprints/StepPanel.tsx`, `blueprints.css`, `src/app/(app)/blueprints/page.tsx`.
Gates: tsc 0, lint 0 errors, wan:golden 7/7, build clean; harness walk 1440 light + dark and 390: opens, Esc closes,
the tick still takes a picture in and out, 0 console errors.
