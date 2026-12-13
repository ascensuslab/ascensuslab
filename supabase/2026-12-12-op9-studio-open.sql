-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable / a thread applies it on "apply". DO NOT RUN without
-- that word, and only after confirming a daily backup (PITR is off).
-- APPLIED 2026-12-12 17:21:37Z on the production project (ufjvirqpzggpmxshkssd) through the Management API, this file
-- as on main (sha256 b53caace…), on Bartolic's card tap "Apply studio_open to production" 17:20:04Z (his word 15:56Z; the
-- audit's clear 17:15Z, #371). Daily backup 2026-12-12 01:22:38Z COMPLETED confirmed first (PITR off). Checked after:
-- EXECUTE anon false · authenticated false · service_role true; STABLE, SECURITY INVOKER, search_path = public, pg_temp;
-- the stored body = this file's; scripts/studio-open-parity.mts on prod: 51/51 cases equal (626 strip tries).
-- His word for this file: Bartolic 2026-12-12 15:56Z (relayed by the audit thread), "apply both functions after my
-- read" — this one (studio_open) and shell_seed, read-only functions, nothing else in the schema.
--
-- OP9 (i), 2026-12-12: public.studio_open — the Studio's open (GET /api/studio/open, src/lib/studio/openRead.ts) in ONE
-- call. Today it is three round trips one after the other: the sessions (workflow_presets), then the open session's
-- first strip page (workflow_runs), then its tries' states (workflow_runs + generations, two reads in parallel since
-- OP9 iii). On www the three took 39-76 + 42-74 + 89-182 ms of server time at under 5 ms of database time each.
-- This answers the ROWS of all three, as the REST reads answer them (the same columns, filters, order and limits):
--   sessions  the Studio's sessions (listSessions' rowsOf), oldest first
--   open      the session the strip is read for: the kept one when listed, else the newest listed (openOf over the rows;
--             its id, earlier, cleared). The TypeScript side folds the sessions (US1 mergeUnifiedSessions), picks the
--             open one by its own rules and uses the rows below ONLY when its filter is this one; else it reads the
--             strip and the states as before (a merged first session, a kept id that was folded in)
--   strip     that session's first strip page (selectTries: id, created_at, params, inputs, started_by; 40 newest)
--   runs      id, status, error of the strip's runs (readTryViews' runs read)
--   gens      the account's generations rows of those runs (run_id ∈ the strip's ids) or that are one of them (id ∈ the
--             ids) — readTryViews' one generations read for every strip id; the TypeScript side keeps the rows of the
--             ids it reads states for (plainTryIds), exactly as it reads them today
-- No session yet (the first visit makes one — a write) → an empty list, and the TypeScript side lists as before.
-- The code calls it with a fallback: missing (PGRST202 / 42883), an error or no answer in time → the reads as before.
--
-- Read only (STABLE, no write). SECURITY INVOKER: it reads with the caller's rights — and only the service role may call
-- it (EXECUTE revoked from public, anon and authenticated): it answers for any account id it is given.
-- Idempotent (CREATE OR REPLACE; the grants as well). To take it back:
--   drop function if exists public.studio_open(uuid, text, uuid);
-- (the open then reads as before, after at most a minute per server instance).
--
-- Checks (read-only), after the apply:
--   select to_regprocedure('public.studio_open(uuid,text,uuid)');                                  -- not null
--   select has_function_privilege('anon', 'public.studio_open(uuid,text,uuid)', 'execute'),
--          has_function_privilege('authenticated', 'public.studio_open(uuid,text,uuid)', 'execute'),
--          has_function_privilege('service_role', 'public.studio_open(uuid,text,uuid)', 'execute'); -- false, false, true
--   npx tsx scripts/studio-open-parity.mts    -- every account with a session, every scope and kept id: = today's reads

