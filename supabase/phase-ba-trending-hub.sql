-- Phase BA — Trending as the hub: the copies queued from Trending and the outfit picks (2026-10-14, slice H2;
-- docs/TRENDING_HUB_PLAN.md; opus5-changes/2026-10-14-trending-hub/h2/BRIEF.md §1; docs/TRENDING.md "The hub (H2)").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. It only ADDS two tables (+ their indexes, RLS, grants); nothing existing is touched, nothing
-- is dropped or rewritten; a second run changes nothing (if-not-exists everywhere).
--
--   outfit_picks     one row per outfit pick (POST /api/trending/outfit-pick): Claude Haiku 5.5 looked at 6 frames of
--                    our copy of the reel + the character's wardrobe and picked one outfit. outfit_id null = it could
--                    not pick ("Couldn't pick an outfit."). frames = the 6 frame URLs (our R2, next to the copy; reused
--                    on Try again). excluded = the outfits it was told not to offer again (Try again). usage = the
--                    API's usage block; cost_usd = what the call cost (src/lib/agent/cost.ts, Haiku's table) — summed
--                    into the agent's daily cap (profiles.agent_daily_cap_usd) and Costs ("Outfit picks · Claude Haiku
--                    5.5"). The pick is the one thing in the Copy sheet that spends before Queue.
--   trending_copies  one row per reel queued from the Copy sheet (POST /api/trending/copy-run): the child run of the
--                    builtin:video batch that makes it (run_id), its parent (batch_id), the character, the outfit
--                    mode ('auto' | 'pick' | 'own' | 'none') + outfit, the pick it came from, the note. status queued →
--                    done | failed when the child run settles (src/lib/workflows/worker.ts); done also writes the
--                    source_marks Done mark for the character (marks.ts). The GET /api/trending answers' `copies`
--                    field is read from here. source_key = marks.ts sourceKey of the item (the Done mark's key).
-- Reads: select-own RLS on both; writes: the service role only (the two routes and the settle).

begin;

-- ── outfit_picks ───────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.outfit_picks (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  item_id      text not null check (char_length(item_id) between 1 and 200),
  character_id uuid not null references public.characters (id) on delete cascade,
  outfit_id    uuid references public.wardrobe_items (id) on delete set null,
  reason       text not null default '',
  frames       jsonb not null default '[]'::jsonb,
  excluded     uuid[] not null default '{}',
  model        text not null default 'claude-haiku-5-5',
  usage        jsonb not null default '{}'::jsonb,
  cost_usd     numeric not null default 0 check (cost_usd >= 0),
  created_at   timestamptz not null default now()
);
-- Costs' sum and the daily cap (since 00:00 UTC)
create index if not exists outfit_picks_user_idx on public.outfit_picks (user_id, created_at desc);
-- Try again: every outfit already offered for this reel + character
create index if not exists outfit_picks_reel_idx on public.outfit_picks (user_id, item_id, character_id, created_at desc);

-- ── trending_copies ────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.trending_copies (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  item_id      text not null check (char_length(item_id) between 1 and 200),
  source_key   text not null check (char_length(source_key) between 3 and 300),
  character_id uuid not null references public.characters (id) on delete cascade,
  -- the child run that makes this reel; a run deleted from History takes its copy row with it (the Done mark stays)
  run_id       uuid not null references public.workflow_runs (id) on delete cascade,
  batch_id     uuid references public.workflow_runs (id) on delete set null,
  outfit_mode  text not null check (outfit_mode in ('auto', 'pick', 'own', 'none')),
  outfit_id    uuid references public.wardrobe_items (id) on delete set null,
  pick_id      uuid references public.outfit_picks (id) on delete set null,
  note         text not null default '' check (char_length(note) <= 2000),
  status       text not null default 'queued' check (status in ('queued', 'done', 'failed')),
  created_at   timestamptz not null default now(),
  settled_at   timestamptz
);
-- the copies field: the user's rows for a page of items
create index if not exists trending_copies_item_idx on public.trending_copies (user_id, item_id);
-- the settle: "is there a trending_copies row for this run" — one query
create index if not exists trending_copies_run_idx on public.trending_copies (run_id);
-- the still-queued copies
create index if not exists trending_copies_queued_idx on public.trending_copies (user_id, status) where status = 'queued';

-- ── RLS + grants ───────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.outfit_picks    enable row level security;
alter table public.trending_copies enable row level security;

drop policy if exists "own outfit picks read" on public.outfit_picks;
create policy "own outfit picks read" on public.outfit_picks for select using (auth.uid() = user_id);
drop policy if exists "own trending copies read" on public.trending_copies;
create policy "own trending copies read" on public.trending_copies for select using (auth.uid() = user_id);

revoke all on public.outfit_picks, public.trending_copies from anon, authenticated;
grant select on public.outfit_picks, public.trending_copies to authenticated;
grant all    on public.outfit_picks, public.trending_copies to service_role;

comment on table public.outfit_picks is
  'phase-ba: one outfit pick (Claude Haiku 5.5: 6 frames of the reel + the character''s wardrobe → one outfit), its usage and cost. Service-role writes.';
comment on table public.trending_copies is
  'phase-ba: one reel queued from Trending''s Copy sheet → its child run; queued → done | failed on settle (done writes the source_marks Done mark). Service-role writes.';

commit;

-- Check after running (read-only):
--   select table_name, column_name, data_type, is_nullable from information_schema.columns
--    where table_name in ('outfit_picks', 'trending_copies') order by table_name, ordinal_position;
--   select indexname from pg_indexes where tablename in ('outfit_picks', 'trending_copies');
--   select tablename, policyname from pg_policies where tablename in ('outfit_picks', 'trending_copies');
