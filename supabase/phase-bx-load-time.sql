-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply" (through the Management API).
-- APPLIED on production (ufjvirqpzggpmxshkssd) 2026-11-04 ≈ 11:40Z by Fable under Daniel's "go" for LT1 (the 2026-11-04 01:18Z daily backup
-- confirmed first): the index had been created ≈ 10:55Z (concurrently, 1.4 s) and was a no-op here; `analyze`; the function item_count(workflow_runs)
-- present (stable), granted to authenticated + service_role; verified through PostgREST as a user (the runs list 22 KB, was 1 002 KB); a second run changed nothing.
-- NOT APPLIED YET. (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- phase-bx · History opens fast (LT1, 2026-11-04 — opus5-changes/2026-11-04-load-time/BRIEF.md §B;
-- docs/changes/2026-11-04-load-time-lt1.md). Daniel: "when I go to saved, and when I go to history, it takes a lot of time
-- to load … it should be instant" → "go".
--
--   1 · generations_wf_run_id_full_idx   RECORDS the index Fable created on production 2026-11-04 ≈ 10:55Z (concurrently,
--       1.4 s): a FULL expression index on params->'workflow'->>'runId'. History's run → rows lookup
--       (`.in("params->workflow->>runId", ids)` under RLS) took 3.2 s cold: the planner walked all the user's rows through
--       generations_live_idx and filtered the JSON path row by row — the PARTIAL index generations_wf_run_id_idx
--       (phase-bn) carries no statistics for the whole-table estimate (1 115 rows guessed, 35 real). The full one gives
--       the planner the expression's statistics (66 estimated) and it uses the index: 28–44 ms, cold too. The partial
--       index STAYS (the runner / the tick ask with its predicate). Then `analyze generations`.
--   2 · item_count(workflow_runs)        NEW — a PostgREST COMPUTED FIELD: a batch parent's item count (the length of its
--       `items` array), null = not a batch (a single run). History's runs list (useHistoryRuns.ts) and the ⌘K search's
--       runs (src/lib/search/server.ts) select `item_count` instead of `items` — the whole array was 961 KB of the list's
--       1 002 KB for 60 runs, and only its length was read. `language sql stable`, security invoker (the caller's RLS on
--       workflow_runs already chose the row); execute for authenticated (the browser, under RLS) and service_role (search).
--
-- ORDER: BEFORE the LT1 deploy (Fable) — the new code selects `item_count`; without the function PostgREST answers 400 and
-- History's list does not load (the hook has no fallback, by the brief).
--
-- HOW TO RUN: `create index concurrently` cannot run inside a transaction — run statement 1 ON ITS OWN, then statement 2,
-- then the block 3 (one transaction). Idempotent: a second run changes nothing (if not exists; create or replace; the
-- grants re-stated).

-- 1 · the full expression index (already on production since 2026-11-04 ≈ 10:55Z — this run is then a no-op)
create index concurrently if not exists generations_wf_run_id_full_idx
  on public.generations (((params -> 'workflow') ->> 'runId'));

-- 2 · fresh statistics for the planner
analyze public.generations;

-- 3 · the computed field (one transaction)
begin;

create or replace function public.item_count(r public.workflow_runs)
returns integer
language sql
stable
as $$
  select case when jsonb_typeof(r.items) = 'array' then jsonb_array_length(r.items) end
$$;

comment on function public.item_count(public.workflow_runs) is
  'phase-bx (LT1, 2026-11-04): a PostgREST computed field — a batch parent''s item count (the length of its items array); null = not a batch. History''s runs list and the search select it instead of items.';

-- only the signed-in browser (under RLS) and the service role call it
revoke all on function public.item_count(public.workflow_runs) from public, anon;
grant execute on function public.item_count(public.workflow_runs) to authenticated, service_role;

-- PostgREST's schema cache (the computed field reaches the API)
notify pgrst, 'reload schema';

commit;

-- Check after running (read-only):
--   select indexrelname, idx_scan from pg_stat_user_indexes
--    where indexrelname in ('generations_wf_run_id_idx', 'generations_wf_run_id_full_idx');              -- both there
--   select id, jsonb_array_length(items) as n, public.item_count(r) from public.workflow_runs r
--    where parent_run_id is null and items is not null order by created_at desc limit 3;                   -- n = item_count
--   select public.item_count(r) from public.workflow_runs r where items is null limit 1;                   -- null
--   -- through the API (a user's session): GET /rest/v1/workflow_runs?select=id,item_count&parent_run_id=is.null&limit=1
--   select has_function_privilege('anon', 'public.item_count(public.workflow_runs)', 'execute');           -- false
--
-- Rollback (the code must be reverted first — it selects item_count):
--   drop function if exists public.item_count(public.workflow_runs); notify pgrst, 'reload schema';
--   (the index stays: it is the planner's fix, independent of the code)