create or replace function public.studio_open(p_account uuid, p_scope text, p_kept uuid)
returns json
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with sess as (
    -- rowsOf: .select(id, name, values, created_at).eq(user_id).eq(workflow_slug, studio:session)
    --   [.eq(values->>studio, scope) unless "all"] .order(created_at asc) .limit(60, "all": 120)
    select s.id, s.name, s.values, s.created_at, row_number() over (order by s.created_at asc, s.id) as n
    from (select id, name, values, created_at from public.workflow_presets
          where user_id = p_account and workflow_slug = 'studio:session'
            and (p_scope = 'all' or values->>'studio' = p_scope)
          order by created_at asc
          limit case when p_scope = 'all' then 120 else 60 end) s
  ), pick as (
    -- openOf: the kept id when listed, else the last listed
    select coalesce((select id from sess where id = p_kept), (select id from sess order by n desc limit 1)) as id
  ), open as (
    select s.id,
           coalesce(s.values->'earlier' = 'true'::jsonb, false) as earlier,
           case when jsonb_typeof(s.values->'cleared') = 'number' then (s.values->>'cleared')::numeric end as cleared
    from sess s where s.id = (select id from pick)
  ), strip as (
    -- selectTries(page "studio", before null, the open session's filter, account): .eq(params->>source, studio)
    --   .not(params->studio, is, null) .is(parent_run_id, null) .eq(user_id) [.gt(created_at, cleared)]
    --   .or(and(page.is.null, session), and(page.eq.helper, session)) .order(created_at desc) .limit(40)
    --   session = params->studio->>session.eq.<id> [or .is.null when the session is the earlier one]
    select r.id, r.created_at, r.params, r.inputs, r.started_by, r.status, r.error
    from public.workflow_runs r, open o
    where r.params->>'source' = 'studio'
      and r.params->'studio' is not null
      and r.parent_run_id is null
      and r.user_id = p_account
      and (o.cleared is null or r.created_at > to_timestamp(o.cleared / 1000.0))
      and (r.params->'studio'->>'page' is null or r.params->'studio'->>'page' = 'helper')
      and (r.params->'studio'->>'session' = o.id::text or (o.earlier and r.params->'studio'->>'session' is null))
    order by r.created_at desc
    limit 40
  ), ids as (
    select coalesce(array_agg(id), '{}'::uuid[]) as u, coalesce(array_agg(id::text), '{}'::text[]) as t from strip
  )
  select json_build_object(
    'sessions', (select coalesce(json_agg(json_build_object('id', s.id, 'name', s.name, 'values', s.values,
                   'created_at', s.created_at) order by s.n), '[]'::json) from sess s),
    'open', (select json_build_object('id', o.id, 'earlier', o.earlier, 'cleared', o.cleared) from open o),
    'strip', (select coalesce(json_agg(json_build_object('id', r.id, 'created_at', r.created_at, 'params', r.params,
                'inputs', r.inputs, 'started_by', r.started_by) order by r.created_at desc), '[]'::json) from strip r),
    'runs', (select coalesce(json_agg(json_build_object('id', r.id, 'status', r.status, 'error', r.error)
               order by r.created_at desc), '[]'::json) from strip r),
    -- readTryViews: .select(id, status, image_urls, error, run_id, final:params->workflow->final)
    --   .or(run_id.in.(ids), id.in.(ids)) .eq(user_id) — no order, as there
    'gens', (select coalesce(json_agg(json_build_object('id', g.id, 'status', g.status, 'image_urls', g.image_urls,
               'error', g.error, 'run_id', g.run_id, 'final', g.params->'workflow'->'final')), '[]'::json)
             from public.generations g
             where (g.run_id = any((select t from ids)::text[]) or g.id = any((select u from ids)::uuid[]))
               and g.user_id = p_account)
  )
$$;

comment on function public.studio_open(uuid, text, uuid) is
  'OP9 (i) 2026-12-12: the Studio''s open in one call (rows only; src/lib/studio/openRead.ts shapes them). Service role only.';

revoke all on function public.studio_open(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.studio_open(uuid, text, uuid) to service_role;

notify pgrst, 'reload schema';
