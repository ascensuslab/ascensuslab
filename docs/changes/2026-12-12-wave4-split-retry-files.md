# Wave 4 · A11 — a retried Carousel split leaves no file without a row (2026-12-12)

**Found by:** the audit thread's read of e4e56fa..bcf60b2, finding 11 (LIKELY), reproduced here. The audit's scope: the
files a retry orphans, fixed going forward. No stored file is deleted (originals are sacred; CLAUDE.md).
**Brief:** `/mnt/project-files/audit-1207/wave4-1212/brief.md` part A.11.

**What was true (CM1, PR 310).** The `media` node's `split` writes each cut panel to
`uploads/<user>/grid-<run8>-<step>-<attempt>-<g>-<i>.png`, and one `generations` row per panel whose id is per (step,
grid, panel), the same on every attempt (`cutGenerationId`). On a retry (attempt 2) the panels went to new files and the
upsert moved the rows onto them. The first attempt's files were left in the bucket with no row pointing at them.

**Fix (`src/lib/workflows/nodes/media.ts`).** The panel's key drops the attempt and names the step by its full id:
`grid-<stepId>-<g>-<i>.png`, one file per (step, grid, panel). The step id is per run, key and map item and the same on
every attempt (`rows.ts stepId`; `cutGenerationId` names the rows by it). The audit's read of PR 342: a key built from
the run id's first 8 hex plus the step key let two runs of one account that share those 8 hex share files (about 1 in
100 over 10,000 split runs), and with the stored-panel check the second run would have used the first run's panels as
its slides. Before uploading, the split looks for that file (`headR2`). A retry that finds it
uses the stored panel and uploads nothing. Within one run the grids a split cuts never change, so a stored panel is
the same picture. Nothing is overwritten, and files from runs before this change stay where they are.

**Pin (red on main: 2).** `carousel-grid-golden` G (source): the split builds one panel key, without `ctx.attempt`; a
stored panel (`headR2`) is used before any `putBytesToR2`. **H** (the audit's read, behavioral: `r2Client().send` and
the grid's fetch faked): two runs sharing the first 8 hex and the step key each store their own four panels (red on
57cd2a6), and a retry of the same step puts nothing and returns the same files.

**Migration?** None. **Worker:** yes (`nodes/media.ts` runs in the Trigger.dev task, so the deploy's worker job runs).
