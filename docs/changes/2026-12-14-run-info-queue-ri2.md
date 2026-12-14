# RI2 · An engine try says when it is waiting in line for the worker (2026-12-14)

**Ask (Bartolic, 12-14 10:41Z):** after RI1, Try 44 (Motion control, HappyWan Prime 480p) listed its planned steps, but
at 1:36 every step was still a grey circle. "still doesnt show the progress after its queued, it just shows grey on all".

**Cause (run 70a7c098):** the panel was right that nothing had started. It just didn't say why. The run was made at
10:39:48Z, and the worker only took it at 10:43:36Z, a wait of 3 min 48 s. The same account had started 66 Krea 2 i2i
runs between 10:31 and 10:42, and the worker runs at most 10 of one account's runs at once (`src/trigger/workflowRun.ts`
`concurrency.perKey`). At 10:41:24Z, 9 were going and 11 were ahead of it in line. After 10:43:36Z the step rows moved
normally, from the clip at 10:43:55 to HappyWan at 10:51:08.

**Fix:** the list now has a first row for the wait.
- While the run is queued, it shows **Waiting in line** (amber, a live time counted from the press) with
  "11 of your runs ahead of it · 9 going, 10 at a time". When the line is not full it says "The worker is starting it".
- Once the worker takes the run, a wait of 30 s or more stays as a done row, **Waited in line**, with how long it took
  (Try 44: 3 min 48 s). A quicker start leaves no row.

While the run waits, `useRunSteps` re-reads the run's status each round (every 3 s), plus one read of the account's
open runs from the last 6 hours (RLS: the acting account; `workflow_runs_user_open_idx`, 0.2 ms on production). Both
reads stop as soon as the worker takes the run.

**Not changed:** the 10-at-once limit itself, the worker, the recipes, `LiveSteps.tsx`.
**Files:** `lib/studio/runSteps.ts` (`RunQueue`, `queueWords`, `queueStepOf`; `liveStepsOf` puts the wait first),
`studio/play/steps/useRunSteps.ts`, `scripts/live-steps-golden.mts` (Q, with Try 44's numbers).
**Gates:** tsc 0, eslint clean, live-steps 24/24, seedance-creative 32, studio-open 80/80, wan:golden 7/7. Not walked
with a real queued run, because that needs paid runs. **Migration?** No.
