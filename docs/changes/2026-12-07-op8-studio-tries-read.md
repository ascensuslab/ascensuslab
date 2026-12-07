# OP8 · The Studio's outputs read carries no whole params (2026-12-07, overnight)

Found in the night's request measure of the Studio's opening chain (not one of the audit's 13 major findings). On the Studio's visible opening chain (helper, live 5f706cb) the outputs read
(`components/blueprints/useTries.ts` readTries) took 579 ms and 80.9 kB on the wire for 40 rows: it selected the
generations' whole `params` but uses only `params.workflow.runId` and `.final`. Now the run's rows select
`run_id:params->workflow->>runId, final:params->workflow->final`, and the by-id read drops `params` (it never read
it). The mapping moved to a pure `tryViewsOf` (`components/blueprints/triesView.ts`); TryView is unchanged. The strip
read (`selectTries`) is left as it is: `params->studio` is most of its params (helper: 101.7 → 90.8 kB, not worth it).

**Checked:** `npm run tries-view:golden` 11/11 (step row with and without a result row, either order; final true / null /
absent / false; own rows; failed, cancelled and running runs; a failed row's error; a row without a url; no whole
`params` in the selects). Production data (service key, the newest 40 Studio runs): the old and the new reads give the
same TryView map row for row; body 331.5 → 11.7 kB (helper: 285.4 kB / 79.8 kB wire → 11.7 / 2.3 kB, ≈ 500 → 270 ms).
wan:golden 7/7; no other golden reads these files. tsc 0, lint 0, build clean. **Walk** (local production build,
admin): the read 278.7 kB (live) → 11.4 kB; the strip and Output show the same 42 pictures as live, a strip try opens
(Try 40 → Try 38); 1440 light, dark, 390: 0 console errors. Nothing pressed.
