-- Phase AM — drop the Describe and Board tables (2026-10-06, Daniel: "completely remove the Describe
-- and Board features, remove them completely from live and any connection to them, they are useless").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN — APPLIED by Fable through the Management API on Daniel's word, 2026-10-06
-- evening ("lets also do this now"), after a JSON backup of both tables to archive/local/db-backups/
-- (105 describes, 11 boards); verified: both to_regclass null, describes out of the publication. The
-- describe-inputs/ R2 prefix was already empty (0 keys) — nothing to delete. Idempotent: safe to re-run.
--
-- DESTRUCTIVE, and Daniel decides when: at the time of writing public.describes holds 105 rows and
-- public.motion_boards 11 boards — after this they are gone for good. Run it AFTER the deploy that
-- removes the code (the app's last readers: History › Describes, Costs, the spend chip, /api/reconcile,
-- the cron sweep and the MCP reconcile tool); until then the tables just sit unused.
--
-- What goes (everything phase-g, phase-ag, phase-z7 and phase-z7b created on these two tables):
--   describes      — the table, its two indexes (user_id, created_at) / (provider_task_id), describes_live_idx
--                    (phase-ag), the "own describes read" policy, the grants, and its place in the
--                    supabase_realtime publication
--   motion_boards  — the table, motion_boards_user_updated_idx, the "boards are readable by their owner"
--                    policy, the grants, the rev / card_count columns (phase-z7b)
-- Neither migration created a function or a trigger; `cascade` takes the indexes, policies and grants.
-- No other table references either one. pinboard_items (phase-v) was already dropped by phase-w and
-- does not exist in the live DB — nothing to do for it.
--
-- What stays: every R2 object (originals are sacred). The Describe page's prepared inputs live under
-- the describe-inputs/ prefix — nothing reads them any more; deleting that prefix is a separate,
-- dry-run-first R2 step on Daniel's word. The Board's trims went to uploads/{user}/ (shared with the
-- Studio's uploads) and stay.
--
-- Idempotent: every statement is a no-op on a second run.

begin;

-- Realtime: take describes out of the publication first (dropping the table would also do it; this
-- keeps the step explicit and safe to re-run).
do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'describes'
  ) then
    alter publication supabase_realtime drop table public.describes;
  end if;
end $$;

drop table if exists public.describes cascade;
drop table if exists public.motion_boards cascade;

commit;

-- Verify: both return null.
--   select to_regclass('public.describes'), to_regclass('public.motion_boards');
-- and describes is out of the publication (0 rows):
--   select * from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'describes';
