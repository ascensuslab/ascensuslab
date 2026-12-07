# 2026-12-07 · OP5b · The Native Export failure sweep is paused

**Why (audit NE-4; Bartolic's overnight word of 12-07 15:32Z).** `ct-native-export-failures` ran every 5 minutes (288
runs a day) to report failed Native Export runs to a CRM action (`report`) that the CRM has not shipped. Read on
Trigger.dev before the change (read-only, the runs API): its first run was 12-06 14:25Z; 306 runs to 12-07 15:50Z, every
one COMPLETED with `failed: 0, reported: 0` (no `sent`, `alerted`, `refused` or `unreachable` at all). The only failed
`ct-native-export` runs in the last 3 days (6 CRASHED, 12-05 14:04Z → 12-06 12:01Z) all finished before the sweep
existed. So the CRM never accepted a report; the brief's rule says: stop declaring the schedule.

**What changed**
- `src/trigger/ctNativeExportFailures.ts`: no `cron` on the `schedules.task`; the cron is kept as
  `CT_FAILURE_SWEEP_CRON`. Trigger.dev v4 syncs declarative schedules on deploy — docs (tasks/scheduled.mdx): "When you
  run the dev or deploy commands, declarative schedules will be synced. If you add, delete or edit the `cron` property it
  will be updated when you run these commands." The task, its logic (`nativeDispatch.ts sweepCtNativeFailures`) and its
  tests stay.
- `docs/WORKER.md`: a section for both Native Export tasks (NE-11: machines, limits, retry, env) and how to switch the
  sweep back on (put the cron back and push, or attach an imperative schedule in the dashboard without a deploy).
- `ct:golden` u7 repinned: the task declares no cron; the constant holds the 5-minute cron.

**After the deploy:** `GET /api/v1/schedules` must not list `ct-native-export-failures` (it did before:
`sched_r3eg5y984p4m9u35u3sda`, DECLARATIVE, `*/5 * * * *`).

**Migration?** None. **Env?** None.
