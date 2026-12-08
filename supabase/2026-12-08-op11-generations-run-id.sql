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
--   PART 2 (backfill, run the one statement REPEATEDLY, each call its own transaction, ~2 s apart, until it reports
--   0 rows; at a moment with no run in flight). 2,209 rows carry a run id (12-08). 100 rows per call → ≈ 23 calls.
--     What each UPDATE fires (checked): the new trigger only (no other trigger, no webhook, no pg_net); Realtime
--     decodes one UPDATE event per row for the owner's open pages (useUserRowsChannel on generations: Feed, History,
--     run page, Playground, Originals) — each merges by id or schedules one debounced re-read; 100 per call keeps it
--     to one burst per page per call. The rows' other columns and params are untouched.
--   PART 3 (ON ITS OWN, outside a transaction): the index, built CONCURRENTLY (no write lock). Then read indisvalid.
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

-- ═══ PART 2 · backfill — repeat until it reports 0 rows ═══════════════════════════════════════════════════════════
-- update public.generations g
--    set run_id = g.params -> 'workflow' ->> 'runId'
--  where g.id in (
--    select id from public.generations
--     where run_id is distinct from params -> 'workflow' ->> 'runId'
--     order by id
--     limit 100);
-- (Written as a comment so a paste of the whole file into the SQL editor does not run it as one big batch.)

-- ═══ PART 3 · run ON ITS OWN ═════════════════════════════════════════════════════════════════════════════════════
-- set lock_timeout = '0';  -- CONCURRENTLY waits for running writes; it does not block them
create index concurrently if not exists generations_user_run_id_idx
  on public.generations (user_id, run_id)
  where run_id is not null;

-- ═══ Check after ═════════════════════════════════════════════════════════════════════════════════════════════════
-- 1. select indisvalid from pg_index where indexrelid = 'public.generations_user_run_id_idx'::regclass;   -- true
--    (false = a failed build: drop it concurrently and build again; `if not exists` would skip it)
-- 2. select count(*) from public.generations
--     where run_id is distinct from params -> 'workflow' ->> 'runId';                                     -- 0
-- 3. As the browser: begin; set local role authenticated; select set_config('request.jwt.claims',
--    '{"sub":"<a profile id>","role":"authenticated"}', true); explain (analyze, buffers) select id from
--    public.generations where run_id in (…40 ids…); rollback;  → Index Cond on generations_user_run_id_idx.
