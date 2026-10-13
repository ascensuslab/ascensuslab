-- Phase AU — reviews: the agent's "show me / let me pick / queue" loop as app-rendered pages (2026-10-12, Hairline A1;
-- docs/HAIRLINE_PLAN.md A1, docs/HAIRLINE_2026-10.md §5.4, the contract in opus5-changes/2026-10-12-hairline/a1/BRIEF.md).
-- The agent calls present_review (MCP) → one row here + its URL on the Agent tab; the user marks it there; the agent
-- reads the marks back with get_review and acts. A Plan's Queue starts ONE workflow run (run_ids); when that run settles
-- the app itself makes a Results review for it (created_by 'app', the same run id in run_ids).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. This file only ADDS one table (+ its indexes, RLS, grants and the Realtime publication); nothing is dropped
-- or rewritten; a second run changes nothing.
--
--   number       per user, per kind ("Plan 3"): the store takes max + 1 and retries on the unique index below
--   kind         'sources' | 'plan' | 'results' | 'compare' | 'custom'
--   workflow_id  a workflow id or 'builtin:…' (text on purpose: no foreign key, a builtin is not a row)
--   settings     the settings strip: { fields: [{ key, label, kind: 'seg' | 'value' | 'text', options?, value,
--                reprices?: true }], estimate_usd?, budget_cap_usd? }
--   items        an array of typed items (src/lib/reviews/types.ts; every item has key, label, media, a choice)
--   decisions    { items: { <item key | output id>: { decision?, pick?, rank?, outfit?, keep_own_clothes?, note? } },
--                settings_changes: { <field key>: value } }
--   status       waiting → marked (Send; locks) | queued (a Plan's Queue; locks, run_ids set) → done | cancelled
--   run_ids      the runs it produced (a Plan) or reads (a Results review the app made: the settled run's id)
--   note         the agent's one or two lines
--   created_by   'agent' (present_review) | 'app' (the Results review made when a queued Plan's run settles)
--   marked_at    the user's last mark; locked_at  when Send / Queue locked it
-- Reads: select-own RLS (the Agent tab subscribes over Realtime); writes: the service role only (the routes + the MCP).

begin;

create table if not exists public.reviews (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  number        int  not null check (number >= 1),
  kind          text not null check (kind in ('sources', 'plan', 'results', 'compare', 'custom')),
  title         text not null check (char_length(title) between 1 and 200),
  character_id  uuid references public.characters (id) on delete set null,
  workflow_id   text check (workflow_id is null or char_length(workflow_id) <= 200),
  model         text check (model is null or char_length(model) <= 200),
  settings      jsonb not null default '{}'::jsonb,
  items         jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  decisions     jsonb not null default '{}'::jsonb,
  status        text not null default 'waiting'
                check (status in ('waiting', 'marked', 'queued', 'done', 'cancelled')),
  run_ids       text[] not null default '{}',
  note          text check (note is null or char_length(note) <= 2000),
  created_by    text not null default 'agent' check (created_by in ('agent', 'app')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  marked_at     timestamptz,
  locked_at     timestamptz
);

-- The board and list_reviews: a user's reviews by state, newest first.
create index if not exists reviews_user_status_idx on public.reviews (user_id, status, created_at desc);
-- "Plan 3": one number per user and kind (the store's max + 1 retries on a clash).
create unique index if not exists reviews_user_kind_number_idx on public.reviews (user_id, kind, number);
-- The settle hook: which review holds this run id (the queued Plan; the app-made Results review, made once).
create index if not exists reviews_run_ids_idx on public.reviews using gin (run_ids);

alter table public.reviews enable row level security;
drop policy if exists "own reviews read" on public.reviews;
create policy "own reviews read" on public.reviews for select using (auth.uid() = user_id);
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to authenticated;
grant all    on public.reviews to service_role;

comment on table public.reviews is
  'phase-au: a review the agent (or the app, after a run) presents and the user marks in the Agent tab — present_review / get_review / list_reviews / close_review on the MCP.';

commit;

-- Realtime: the Agent tab follows its reviews live (a new review, a status flip after a run settles).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'reviews'
  ) then
    alter publication supabase_realtime add table public.reviews;
  end if;
end $$;

-- Check after running:
--   select column_name, data_type from information_schema.columns where table_name = 'reviews' order by ordinal_position;
--   select indexname from pg_indexes where tablename = 'reviews';
--   select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'reviews';
