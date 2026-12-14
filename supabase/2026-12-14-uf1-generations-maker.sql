-- UF1 · every output row carries its maker, so All generations can read one person's outputs on the server
-- (slice UF1, docs/changes/2026-12-14-feed-user-filter-uf1.md; the owner, 2026-12-14: "make sure i can filter all
-- generations by user too").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied through the Management API on Bartolic's word
-- for this file. PITR is OFF: confirm a daily backup first. Written from PRODUCTION's own catalog (read 2026-12-14
-- ~14:10Z): generations has ONE trigger (generations_set_run_id, BEFORE INSERT OR UPDATE OF params, run_id — OP11), one
-- read policy (user_id = (select acting_account_id())), and is published to supabase_realtime with no column list.
-- A second run changes nothing.
--
-- APPLIED 2026-12-14 on production (ufjvirqpzggpmxshkssd) through the Management API, on Bartolic's card tap "Merge and
-- apply the SQL" (14:22:40Z). Backup confirmed first: newest daily backup 2026-12-14 01:22Z COMPLETED (PITR off); 0
-- generations in flight.
--   PART 1 at 14:23:04Z, one transaction. Check 0a right after (one transaction, never committed — 0 rows kept): a row
--     naming a run of the account → started_by = the run's (9834611f…); a non-uuid run id → null, inserted; a given
--     started_by → kept; the same run id under another account → null; no run → null.
--   PART 2 at 14:23:31Z, alone: indisvalid = true, indisready = true.
--   PART 3 14:24–14:25Z: 1,959 ids (5 more than at writing: rows made before the trigger), 20 calls of ≤ 100, 2 s apart;
--     0 live postgres_changes subscriptions on generations at every call: 1,959 filled, 0 skipped. 3a → 0 ids.
--     ANALYZE public.generations. 2,123 of 6,525 rows now carry started_by (the rest: made before 2026-11-05, or no run).
--   Check 2: 0 rows where started_by differs from its run's. Check 3 as `authenticated` (admin claims), one person's
--     older page: Index Scan using generations_user_started_by_idx, Index Cond (user_id, started_by, created_at), 1.1 ms /
--     200 buffers (before: 8.6 ms / 5,733 buffers, the account's rows walked).
--
-- Why: who made an output lives on its RUN (workflow_runs.started_by, stamped since 2026-11-05 — team accounts); the
-- generations a workflow step writes never got it (generations.started_by is stamped only by /api/models/run, e.g. a
-- Studio carousel's slides, a Playground run). 14-12: 164 of 6,518 rows carry it; 1,954 more have a run that names its
-- maker. The Feed's older pages for one person read `started_by = <person>` (useJobsFeed loadOlder), so the column must
-- be on every row, and an index makes that read a direct seek (today: 8.6 ms, 5,733 buffers — it walks the account's
-- 5,684 rows for a person with none stamped; as `authenticated` with the admin's claims, rolled back).
--
-- What it does — no row's other data changes, nothing is deleted:
--   PART 1 (one transaction, lock_timeout 3 s): a BEFORE INSERT trigger fills started_by from the row's run (the same
--     account's run only) when the writer gave none. Named so it fires AFTER generations_set_run_id (same timing →
--     name order), and it reads params' run id itself anyway. A failure inside it never blocks the insert (a paid
--     result's row must always land): the row keeps started_by null.
--   PART 2 (ON ITS OWN, outside a transaction): the index, built CONCURRENTLY (no write lock).
--   PART 3 (the backfill, by id list, in calls of 100, ~2 s apart): OP11's rule — each UPDATE sends one Realtime event
--     to the account's open pages, so a call skips rows of an account with a live postgres_changes subscription on
--     generations right now; repeat later (pages closed; tonight at the latest) until 3a returns 0 ids.
--   Rows made before 2026-11-05 (the team's own logins) have no maker anywhere: they stay null and show in All
--   generations only with no person picked.
--
-- Undo: `drop index concurrently if exists public.generations_user_started_by_idx;`
--       `drop trigger if exists generations_set_started_by on public.generations;`
--       `drop function if exists public.generations_set_started_by();`
--       (the backfilled values are correct copies of the run's own; leave them)

-- ═══ PART 1 ═══════════════════════════════════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '3s';

create or replace function public.generations_set_started_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rid text := coalesce(new.run_id, new.params -> 'workflow' ->> 'runId');
begin
  if new.started_by is null and rid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select r.started_by into new.started_by
      from public.workflow_runs r
     where r.id = rid::uuid and r.user_id = new.user_id;
  end if;
  return new;
exception when others then
  return new;
end
$$;

revoke execute on function public.generations_set_started_by() from public, anon, authenticated;

drop trigger if exists generations_set_started_by on public.generations;
create trigger generations_set_started_by
  before insert on public.generations
  for each row execute function public.generations_set_started_by();

commit;

-- ═══ PART 2 · run ON ITS OWN, right after PART 1 ════════════════════════════════════════════════════════════════
create index concurrently if not exists generations_user_started_by_idx
  on public.generations (user_id, started_by, created_at desc)
  where started_by is not null;
-- then: select indisvalid from pg_index where indexrelid = 'public.generations_user_started_by_idx'::regclass;  -- true
-- (false = a failed build: drop it concurrently and build again; `if not exists` would skip it)

-- ═══ PART 3 · backfill (written as comments so a paste of the whole file does not run it as one batch) ═════════════
-- 3a. Collect the ids (1,954 on 12-14):
--   select g.id from public.generations g
--     join public.workflow_runs r on r.id::text = g.run_id and r.user_id = g.user_id
--    where g.started_by is null and r.started_by is not null
--    order by g.id;
-- 3b. For each 100 of them, one call, ~2 s apart (rows of an account with a live Realtime subscription on generations
--     are skipped and stay null):
--   update public.generations g
--      set started_by = r.started_by
--     from public.workflow_runs r
--    where g.id = any ('{<100 ids>}'::uuid[])
--      and g.started_by is null
--      and r.id::text = g.run_id and r.user_id = g.user_id and r.started_by is not null
--      and not exists (select 1 from realtime.subscription s, unnest(s.filters) f
--                       where s.entity = 'public.generations'::regclass
--                         and f.column_name = 'user_id' and f.value = g.user_id::text);
-- 3c. Repeat 3a + 3b until 3a returns 0 ids. ANALYZE public.generations after.

-- ═══ Check after ═════════════════════════════════════════════════════════════════════════════════════════════════
-- 0a. Right after PART 1 (rolled back — a rolled-back change sends no Realtime event): as service_role, insert a row
--     with params {"workflow":{"runId":"<a run of that account with started_by>"}} → returning run_id, started_by =
--     the run's; the same with a non-uuid run id ('uf1-test') → started_by null, the insert succeeds; with started_by
--     given → kept. If any insert fails: drop the trigger at once.
-- 1. select indisvalid from pg_index where indexrelid = 'public.generations_user_started_by_idx'::regclass;   -- true
-- 2. select count(*) from public.generations g join public.workflow_runs r on r.id::text = g.run_id
--     where g.started_by is distinct from r.started_by and r.started_by is not null;                         -- 0
-- 3. As the browser: begin; set local role authenticated; select set_config('request.jwt.claims',
--    '{"sub":"<a profile id>","role":"authenticated"}', true); explain (analyze, buffers) select id from
--    public.generations where archived_at is null and dismissed_at is null and trashed_at is null
--    and status not in ('failed','error','cancelled') and started_by = '<a person>' and created_at <= now()
--    order by created_at desc, id desc limit 100; rollback;  → Index Cond on generations_user_started_by_idx.
