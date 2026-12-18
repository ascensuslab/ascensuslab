# MS1 · Studio: a try is not "done" while its run goes on (Motion control Skeleton "Stopped") — 2026-12-17

**Asked (Bartolic, 12-17 01:57Z, "fix this"):** a screenshot of Adam's report — Motion control, Elena, Control
Skeleton, HappyWan, "Andrei session 1" Try 6: Clip cut · Her pose found · Her mask done, then **Skeleton driver:
Stopped**. Adam: "generated a video with skeleton and it stopped".

**What it was:** the run never stopped. Run `cc67d2d8` (01:37Z): the mask (SAM 3, $0.10) finished 01:40:08Z, the
driver ran 01:40:28 → 01:42:38Z, the scene, sort and prompt went on, and the HappyWan video was made at 01:50:13Z
($0.90, generation `bee6202f`); the run ended `done`. The page got it wrong: `triesView.ts tryViewsOf` let a step's
generations row (FG1 `final: false` — here the SAM 3 mask video) stand for the try while its run still went on. The
try read `done` with the mask as its video (the white silhouette on the stage and in the strip), `shownEnded` turned
true, so the live steps marked every step still to come "Stopped" (`runSteps.ts`: a row not done in an ended run), and
`useTries` settled the try and stopped reading it — the real video only showed after a reload. Every Motion control
Control whose first paid step writes a row hits it: Skeleton (the mask) and 3D previs (the clay video). Depth map,
Depth map + face and None write no step row before the video. Pose control, Describe & generate, Carousel, Krea 2 and
Qwen 2.1 tries are read from their steps, not here.

## What changed
- `src/components/blueprints/triesView.ts` `tryViewsOf`: a step's row (`final: false`) stands for the try only when its
  run is `done` (an older outline whose result row is a step's) or the run was not read, and no result row of the run
  is there. While the run is queued / running / paused the try stays `working` (polled, its live steps going on); a run
  that failed after a step's row stays failed with its own error (before, it showed the step's file as a finished try).
- The server's Studio open read (`lib/studio/openRead.ts`) uses the same function, so the first paint agrees.

## Goldens
- `tries-view:golden` 15/15, REPIN "step row alone stands in" (it pinned the bug: a running run's step row = done) →
  working while queued / running / paused, stands in once done or when the run was not read, a failed run stays
  failed, a result row still working keeps the try working.
- `studio-open:golden` 80/80, `studio-open-kept:golden` 108/108, `live-steps:golden` 24/24, `happywan:golden` 46/46,
  `wan:golden` 7/7. `studio-open-one:golden` 72/73 on main before this change too (S4, the strip page count), untouched.
