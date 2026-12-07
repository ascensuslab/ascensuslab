-- OP5b · Clean outfits cannot start the same photo twice (the 12-07 audit WS-4; docs/changes/2026-12-07-op5b-clean-claim.md).
-- APPLIED 2026-12-07 16:39:12Z by the overnight OP5b thread on Bartolic's overnight word of 12-07 15:32Z (production
-- ufjvirqpzggpmxshkssd; daily backup COMPLETED 2026-12-07 01:22:45Z confirmed first; 0 live Clean runs and 0 duplicate pairs
-- re-read just before; the code was live first, squash 0ca8093). CREATE UNIQUE INDEX CONCURRENTLY sent as one single
-- statement (1.0 s; lock_timeout could not ride the same session through the Management API); pg_index.indisvalid = true,
-- indisready = true, 8 kB.
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied through the Management API on Daniel's word.
-- (Overnight 12-07: Bartolic's "u can merge and apply anything in supabase … dont ask" covers the apply.)
-- PITR is OFF on the project: confirm a daily backup younger than 24 h first. A second run changes nothing.
--
-- What it does: ONE partial unique index on workflow_runs — at most one LIVE Clean outfits run per (account, raw photo).
-- A press that read the photos before another launch inserted them now fails its insert with 23505 → the run store's
-- 409; the server re-plans without the taken photos or answers 409 « already being cleaned »
-- (src/lib/wardrobeCleanBatch.ts launchWithClaim). The batch's parent and children are ONE insert statement
-- (src/lib/workflows/store.ts createRun), so a refused insert leaves nothing behind.
-- Live = the non-terminal RUN_STATUSES of src/lib/workflows/types.ts: RUN_STATUSES minus TERMINAL_RUN (done, failed,
-- cancelled) = queued, running, paused. A finished (done) run frees its photo (its save then moves the raw to Done).
-- No row is changed; nothing is deleted. The code that answers the 23505 shipped first (deployed before this ran).
-- Undo: drop index concurrently if exists public.workflow_runs_clean_item_live_uq;
--
-- Read before (production, 12-07 ~16:10Z): 0 pairs of live runs holding the same photo; 18 clean runs in all, 0 live.
--
-- Run each statement on its own (CREATE INDEX CONCURRENTLY cannot run inside a transaction).

set lock_timeout = '3s';

create unique index concurrently if not exists workflow_runs_clean_item_live_uq
  on public.workflow_runs (user_id, ((params -> 'autoClean' ->> 'item_id')))
  where (params -> 'autoClean') is not null and status in ('queued', 'running', 'paused');

-- Check after: valid = true (an invalid index is dropped with the Undo line above and reported).
-- select c.relname, i.indisvalid, i.indisready from pg_index i join pg_class c on c.oid = i.indexrelid
--   where c.relname = 'workflow_runs_clean_item_live_uq';
