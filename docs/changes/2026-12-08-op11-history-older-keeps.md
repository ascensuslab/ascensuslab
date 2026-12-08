# 2026-12-08 · OP11 · History's Show older reads only the runs it adds

**Before.** Show older was a full read: every run's children and outputs were read again, although the runs already
read and settled cannot change (the live re-read already keeps them: historyLive `settledRunIds`).

**Change.** `load("older")`: a full read (the runs list, the bar rows, the batches, characters, Trash at the doubled page)
that passes the last read to `readWorkflowRuns`, so the settled runs keep their children and outputs and only the runs
it adds, and any still running, are asked. The mount and a Realtime (re)subscribe stay `load("full")` and read every
run's outputs again (`wantAll`); a row patched while a read is in flight still forces a full re-read (`rereadRuns`).

**Numbers** (production build, admin, 1440, after PR 276; requests per press = Supabase GETs, each with its preflight):

| Show older (rows) | requests | List wall (network) | Board | Strips |
|---|---|---|---|---|
| 240 → 480 | 9 → 7 | 1.53 s → 1.40 (1.24) | → 1.25 | → 1.39 |
| 480 → 1,273 | 20 → 16 | 2.29 → 2.26 (1.98) | → 2.69 | → 2.34 |
| 1,273 → 2,018 | 25 → 15 | 2.82 → 2.23 (1.95) | → 1.75 | → 2.31 |

The rest of each press is the runs list and the old bar rows (≈ 1.1 MB, all of params), read again each time: placed
by the audit as one same-origin read for History later.

**From PR 276 (said here as asked):** a reel-handles read that REJECTS no longer fails the whole History read; the runs
show without reel names.

**Pins.** history-ui-golden OL1-OL3: `readWorkflowRuns` on a fake client (400 runs, a third of them batches of 3): with
the last read it returns the same runs, children and every owner's outputs in order as a full read; it asks exactly the
owners of the added runs and of the running one (the settled runs' outputs kept, first); the hook's `older` / `full`
wiring. OP4 repinned to the new keepSettled expression (same rule). Planted: dropping the keep line → OL2 red;
Show older back on `load("full")` → OL3 red.
