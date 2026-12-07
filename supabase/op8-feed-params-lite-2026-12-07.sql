-- OP8 · D1 · the Feed's first read (docs/changes/2026-12-07-op8-d1-feed-lite.md).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied through the Management API on his word
-- (overnight 12-07: "u can merge and apply anything in supabase"). PITR is OFF: confirm a daily backup first.
-- APPLIED 2026-12-07 ~16:35Z on production (ufjvirqpzggpmxshkssd) by the thread "Lighten the Studio and the Feed",
-- on Bartolic's overnight word of 12-07, after a backup check (newest daily backup 2026-12-07 01:22Z COMPLETED). Checked
-- after: the function exists (stable, invoker); authenticated may execute it, anon may not; as the admin account's JWT
-- the Feed's newest-100 read answered 149 kB lite vs 585 kB whole.
-- Additive only: one function, one grant. No row, table, column or index is changed. A second run changes nothing.
--
-- What it does: a computed field `params_lite` on generations, so a PostgREST select can ask for
-- `params:params_lite` (src/lib/jobs.ts LITE_ROW_COLUMNS). It is the row's params with a model run's `run.inputs` cut to
-- aspect_ratio / ratio / duration, `run.sent` to aspect_ratio / duration, `run.estimate` to its usd, no top-level
-- `atlasKey`, and `run.lite: true`. A row without a run's inputs / sent is returned as it is. Measured on production
-- for the account's newest 100 Feed rows: params 525 kB → 89 kB (run.inputs + run.sent alone were 408 kB).
-- SECURITY INVOKER (the default): the caller's row security applies to the row before this ever sees it. STABLE, pure.
-- The deployed Feed falls back to whole params when the function is missing (useJobsFeed feedRead), so the code works
-- before and after this file.

create or replace function public.params_lite(g public.generations)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when jsonb_typeof(g.params -> 'run') = 'object'
     and (jsonb_typeof(g.params -> 'run' -> 'inputs') = 'object' or jsonb_typeof(g.params -> 'run' -> 'sent') = 'object') then
      jsonb_set(
        g.params - 'atlasKey',
        '{run}',
        ((g.params -> 'run') - 'inputs' - 'sent' - 'estimate')
        || case when jsonb_typeof(g.params -> 'run' -> 'inputs') = 'object'
             then jsonb_build_object('inputs', coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(g.params -> 'run' -> 'inputs') e where e.key in ('aspect_ratio', 'ratio', 'duration')), '{}'::jsonb))
             else '{}'::jsonb end
        || case when jsonb_typeof(g.params -> 'run' -> 'sent') = 'object'
             then jsonb_build_object('sent', coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(g.params -> 'run' -> 'sent') e where e.key in ('aspect_ratio', 'duration')), '{}'::jsonb))
             else '{}'::jsonb end
        || case when jsonb_typeof(g.params -> 'run' -> 'estimate') = 'object'
             then jsonb_build_object('estimate', jsonb_strip_nulls(jsonb_build_object('usd', g.params -> 'run' -> 'estimate' -> 'usd')))
             else '{}'::jsonb end
        || '{"lite": true}'::jsonb
      )
    else g.params
  end
$$;

revoke all on function public.params_lite(public.generations) from public;
grant execute on function public.params_lite(public.generations) to authenticated, service_role;

-- PostgREST learns the new field
notify pgrst, 'reload schema';
