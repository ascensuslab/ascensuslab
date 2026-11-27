# ST2d · Templates page: each try's references, Grid / List (2026-11-27)

**Why.** Bartolic: "on the templates page it should be visible what kind of references were used for each of the
images … if you click on it or also … as a list and then references beside it". Shown both as a mockup; their answer:
"I like both, just add a feature to switch between them".

**What.**
- The try's lightbox lists its references under **Made from** (the Feed's rows): the number its Studio tile showed
  (1, 2… for pictures, Video 1… for videos), its name, where it came from; a row opens the original.
- A **Grid / List** switch above the tries (remembered in this browser, `studio.templates.view`). List = one row per try:
  the result on the left (a tap opens it big as before), model, time, Failed when it failed, and its references in the
  order they were sent, as the Studio's picture tiles. A reference opens big in the lightbox, ← → through that try's
  references. Failed tries show their references too.
- The references come from the run's stamp (`params.studio.pictures`) — already read; no new query, no migration.
- `picNumbers` (lib/studio/play.ts) is the Studio tiles' numbering, now shared by the Studio and this page.

**Files.** `src/components/studio/play/TemplatesPage.tsx`, `play.css`, `StudioPlay.tsx` (uses `picNumbers`),
`src/lib/studio/play.ts`, `scripts/studio-play-golden.mts` (+1).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · studio:play-golden 30/30 · build clean. Harness walk (stubbed API,
sample pictures) at 1440 light + dark and 390: 0 page errors, no sideways scroll.
