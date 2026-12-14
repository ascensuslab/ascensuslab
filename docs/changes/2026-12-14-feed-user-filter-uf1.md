# UF1 · All generations: filter by user — 2026-12-14

**Asked (Bartolic, 12-14 13:54Z, project thread):** "make sure i can filter all generations by user too".

Before: the Filter had Show · Type · Character · Status; no filter for who made an output. The maker was already shown
(the tile's name tag FT1, the Lightbox's "By" row), read from the output's run (`workflow_runs.started_by`) or, for the
rows no run stands for, the row's own `generations.started_by`.

## What changed

- **Filter › Made by** (desktop popover and phone sheet), under Character, before Status: Saved's people dropdown (FL3 —
  `ui/filters InlinePick` over `lib/filters/people peopleRowsOf`): Everyone, then one person at a time; the shared
  "admin" login is not listed, as in Saved and the Library. Team mode only. The corner Filter's badge counts it. Its
  styles: `ui/filters/filters.css`, now loaded by the Feed page too, inside a `.flt` box (`.flt.ph` on the phone).
- **The match** = the same person as the tile's By tag (`starterOf`: the output's run, else the row). `filterItems`
  takes `maker` + `whoMade` (`feedItems.ts`).
- **Older pages on the server:** with a person picked, the sentinel's older pages read that person's rows only
  (`started_by = <person>`, `useJobsFeed loadOlder`), under their own cursor key `…|by:<person>` (`olderRows.ts`:
  `olderKey` / `olderCursor` — a maker's key falls back to the same key without the maker — / `olderTargetOf`). The
  first screen stays the newest 100 of everyone, filtered in the browser, as Character does. `olderOf` / `floorOf` take
  the target object.
- **Outputs with no recorded maker** (before 2026-11-05, when the team got its own logins: 3,859 of 5,682 shown rows on
  12-14; nothing after 12-01 lacks one) never match a person: they show under Everyone only.

## The SQL it needs — `supabase/2026-12-14-uf1-generations-maker.sql` (NOT applied; waits on Bartolic's word)

`generations.started_by` was only stamped by `/api/models/run`; a workflow step's rows never carried it (164 of 6,518
rows on 12-14). The file adds a BEFORE INSERT trigger that copies the run's `started_by` onto every new row (the same
account's run only; a failure never blocks the insert), an index `(user_id, started_by, created_at desc)`, and a
backfill of the 1,954 rows whose run names a maker (OP11's rule: calls of 100, rows of an account with a page open
skipped and done later). Until it is applied the first screen filters correctly, but older pages under a person find
only the rows stamped so far.

Gates: tsc 0 · lint 0 errors · feed:ui-golden 349/349 (two repins: the floor takes the target, filterItems takes the
maker; 6 new UF1 checks) · wan 7/7 · build. No paid run. Not walked logged in (cloud thread).
