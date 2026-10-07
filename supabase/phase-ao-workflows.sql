-- Phase AO — Workflows (2026-10-07, docs/WORKFLOWS.md). Daniel: "generalize the workflows … a workflow tab …
-- our current setups can just be turned into workflows … save them and reuse them"; "Bulk is just running that
-- specific workflow multiple times with different inputs … we don't need a specific Bulk section".
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. This file only ADDS: four tables, two indexes on generations, two extensions, one cron job. Nothing is
-- dropped or rewritten; a second run changes nothing.
--
-- What it makes
--   workflows          saved definitions (the agent's / the editor's); user_id null = a seeded built-in (v1 seeds
--                      none — the four built-ins live in code, src/lib/workflows/builtins/*.json)
--   workflow_presets   a workflow (or `builtin:<slug>`) + saved input values (+ a character)
--   workflow_runs      one run = one set of inputs (or a batch PARENT with `items` + one CHILD run per item); the
--                      definition SNAPSHOT (a later edit never changes a run); the lease the runner takes; the
--                      scheduler's one index (next_wake_at); `stop_after` = "see the prompts first" (status paused)
--   workflow_steps     one row per step of a run (deterministic ids: uuidFrom("wf-step", run_id, key, map_index));
--                      the claim; the linked generations row(s); what the step itself spent (an LLM call — the
--                      MCP guard adds it to the daily cap: the gap the MCP has had since day one)
--   generations        two missing indexes the settle hook and the tick need
--   pg_cron + pg_net   a minute tick → POST https://www.realstagram.ai/api/workflows/tick with a bearer read from
--                      Vault, so a run advances with no browser tab open (the Bulk flaw, gone)
--
-- BEFORE the cron block does anything, create the Vault secret ONCE in the editor (never in this file):
--   select vault.create_secret('<a long random string>', 'workflows_tick_secret');
-- and give Fable the word to put the SAME value in Vercel as WORKFLOWS_TICK_SECRET. The cron block checks the
-- secret exists and otherwise prints a notice and schedules nothing — re-run this file after creating it.
--
-- Reads: select-own RLS (a built-in row, user_id null, is readable by everyone); writes: the service role only.
-- Same grant gotcha as the other raw-SQL tables (phase-ak): explicit grants. updated_at is set by the service
-- writes (no trigger). Realtime: runs + steps join the publication (the run view follows a run live).

begin;

-- ── workflows ─────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.workflows (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users (id) on delete cascade,
  slug         text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  name         text not null check (char_length(name) between 1 and 80),
  version      int  not null default 1 check (version >= 1),
  definition   jsonb not null,
  created_by   text not null default 'user' check (created_by in ('user', 'agent', 'system')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  archived_at  timestamptz
);
create unique index if not exists workflows_user_slug_live_idx on public.workflows (user_id, slug) where archived_at is null;
create index if not exists workflows_user_live_idx on public.workflows (user_id, updated_at desc) where archived_at is null;

alter table public.workflows enable row level security;
drop policy if exists "own or built-in workflows read" on public.workflows;
create policy "own or built-in workflows read" on public.workflows for select using (user_id is null or auth.uid() = user_id);
revoke all on public.workflows from anon, authenticated;
grant select on public.workflows to authenticated;
grant all on public.workflows to service_role;
comment on table public.workflows is 'Workflow definitions (phase-ao): a list of steps with declared inputs; user_id null = a seeded built-in.';

-- ── workflow_presets ──────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.workflow_presets (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  workflow_id    uuid references public.workflows (id) on delete cascade,
  workflow_slug  text,
  name           text not null check (char_length(name) between 1 and 80),
  values         jsonb not null default '{}'::jsonb,
  character_id   uuid references public.characters (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint workflow_presets_target check ((workflow_id is not null) <> (workflow_slug is not null))
);
create index if not exists workflow_presets_user_idx on public.workflow_presets (user_id, updated_at desc);

alter table public.workflow_presets enable row level security;
drop policy if exists "own workflow presets read" on public.workflow_presets;
create policy "own workflow presets read" on public.workflow_presets for select using (auth.uid() = user_id);
revoke all on public.workflow_presets from anon, authenticated;
grant select on public.workflow_presets to authenticated;
grant all on public.workflow_presets to service_role;
comment on table public.workflow_presets is 'A workflow (workflow_id) or a built-in (workflow_slug = builtin:<slug>) + saved input values (phase-ao).';

-- ── workflow_runs ─────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.workflow_runs (
  id                uuid primary key,
  user_id           uuid not null references auth.users (id) on delete cascade,
  workflow_id       uuid references public.workflows (id) on delete set null,
  workflow_slug     text,
  workflow_version  int not null default 1,
  definition        jsonb not null,
  preset_id         uuid references public.workflow_presets (id) on delete set null,
  parent_run_id     uuid references public.workflow_runs (id) on delete cascade,
  item_index        int,
  inputs            jsonb not null default '{}'::jsonb,
  items             jsonb,
  concurrency       int  not null default 2 check (concurrency between 1 and 8),
  status            text not null default 'queued'
                    check (status in ('queued', 'running', 'paused', 'done', 'failed', 'cancelled')),
  outputs           jsonb,
  error             text,
  cost              jsonb not null default '{"estimatedUsd": 0, "llmUsd": 0, "paidUsd": 0}'::jsonb,
  counts            jsonb not null default '{}'::jsonb,
  params            jsonb not null default '{}'::jsonb,
  stop_after        text,
  lease_until       timestamptz,
  lease_token       text,
  lease_by          text,
  next_wake_at      timestamptz,
  created_at        timestamptz not null default now(),
  started_at        timestamptz,
  finished_at       timestamptz,
  updated_at        timestamptz not null default now()
);
create index if not exists workflow_runs_user_idx on public.workflow_runs (user_id, created_at desc);
create index if not exists workflow_runs_parent_idx on public.workflow_runs (parent_run_id, item_index) where parent_run_id is not null;
create index if not exists workflow_runs_due_idx on public.workflow_runs (next_wake_at)
  where next_wake_at is not null and status in ('queued', 'running');

alter table public.workflow_runs enable row level security;
drop policy if exists "own workflow runs read" on public.workflow_runs;
create policy "own workflow runs read" on public.workflow_runs for select using (auth.uid() = user_id);
revoke all on public.workflow_runs from anon, authenticated;
grant select on public.workflow_runs to authenticated;
grant all on public.workflow_runs to service_role;
comment on table public.workflow_runs is 'A run of a workflow on one set of inputs, or a batch parent (items) with one child run per item (phase-ao).';
comment on column public.workflow_runs.definition is 'The definition as validated at creation (sub-workflows expanded) — the snapshot a run executes.';
comment on column public.workflow_runs.next_wake_at is 'The scheduler''s index: the tick advances runs whose next_wake_at <= now() and whose lease is free.';
comment on column public.workflow_runs.stop_after is 'A step key: the run pauses (status paused) once that step is done; continue_run clears it.';

-- ── workflow_steps ────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.workflow_steps (
  id              uuid primary key,
  run_id          uuid not null references public.workflow_runs (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  key             text not null,
  kind            text not null,
  map_index       int,
  status          text not null default 'pending'
                  check (status in ('pending', 'ready', 'running', 'done', 'failed', 'skipped', 'cancelled')),
  attempt         int  not null default 0,
  inputs          jsonb,
  outputs         jsonb,
  generation_id   uuid,
  generation_ids  uuid[],
  usd             numeric not null default 0 check (usd >= 0),
  via_token       text,
  error           text,
  claimed_until   timestamptz,
  claimed_by      text,
  started_at      timestamptz,
  finished_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index if not exists workflow_steps_run_key_idx on public.workflow_steps (run_id, key, coalesce(map_index, -1));
create index if not exists workflow_steps_gen_idx on public.workflow_steps (generation_id) where generation_id is not null;
create index if not exists workflow_steps_gens_idx on public.workflow_steps using gin (generation_ids) where generation_ids is not null;
create index if not exists workflow_steps_spend_idx on public.workflow_steps (user_id, via_token, created_at)
  where via_token is not null and generation_id is null;

alter table public.workflow_steps enable row level security;
drop policy if exists "own workflow steps read" on public.workflow_steps;
create policy "own workflow steps read" on public.workflow_steps for select using (auth.uid() = user_id);
revoke all on public.workflow_steps from anon, authenticated;
grant select on public.workflow_steps to authenticated;
grant all on public.workflow_steps to service_role;
comment on table public.workflow_steps is 'One row per step of a run (deterministic ids); the claim, the linked generations row(s), the step''s own spend (phase-ao).';
comment on column public.workflow_steps.usd is 'What the step itself spent (an LLM call, app money). A paid step keeps 0 — its generations row carries the money.';

-- ── generations: the two indexes the hooks need ───────────────────────────────────────────────────────────
create index if not exists generations_provider_job_idx on public.generations (provider_job_id) where provider_job_id is not null;
create index if not exists generations_workflow_run_idx on public.generations ((params -> 'workflow' ->> 'runId')) where params ? 'workflow';

-- ── realtime: the run view follows runs + steps live ──────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'workflow_runs') then
    alter publication supabase_realtime add table public.workflow_runs;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'workflow_steps') then
    alter publication supabase_realtime add table public.workflow_steps;
  end if;
end $$;

commit;

-- ── the minute tick (pg_cron 1.6 + pg_net 0.20, both available on the project, enabled here) ─────────────
-- Runs as the postgres role; reads the bearer from Vault at every call (never stored in the job's command).
-- The request may take up to 150 s (the route's maxDuration is 300; a tick with nothing due answers in a second;
-- the lease keeps two overlapping ticks from touching the same run).
-- Scheduled only when the Vault secret exists (see the header); re-run this file after creating it.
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

-- Check:
--   select table_name from information_schema.tables where table_schema = 'public' and table_name like 'workflow%' order by 1;
--   select indexname from pg_indexes where tablename = 'generations' and indexname like 'generations_%';
--   select jobid, jobname, schedule, active from cron.job where jobname = 'workflows-tick';
--   select status, return_message, start_time from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'workflows-tick') order by start_time desc limit 5;
--   select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename like 'workflow%';
