-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- (PITR is OFF on the project: confirm a backup in the dashboard first.)
-- switch-2026-10 · 03-rollback · the pg_cron tick back on the old app host (SW1, 2026-10-30 — docs/BRAND.md
-- "Switching in place").
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never runs a host switch.
--
-- What it does: the reverse of 03-tick-url.sql — phase-ao's tick block again, byte for byte, with the OLD URL
--   https://www.realstagram.ai/api/workflows/tick
-- for when Phase 1 is rolled back (the previous deployment promoted, www.ascensuslab.com no longer the app). The job is
-- unscheduled and scheduled again under the same name; its secret (Vault workflows_tick_secret) is unchanged.
-- Idempotent: a second run leaves the same single job. Nothing else is touched.
begin;

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'workflows_tick_secret') then
    raise notice 'workflows-tick NOT scheduled: create the Vault secret workflows_tick_secret first, then re-run this file';
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'workflows-tick') then
    perform cron.unschedule('workflows-tick');
  end if;
  perform cron.schedule(
    'workflows-tick',
    '* * * * *',
    $cron$
      select net.http_post(
        url := 'https://www.realstagram.ai/api/workflows/tick',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'workflows_tick_secret' limit 1)
        ),
        body := '{"source": "cron"}'::jsonb,
        timeout_milliseconds := 150000
      );
    $cron$
  );
  raise notice 'workflows-tick scheduled (every minute)';
end $$;

commit;

-- Check:
--   select jobid, jobname, schedule, active, command like '%https://www.realstagram.ai/api/workflows/tick%' as on_this_url from cron.job where jobname = 'workflows-tick';
--   select count(*) from cron.job where jobname = 'workflows-tick';   -- 1
--   select status, return_message, start_time from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'workflows-tick') order by start_time desc limit 5;
--   select id, status_code, created from net._http_response order by created desc limit 5;   -- 200s within a minute
