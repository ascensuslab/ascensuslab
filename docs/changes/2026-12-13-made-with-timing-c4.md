# C4 · Server-Timing on Made with's read (2026-12-13)

**Why.** On Aria's page (b-results/character-page-plan.md), `GET /api/characters/made-with` is the last picture's wait.
It takes ~594 ms from the container, about 410 ms of that on the server, and returns 907 kB raw for 150 rows. The audit
asked for a measure first: its Server-Timing, and what the 907 kB holds by field. Then it decides on time and size.

**What.** Measure only, with the same reads and the same body. Every 200 now answers a `Server-Timing` header, through
`timedJson`, which uses lib/serverTiming.ts as S1 does. The parts are:
- `gate`: the session plus the lock check;
- `rows`: her rows;
- `runs`: their runs, two rounds;
- `sheet`: her sheet builds; runs and sheet go out together;
- `json`: the body's JSON;
- `bytes`: its size;
- `n`: the number of rows.

The error answers are unchanged.

**What the 907 kB holds** (www, Aria, 150 rows, mwbytes.mjs):
- rows 855 kB, of which `params` is 750 kB.
- Inside `params`:
  - `params.run.inputs` 287 kB
  - `params.run.sent` 286 kB
  - `params.run.estimate` 32 kB
  - `params.run.outputs` 34 kB
  - `params.workflow` 20 kB
  - `params.atlasKey` 11 kB
- Outside `params`: runs 41 kB, image_urls 29 kB, prompt 27 kB, sheetHidden 5 kB.
- So ~605 kB is what the Feed's lite read (`LITE_ROW_COLUMNS`, `params_lite`, OP8 D1) already cuts from its own lists.

**Pins.** `character-reads-golden`: E is new (4 checks: the parts, the clock before the session, every 200 through
timedJson with the same body, the header value). The D route check is REPINNED to the timed reads. 17/17. On main the
route fails 4 of them. Planted faults: 5 of 5 red.

**Gates.** tsc 0, eslint 0, wan 7/7, build clean. characters-ui 187, feed-ui 337, hardening 126, warm-routes 8,
team 314/4 (= main).
