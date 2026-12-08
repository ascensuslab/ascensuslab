# OP11 · reader 2 — the run page's "read by run id" had no caller: removed (2026-12-08)

The audit's third reader (`components/runs/useRunData.ts`, 71 ms, 5,502 rows walked for 1) was `fetchRunThumbs`, the
old Studio door's "Recent runs" thumbs. Since OP8 D5 (PR 249, 12-07 19:00Z) deleted the old Studio, nothing calls it
(`grep -rn fetchRunThumbs src scripts`: only its own definition). The run page itself (`/history/<run>`) reads its steps
by `workflow_steps.run_id`, a plain column, and never filtered generations by the params stamp. So instead of moving a
dead read to `run_id`, it goes (−28 lines). The two lines in `docs/STUDIO.md` that describe the deleted door's reads are
history of the old Studio, left as written.

Gates: tsc 0 · lint 0 errors · wan:golden 7/7 · runs:ui-golden 129/131 on this head and on main, the same two lines
(A18, B10) · build clean · walk of `/history/<run>` (dev, production data, admin) 1440 light + dark, 390: drawn, 0
console errors.
