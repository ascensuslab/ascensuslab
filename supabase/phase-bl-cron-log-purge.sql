-- Phase BL — THE CRON LOG PURGE (2026-10-24, scaling audit P1 — opus5-changes/2026-10-24-scaling/SUMMARY.md, d-data/NOTES.md §2b).
-- pg_cron logs one row a minute for the workflows tick into cron.job_run_details and never purges it: 25,999 rows, 68 MB
-- since 2026-10-06 (about 3.7 MB a day). Nothing in the app reads it (only a comment in phase-ao names it, for a manual check).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"; given 2026-10-24: "gogogogog do"). Not applied by an agent. Idempotent: a second run truncates
-- an already-small log and replaces the job by name.
--
-- What it does: empties the log (the tick's history is lost; net._http_response keeps its own 6 h of answers), then a
-- daily job at 03:20 UTC keeps two days of it.

truncate cron.job_run_details;

select cron.schedule('purge-cron-log', '20 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);

-- Check: select jobname, schedule, active from cron.job order by jobname;
--        select pg_size_pretty(pg_total_relation_size('cron.job_run_details'));
