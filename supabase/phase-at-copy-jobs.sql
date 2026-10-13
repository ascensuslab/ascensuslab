-- Phase AT — batch copy of trending media in the background (2026-10-12, Hairline E2; docs/HAIRLINE_PLAN.md E2).
-- copy_trending_media runs minutes per profile with no batch: with up to 50 items it now answers at once with a job
-- id, the copies run behind (the same chunked copy, src/lib/trending/copy.ts — originals byte for byte, a file
-- already copied is reused) and get_copy_job(id) reports progress. One row = one batch, a run-like record: a lease
-- (one copier at a time), progress per item, a due time for the net that resumes a batch whose server stopped.
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. This file only ADDS one table; nothing is dropped or rewritten; a second run changes nothing.
--
--   items        what was asked, in order: [{ id, media: "all" | [n…] }] (≤ 50)
--   results      one entry per item finished: { index, id, ok, files: [{ index, url, kind, … }] | error }
--   status       queued → running → done (every item tried; failed items say why in results) | cancelled
--   lease_token / claimed_until   the copier holding it (a lease that ran out = anyone may take it over)
--   next_wake_at when the net should look at it (null = finished)
-- Reads: select-own RLS; writes: the service role only.

begin;

create table if not exists public.copy_jobs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  status        text not null default 'queued' check (status in ('queued', 'running', 'done', 'cancelled')),
  items         jsonb not null,
  results       jsonb not null default '[]'::jsonb,
  total         int not null check (total between 1 and 50),
  done_count    int not null default 0,
  failed_count  int not null default 0,
  files_count   int not null default 0,
  lease_token   text,
  claimed_until timestamptz,
  next_wake_at  timestamptz default now(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  finished_at   timestamptz
);
create index if not exists copy_jobs_user_idx on public.copy_jobs (user_id, created_at desc);
create index if not exists copy_jobs_due_idx on public.copy_jobs (next_wake_at) where status in ('queued', 'running');

alter table public.copy_jobs enable row level security;
drop policy if exists "own copy jobs read" on public.copy_jobs;
create policy "own copy jobs read" on public.copy_jobs for select using (auth.uid() = user_id);

grant select on public.copy_jobs to authenticated;
grant all    on public.copy_jobs to service_role;

comment on table public.copy_jobs is
  'phase-at: a batch copy of trending media onto our storage (copy_trending_media with items[]), run in the background; get_copy_job reads it.';

commit;
