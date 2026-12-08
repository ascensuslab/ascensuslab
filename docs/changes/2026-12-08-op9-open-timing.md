# 2026-12-08 · OP9 · Server-Timing on the Studio's open read

**Why.** After A2 (PR 263) the walk (`audit-1207/wave3/walks/results-263.md`) found `/api/studio/open` is the longest
wait left on the open: 95 kB, 589–861 ms (median 665) in the test, while main's plain sessions GET already took 447 ms
there. So most of it is the trip and the sign-in gate, not the reads. Before changing anything, measure.

**Now.** The route answers `Server-Timing: gate;dur=…, sessions;dur=…, strip;dur=…, states;dur=…` (ms): `gate` = the
sign-in and account check (`requireActiveUser`), then each read of `readStudioOpen`. A part not reached is left out. It
holds only durations, no data. Pure `serverTimingOf`; `readStudioOpen` takes an optional timings record and clock.

**Files:** `src/lib/studio/openRead.ts`, `src/app/api/studio/open/route.ts`, `scripts/studio-open-golden.mts` (+2: the laps
with a fake clock, the header's text; the wiring pin follows).

**Gates:** tsc 0 · lint 0 errors · studio-open 32/32 · build clean.

**Numbers:** none of its own; the next walk reads the header.
