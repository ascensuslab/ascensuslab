# HB1 · History: the worker's heartbeat no longer re-reads the list (2026-12-14)

**Why.** Walk 7 plan 3 (`b-results/history-click-plan.md`, the helper's `b-results/history-click.md`).
- History listens to every `workflow_runs` change of the account. Each change started a live re-read 1.5 s later
  (`useHistoryRuns` `soon()`).
- 78 % of the table's UPDATEs change nothing History shows. They are the worker's heartbeat: `next_wake_at` only, from
  `recipes/runtime.ts` `live()` and a paid step's wait, about 14 per run. A team account with several members running
  jobs kept History re-reading while nothing it shows had moved.

**What.**
- `historyLive.runEventMovesNothing(raw, ev, images)` (pure). An event starts no re-read only when ALL of these hold:
  - it is an UPDATE;
  - Realtime sent it whole (no `errors`);
  - History holds the row (a run on the page, or a batch child);
  - the page has an image of that row from its last event;
  - every column the event carries is in that image and equal to it, except the bookkeeping columns
    (`RUN_EVENT_QUIET`: `next_wake_at`, `lease_until`, `lease_token`, `lease_by`, `updated_at`).
- Anything else re-reads, as before. That covers an INSERT, a row's first event, a column the image lacks (a new
  column too), and any move of status, outputs, params, cost, error, counts, started_at or finished_at.
- **The image, not the held row.** The event is compared with the SAME ROW'S LAST EVENT. History keeps derived
  fields (a reel's handle from the clip; the character from inputs, else params), so the held row cannot prove that
  inputs or params are unchanged. On prod, 36 % of last week's runs keep exactly one of inputs and params out of line.
- **An absent column is unchanged.** `workflow_runs` has replica identity default. `realtime.apply_rls` (read on
  prod) then leaves out only an unchanged out-of-line (TOAST) value, and realtime-js keeps an absent key absent. Over
  1 MB, Realtime drops every value over 64 bytes and says `Error 413` in `errors`. That event re-reads and drops the
  image.
- An INSERT seeds the image whole. Each event lays its columns over the image. The page keeps at most 200 images (the
  oldest goes first).
- `useUserRowsChannel` hands `onRow` the event's type and Realtime's errors. A new optional `onStatus` gets each
  subscribe status. History forgets the images on every (re)join or error of the channel, since events may have been
  missed while it was away. Other callers are unchanged.
- **Why it converges.** A skipped event equals the row's version before it. An event that moved something asked for
  a re-read that starts after it. So what History shows ends where it did before, with fewer reads.
- Not changed: the generations rows (laid over the held copy, else a re-read), the 10 s poll while a shown run is
  live, and the reads themselves. The runs' select literals are now exported (`RUN_COLS`, `RUN_COLS_BY`, `KID_COLS`)
  for the golden.

**How many.**
- The replay of `pg_stat_statements`' UPDATE mix on prod (since the 10-29 reset, 38,903 UPDATEs over 19 shapes) is
  golden C1. Exactly the heartbeat shapes (30,095 + 173) and the lease shapes (172 + 20) skip: 30,460 events, 78.3 %.
- Over the last 7 days, 1,223 runs at the same mix (18.3 UPDATEs and 14.3 skippable per run) come to about 17,500 of
  about 22,400 UPDATE events. A page open through a run then re-reads on its INSERT, its start, its params writes and
  its finish, not on its heartbeats.
- These are events. The 1.5 s pause already folded some of them into one re-read, so fewer re-reads are saved than
  events skipped.

**Checks.**
- `npm run history-run-event:golden` 25/25:
  - A: the rule, the image, `errors`, the held rows, the DELETE, key order, equal copies, the cap; a same-length
    array with one element changed, and a number that becomes the same digits as a string, both re-read.
  - B: the tie to the selects. RUN_COLS_BY and KID_COLS are parsed; every column they read is a table column; none
    is quiet (filters included). Each one moved alone re-reads, for a run and for a child, and so does every other
    non-quiet column. A new column re-reads when it first comes. A new column in a select breaks B1's count until it
    is looked at.
  - C: the pg_stat replay.
  - D: the wiring, and that the generations channel and the poll are unchanged.
- `history:ui-golden` 158/158, as main (159/159 right after a fresh `npm run build`, when EB6's built-page check
  runs). HB1 REPIN in EB7: the channel's call takes a fifth argument; the pass is unchanged.
- Plants: `/mnt/project-files/audit-1207/wave4-1212/plants/plants-hb1.py`, 28/28 red.

**After deploy** (held for a shared deploy, like CH4 and PG-G1). The helper's `history-click.cjs` logs Realtime
frames and each read. With a team run live during the walk, check that:
- heartbeat frames start no `/api/history/read`;
- status and finish frames still do;
- the list still ends right.
