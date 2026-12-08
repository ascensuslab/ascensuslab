# OP11 · reader 1 — History reads its runs' outputs by `run_id` (2026-12-08)

`src/components/history/useHistoryRuns.ts`: the workflow outputs read (`WF_GEN_COLS`, the chunked `.in(…)`) filters and
selects the plain `generations.run_id` column (OP11 SQL, `supabase/2026-12-08-op11-generations-run-id.sql`, applied
12-08 ~02:37Z) instead of `params->workflow->>runId`. Same rows, same field name (`run_id`), nothing else changed.

**Same rows on real data (read-only, 12-08):** History's owners for the team account (200 newest top-level runs + their
children = 215 ids): 111 live generations by the expression, 111 by the column, 0 in one and not the other. Globally
0 rows where `run_id` differs from the expression.

**Measured** (as `authenticated` with the admin's claims, History's exact read for the 60 newest runs, twice, warm):
before Index Scan Backward on `generations_live_idx`, the whole account walked, **75 ms**; after Index Scan on
`generations_user_run_id_idx`, **4.4 ms**. A signed-in REST read with `run_id=in.(…)` answers 200 (the walk).

Walk (dev server on production data, admin, 1440 light + dark, 390): History draws its 60 rows with their outputs,
0 console errors. Goldens: `history:ui-golden` 103/103, `search:golden` 63/63, `wan:golden` 7/7.
