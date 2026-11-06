-- ROLLBACK for phase-ce-account-events.sql (2026-11-06, WD1). FOR DANIEL TO REVIEW AND RUN — ONLY to undo phase-ce.
-- NOT APPLIED. (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- Drops the account's event log — EVERY recorded event is lost (who did what, when). No other table, row or file is touched.
-- The code tolerates the table's absence (src/lib/accountEvents.ts: the writes warn once per process and record nothing;
-- GET /api/account/events answers { events: [] } — Settings › Activity reads "Nothing yet."). Idempotent.

begin;
drop table if exists public.account_events;
notify pgrst, 'reload schema';
commit;
