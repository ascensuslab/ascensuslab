-- OP11 · a plain `run_id` column on generations, so the browser's reads by run id use an index under row security
-- (slice OP11 of Wave 3, docs/changes/2026-12-08-op11-run-id-sql.md; the finding: project memory rls-runid-scan-1207,
-- /mnt/project-files/audit-1207/walk-results-3.md "Run-id reads under RLS").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable / the OP11 thread through the
-- Management API on Daniel's word (Wave 3: "Start, merge each as it passes", 12-08 02:07Z) after the audit thread's
-- clear. PITR is OFF: confirm a daily backup first. Written from PRODUCTION's own catalog (read 2026-12-08 ~02:30Z):
-- generations has NO triggers (so no database webhook either; the supabase_functions schema does not exist), one
-- policy ("own generations read": user_id = (select acting_account_id())), and is published to supabase_realtime with
-- no column list. A second run changes nothing.
--
-- APPLIED 2026-12-08 on production (ufjvirqpzggpmxshkssd) by the OP11 thread ("Make reads by run id use their index")
-- through the Management API, on Bartolic's Wave 3 word (his card tap "Start, merge each as it passes", 12-08 02:07Z)
-- and the audit thread's clear of PR 257 at a4b961c. Backup confirmed first: newest daily backup 2026-12-08 01:22Z
-- COMPLETED (PITR off); 0 runs and 0 generations in flight.
--   PART 1 at 02:32:51Z, one transaction. Right after it, both rolled back as service_role: an insert with params
--     {"workflow":{"runId":"op11-test"}} returned run_id = op11-test; `set params = params` on an old row returned its
--     run id (checks 0a, 0b).
--   PART 2 next, alone: indisvalid = true, indisready = true.
--   Check 0c: realtime.subscription readable; no subscription on generations without a user_id filter (0 on
--     generations at the backfill; the one filter seen at 02:3xZ, workflow_runs user_id=eq.<team account>, is a
--     profiles id).
--   PART 3 ~02:35–02:37Z: 2,209 ids collected, 23 calls of ≤ 100, 2 s apart, live generations subscriptions re-read
--     after each call (0 every time): 2,209 filled, 0 skipped, 0 left. ANALYZE public.generations.
--   Check 2: 0 rows where run_id differs from params->'workflow'->>'runId'. Check 4 on the real table as
--     `authenticated` (admin claims), 40 ids: Index Scan using generations_user_run_id_idx, Index Cond (user_id =
--     InitPlan AND run_id = ANY …), 1.3 ms / 261 buffers (before 72.8 ms / 20,554 buffers). Check 3: REST
--     `run_id=in.(…)` answered 200 (service key; signed in, in PR 260's walk).
--
-- Why: `params->'workflow'->>'runId' in (…)` under RLS never becomes an index condition (the jsonb operators are not
-- leakproof, so they are not pushed below the policy's qual). For the admin account Studio's outputs read walks all
-- 5,502 generations and opens each row's params: 72.8 ms, 20,554 buffers for 40 rows (12-08, as `authenticated` with
-- the admin's claims, rolled back). A text column compared with `=` is leakproof: on a rolled-back temp copy of the
-- table with the same policy and the index below, the same 40 ids read as
--   Index Scan using …(user_id, run_id) · Index Cond: ((user_id = (InitPlan 1).col1) AND (run_id = ANY (…)))
-- in 1.1 ms, 66 local buffers.
--
-- What it does — no row's existing data changes, nothing is deleted:
--   PART 1 (one transaction, lock_timeout 3 s — ADD COLUMN takes a brief ACCESS EXCLUSIVE lock; a nullable column with
--   no default is a catalog change only, no table rewrite, no row is read):
--     1. generations.run_id text, nullable.
--     2. A BEFORE INSERT OR UPDATE OF params, run_id trigger keeps it equal to params->'workflow'->>'runId' on every
--        write, so no writer (ours, the worker, Adam's agent) can forget it or set it wrong. Not a stored generated
--        column: that rewrites the table under an exclusive lock and opens every row's params (saves stop on Micro).
--   PART 2 (ON ITS OWN, outside a transaction, right after PART 1): the index, built CONCURRENTLY (no write lock).
--   Then read indisvalid. Built before the backfill: new rows are indexed from the start, the backfill may take hours.
--   PART 3 (backfill, by id list, in calls of 100, ~2 s apart, no run in flight). 2,209 rows carry a run id (12-08).
--     What each UPDATE fires (checked): the new trigger only (no other trigger, no webhook, no pg_net); Realtime
--     decodes one UPDATE event per row for the owner's open pages, and the Feed's mergeRows PREPENDS a row it has not
--     loaded (old outputs would land at the top of an open Feed, without params, until a reload) while History re-reads
--     itself once per burst (audit thread's read of PR 257). So each call updates ONLY rows whose account has no live
--     postgres_changes subscription on generations right now (realtime.subscription; the app's filter is
--     user_id=eq.<account>, useUserRowsChannel). Accounts with a page open are filled on a later pass, once it is
--     closed. The publication is not touched. The rows' other columns and params are untouched.
--
-- Not changed: generations_wf_run_id_idx (the expression index) stays; the server's service-role reads use it.
-- Readers move to `.in("run_id", ids)` one pull request each, after the checks under "Check after".
--
-- Undo: `drop index concurrently if exists public.generations_user_run_id_idx;`
--       `drop trigger if exists generations_set_run_id on public.generations;`
--       `drop function if exists public.generations_set_run_id();`
--       `alter table public.generations drop column if exists run_id;` (only once no reader uses it)

-- ═══ PART 1 ═══════════════════════════════════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '3s';

alter table public.generations add column if not exists run_id text;

create or replace function public.generations_set_run_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.run_id := new.params -> 'workflow' ->> 'runId';
  return new;
end
$$;

revoke execute on function public.generations_set_run_id() from public, anon, authenticated;

drop trigger if exists generations_set_run_id on public.generations;
create trigger generations_set_run_id
  before insert or update of params, run_id on public.generations
  for each row execute function public.generations_set_run_id();

commit;

-- ═══ PART 2 · run ON ITS OWN, right after PART 1 ════════════════════════════════════════════════════════════════
create index concurrently if not exists generations_user_run_id_idx
  on public.generations (user_id, run_id)
  where run_id is not null;
-- then: select indisvalid from pg_index where indexrelid = 'public.generations_user_run_id_idx'::regclass;  -- true
-- (false = a failed build: drop it concurrently and build again; `if not exists` would skip it)

-- ═══ PART 3 · backfill (written as comments so a paste of the whole file does not run it as one batch) ═════════════
-- 3a. Collect the ids once (2,209 on 12-08):
--   select id from public.generations where (params -> 'workflow' ->> 'runId') is not null and run_id is null order by id;
-- 3b. For each 100 of them, one call, ~2 s apart (rows of an account with a live Realtime subscription on generations
--     are skipped and stay null):
--   update public.generations g
--      set run_id = g.params -> 'workflow' ->> 'runId'
--    where g.id = any ('{<100 ids>}'::uuid[])
--      and g.run_id is null
--      and (g.params -> 'workflow' ->> 'runId') is not null
--      and not exists (select 1 from realtime.subscription s, unnest(s.filters) f
--                       where s.entity = 'public.generations'::regclass
--                         and f.column_name = 'user_id' and f.value = g.user_id::text);
-- 3c. Repeat 3a + 3b later (pages closed; tonight at the latest) until 3a returns 0 ids. No reader moves before that.

-- ═══ Check after ═════════════════════════════════════════════════════════════════════════════════════════════════
-- 0a. Right after PART 1, before the index (both rolled back — a rolled-back change sends no Realtime event):
--     begin; set local role service_role; insert into public.generations (user_id, endpoint, params)
--       values ('<an account id>', 'op11-test', '{"workflow":{"runId":"op11-test"}}') returning id, run_id; rollback;
--     → run_id = op11-test. If it fails: drop the trigger at once (nothing may stand between a paid result and its row).
-- 0b. begin; set local role service_role; update public.generations set params = params where id = '<an old row with a
--     run id>' returning run_id; rollback;  → its run id.
-- 0c. Before the first 3b call: select s.entity::text, f.column_name, f.op, f.value,
--       exists (select 1 from public.profiles p where p.id::text = f.value) from realtime.subscription s, unnest(s.filters) f;
--     → true for each user_id filter; stop if a subscription on generations has no user_id filter.
-- 1. select indisvalid from pg_index where indexrelid = 'public.generations_user_run_id_idx'::regclass;   -- true
-- 2. select count(*) from public.generations
--     where run_id is distinct from params -> 'workflow' ->> 'runId';                                     -- 0
-- 3. One REST read as a signed-in user: /rest/v1/generations?select=id,run_id&run_id=in.(…) answers 200.
-- 4. As the browser: begin; set local role authenticated; select set_config('request.jwt.claims',
--    '{"sub":"<a profile id>","role":"authenticated"}', true); explain (analyze, buffers) select id from
--    public.generations where run_id in (…40 ids…); rollback;  → Index Cond on generations_user_run_id_idx.
