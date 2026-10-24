-- Phase BJ — MODEL FAVOURITES: the user's own starred models (2026-10-24, slice AR4; opus5-changes/2026-10-24-adam-review/
-- BRIEFS.md "AR4"; docs/MODELS.md "Favourites + Others (AR4)"). Daniel, 2026-10-24: "there's a lot of fucking models …
-- maybe add some to the favorites and they are displayed first."
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. It only ADDS one table (+ its RLS, grants); nothing existing is touched, nothing is dropped or
-- rewritten; a second run changes nothing (if-not-exists / drop-policy-if-exists everywhere).
--
-- Why a table and not a jsonb column on profiles: a ★ is one insert / one delete (atomic, idempotent by the primary key —
-- two toggles at once cannot lose each other, a read-modify-write of a jsonb list can), the order they were starred in is
-- created_at, and nothing on profiles (its RLS, its columns) changes.
--
--   model_favourites   one row per (user, model). model_id = a catalog id ("alibaba/wan-3.0-prime/reference-to-video"),
--                      or one of the app's own: "worker:qwen21-bfs", "llm:google/gemini-3.8-flash". The app checks the id
--                      against the catalog before it writes (src/lib/models/favourites.ts) and caps a user at 100.
-- Reads: RLS select-own. Writes: the service role only (PUT / DELETE /api/models/favourites), scoped to the user in code.
-- Until this runs, the app fails soft: no favourites, the Playground shows the important set + Others, the ★ says
-- "Favourites aren't available yet".

begin;

create table if not exists public.model_favourites (
  user_id    uuid not null references auth.users (id) on delete cascade,
  model_id   text not null check (char_length(model_id) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (user_id, model_id)
);
-- the user's list in the order starred
create index if not exists model_favourites_user_idx on public.model_favourites (user_id, created_at);

alter table public.model_favourites enable row level security;

drop policy if exists "own model favourites read" on public.model_favourites;
create policy "own model favourites read" on public.model_favourites for select using (auth.uid() = user_id);

revoke all on public.model_favourites from anon, authenticated;
grant select on public.model_favourites to authenticated;
grant all on public.model_favourites to service_role;

comment on table public.model_favourites is
  'phase-bj: the user''s starred models (a catalog id, or worker:<id> / llm:<id>), shown first in the Playground, the Workflows model picker and the Studio''s model switch. Writes: service role only (/api/models/favourites). docs/MODELS.md "Favourites + Others (AR4)".';

commit;

-- PostgREST's schema cache (the new table)
notify pgrst, 'reload schema';

-- Check after running (read-only):
--   select column_name, data_type, is_nullable from information_schema.columns
--    where table_name = 'model_favourites' order by ordinal_position;
--   select indexname from pg_indexes where tablename = 'model_favourites';
--   select policyname, cmd from pg_policies where tablename = 'model_favourites';
