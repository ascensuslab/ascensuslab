-- APPLIED 2026-11-19 by Fable on Daniel's word (Management API; 19 runs → cancelled, 16 steps → cancelled; the check returns 0 rows).
-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply". DO NOT RUN without that word.
-- Ends every live run of the old engine. A run is a recipe run on Trigger.dev (src/lib/recipes/); a run with no
-- params.recipe has nothing left to run it. The minute tick ends such runs while they are queued or running
-- (src/lib/workflows/tick.ts → endOldEngineRun), and continueRun refuses a paused one in the same words; this file ends
-- them all at once, the paused ones included, so none waits in History for a continue that cannot come.
--   A run of the old engine: status queued / running / paused, params->>'recipe' null or empty, and — a batch parent —
--   no item that carries a recipe (a batch whose items are recipe runs is not touched).
--   Its steps that never sent anything (pending / ready / running, no linked generation) → cancelled. A step with a
--   linked generation is left as it is: its generation settles on its own, the provider's answer is kept.
--   The run → cancelled with "This run used the old engine, which is gone." (WORKFLOW_WORDS.oldEngine), finished_at
--   and updated_at now, next_wake_at null. Its counts keep their last value (History reads the steps).
-- Read-only check first (the select below); idempotent (a second run changes 0 rows); no row deleted, no media touched.
-- To take it back: there is no engine to resume these runs; the steps and the runs keep every other column.

-- the check: what this file ends
select r.id, r.user_id, r.status, r.workflow_slug, r.parent_run_id, r.items is not null as batch, r.created_at
from public.workflow_runs r
where r.status in ('queued', 'running', 'paused')
  and coalesce(r.params->>'recipe', '') = ''
  and not exists (
    select 1 from public.workflow_runs k
    where k.parent_run_id = r.id and coalesce(k.params->>'recipe', '') <> ''
  )
order by r.created_at;

begin;

create temporary table old_engine_runs on commit drop as
select r.id
from public.workflow_runs r
where r.status in ('queued', 'running', 'paused')
  and coalesce(r.params->>'recipe', '') = ''
  and not exists (
    select 1 from public.workflow_runs k
    where k.parent_run_id = r.id and coalesce(k.params->>'recipe', '') <> ''
  );

update public.workflow_steps s
set status = 'cancelled',
    finished_at = now(),
    claimed_until = null,
    updated_at = now()
where s.run_id in (select id from old_engine_runs)
  and s.status in ('pending', 'ready', 'running')
  and s.generation_id is null
  and s.generation_ids is null;

update public.workflow_runs r
set status = 'cancelled',
    error = 'This run used the old engine, which is gone.',
    next_wake_at = null,
    finished_at = now(),
    updated_at = now()
where r.id in (select id from old_engine_runs)
  and r.status in ('queued', 'running', 'paused');

commit;
