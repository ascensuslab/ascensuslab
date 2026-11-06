-- FOR DANIEL TO REVIEW AND RUN — phase-ce (2026-11-06): the account's event log — who did what, when (WD1 part 6).
-- APPLIED 2026-11-06 10:44Z on the production project (ufjvirqpzggpmxshkssd) by Fable (the features session) on Daniel's "apply" (2026-11-06, given in that session for this program's SQL); the daily backup of 2026-11-06 01:18Z confirmed first; the verify queries below answered as expected.
-- NOT APPLIED YET: Fable applies it on Daniel's "apply", on the production project (ufjvirqpzggpmxshkssd), after confirming a
-- daily backup (PITR is off). The APPLIED line goes above this one.
-- Idempotent: safe to run twice (create if not exists). Rollback: supabase/phase-ce-account-events-rollback.sql.
--
-- Daniel, 2026-11-06: "this should be for anything really — like when someone generates content or marks content done" ·
-- "we just need a log on everything in the settings visible to all" (docs/changes/2026-11-06-who-did-it-wd1.md; docs/TEAM.md
-- "Who did it (WD1)"; docs/SETTINGS.md "Activity (WD1)").
-- One row per WRITE a person makes: the ACCOUNT it was for (account_id), the PERSON (actor_id — no foreign key: a person's login
-- may go while what they did stays signed, phase-by's idiom), when (at), from where (source: 'app' — a session route,
-- 'mcp' — a connector's tool call, 'worker' — reserved, nothing writes it yet), what (action: "POST /api/wardrobe" with ids as
-- :id, or the tool's name "generate_video"), the ids it named (target_ids, ≤ 16) and the outcome (status — the MCP's 200 / 400 /
-- 500; NULL for the app: its rows are written by the session gate BEFORE the handler runs — the attempts, the outcome not
-- recorded). NEVER a body, a URL, a name, a prompt or a key — ids only (src/lib/accountEvents.ts).
-- Written by the service role only: src/lib/apiRoute.ts requireUser (the app's one choke point — the middleware hands it the
-- request's method + path) and src/lib/mcp/server.ts buildServer (the MCP's one choke point — every tool not declared
-- read-only). Read by the service role: GET /api/account/events (Settings › Activity — every member of the account sees it).
-- RLS on, NO policies (the browser never reads or writes it) — phase-cb's idiom. No backfill: nothing before this file is known.
-- The code tolerates the table missing: one server warning per process, nothing recorded, the Activity box reads "Nothing yet."

begin;

create table if not exists public.account_events (
  id          bigint generated always as identity primary key,
  account_id  uuid not null,
  actor_id    uuid,
  at          timestamptz not null default now(),
  source      text not null check (source in ('app', 'mcp', 'worker')),
  action      text not null,
  target_ids  uuid[] not null default '{}',
  status      int
);

-- the Activity box's read: the account's rows, newest first (at, then id)
create index if not exists account_events_account_at_idx on public.account_events (account_id, at desc, id desc);

alter table public.account_events enable row level security;
-- no policies on purpose: the service role writes and reads; nobody else touches it.

revoke all on public.account_events from anon, authenticated;
grant select, insert on public.account_events to service_role;

comment on table public.account_events is
  'phase-ce (WD1, 2026-11-06): the account''s event log — one row per write a person makes (app: the session gate, the attempts; mcp: every non-read tool call). Ids only — never a body, a URL, a name, a prompt or a key. Service role only.';

-- PostgREST's schema cache (the new table reaches the API)
notify pgrst, 'reload schema';

commit;

-- Check after running (read-only):
--   select count(*) from public.account_events;                                              -- 0 (then it grows)
--   select relrowsecurity from pg_class where oid = 'public.account_events'::regclass;        -- true
--   select count(*) from pg_policies where schemaname = 'public' and tablename = 'account_events';   -- 0
--   select indexname from pg_indexes where tablename = 'account_events';                      -- the pkey + account_events_account_at_idx
--   later: select at, actor_id, source, action, status from public.account_events where account_id = '<account>' order by at desc limit 50;
