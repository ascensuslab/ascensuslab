# OP11 · reader 4 — an original's outputs are read by `run_id` (2026-12-08)

`src/components/originals/OriginalBox.tsx` `outputsOfRuns` (the original's Lightbox from a "used" badge, and All
generations › By original): `.in("run_id", part)` instead of `.in("params->workflow->>runId", part)`. One line.

**Same rows on real data (read-only):** every run of the team account that names an original (410 top-level + their
children = 1,358 run ids), with the read's `archived_at` / `dismissed_at` filters: 1,411 rows by the expression, 1,411
by the column, 0 differ either way.

**Measured** (as `authenticated`, admin claims, the read for the most-used original: 13 runs + children = 63 ids, the
Feed filter, newest first, limit 600): before 73.4 / 73.7 ms (generations_live_idx walk), after 1.7 / 1.6 ms (Index Scan
on generations_user_run_id_idx).

**Walk** (dev, production data, admin; 1440 light + dark, 390): All generations › By original → 539 originals → the
first one opens with its outputs; its read `run_id=in.(…)` 200. Console: a nested-button warning (`OriginalsView`'s tile
is a button holding `UsesBadge`, a button) and one 502 (`/api/trending/*` cannot run on this dev server): both the
same on main, not from this change.

Gates: tsc 0 · lint 0 errors · wan:golden 7/7 · feed-ui 326/327, the same on main · build clean.
