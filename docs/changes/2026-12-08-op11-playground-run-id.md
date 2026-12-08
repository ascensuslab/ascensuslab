# OP11 · reader 3 — Playground › Your runs reads its outputs by `run_id` (2026-12-08)

`src/components/playground/usePlaygroundHistory.ts` `readPage`: the outputs of a page of Playground runs are read with
`.in("run_id", ids)` (the OP11 column) instead of `.in("params->workflow->>runId", ids)`. The rows are still matched to
their run by `params.workflow.runId` (equal to `run_id` by the trigger); nothing else changed.

**Same rows on real data (read-only):** the 60 newest Playground runs: 60 rows by the expression, 60 by the column,
0 differ either way. Globally 0 rows where `run_id` differs from the expression.

**Measured** (as `authenticated` with the admin's claims, the exact read for those 60 runs): before 259 ms cold / 75 ms
warm, the whole account walked; after Index Scan on `generations_user_run_id_idx`, 2.1 / 1.7 ms.

**Walk** (dev, production data, admin; 1440 light + dark, 390): 0 console errors; four `run_id=in.(…)` reads, all 200;
after "Show more" ×3 the page shows 18 runs with their pictures. Seen on the way, not changed here: the first screen of
this page shows "0 runs+" for the team account, live too. The 60 newest runs marked `source: playground` (12-07
14:19–14:26Z, the outfit prompt tests) carry no `params.model`, so `playgroundRunOf` drops them all and a full first page
draws nothing until "Show more" (19 of the 256 top-level Playground-marked runs have a model).

Gates: tsc 0 · lint 0 errors · wan:golden 7/7 · models-page 292/311 and media-ui 84/86, the same as on main · build clean.
