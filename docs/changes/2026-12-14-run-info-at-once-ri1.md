# RI1 · An engine try's info panel shows its steps from the first second (2026-12-14)

**Ask (Bartolic, 12-14 07:07Z):** Try 39 (Motion control, Katzu) had been generating for 1:09, and the panel under
"Engine · character" still showed only grey loading bars. "The info should display what's happening right now."

**Cause:** the Studio shows the try as soon as Generate is pressed, before the request has saved the run. The panel's
first read (`steps/useRunSteps.ts`) found no run and returned without setting up another read. The bars then stayed
until the try ended, or until the person switched to another try and back. The run itself was fine: run 195faad5 had
its step rows from 07:05:48Z and was moving through them.

**Fix:** a read that finds no run yet tries again every second. Once the run is saved, the planned steps are listed at
once (as "waiting"), and every 3 s each one fills in as its row moves (the existing LS2 behaviour). This applies to
Motion control and Seedance creative, the two engines that use this list.

**Unchanged:** the step list and its shape (`LiveSteps.tsx`, `lib/studio/liveSteps.ts`, `lib/studio/runSteps.ts`), the
recipe, the worker.

**Files:** `src/components/studio/play/steps/useRunSteps.ts`.
**Gates:** tsc 0, eslint clean, `live-steps:golden` 18/18, `wan:golden` 7/7. Not walked with a live run, because that
would need a paid Generate. **Migration?** No.
