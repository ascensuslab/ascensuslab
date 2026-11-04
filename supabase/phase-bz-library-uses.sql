-- FOR DANIEL TO REVIEW AND RUN — phase-bz (2026-11-04): the Library's "Used in" — which runs a picture was used in (LB2).
-- APPLIED 2026-11-04 21:40Z by Fable on the production project (ufjvirqpzggpmxshkssd) through the Management API, on Daniel's
-- "push apply, go" (the daily backup of 2026-11-04 01:18Z confirmed; 0 generations / runs in flight; 1 s). Verified: the table with
-- RLS on and 0 policies, 3 indexes, the unique (user_id, url) index on wardrobe_items; a second run changed nothing.
-- Idempotent: safe to run twice. Rollback: supabase/phase-bz-rollback.sql.
--
-- Daniel, 2026-11-04: "add a random picture to the reference on anything … that should actually go to the library …
-- when you click on it … you can go to the video that this thing was used in". The picture lands in the Library at upload
-- (the client, Misc/references); this table remembers the runs it was used in — written by the server when a run is
-- created (src/lib/wardrobeUses.ts from createRun), read by GET /api/wardrobe/uses. The code tolerates the table missing
-- (nothing recorded, "Used in" empty) until this runs. Service-role only: no policies (the Library reads through the route).
--
-- Rows: one per (picture, run). A run deleted → its uses go; a picture removed from the Library → its uses go.

begin;

create table if not exists public.wardrobe_uses (
  item_id  uuid not null references public.wardrobe_items(id) on delete cascade,
  run_id   uuid not null references public.workflow_runs(id) on delete cascade,
  user_id  uuid not null references auth.users(id) on delete cascade,
  used_at  timestamptz not null default now(),
  primary key (item_id, run_id)
);

create index if not exists wardrobe_uses_run_idx  on public.wardrobe_uses (run_id);
create index if not exists wardrobe_uses_user_idx on public.wardrobe_uses (user_id);

-- One Library row per (account, file): a reference filed twice at once (two uploads of the same picture resolving
-- together) cannot make two rows; POST /api/wardrobe answers the existing row for a url it already has. Production has
-- 0 duplicate (user_id, url) pairs (checked 2026-11-04), so the index builds; if a copy ever has some, remove them first.
create unique index if not exists wardrobe_items_user_url_key on public.wardrobe_items (user_id, url);

alter table public.wardrobe_uses enable row level security;
-- no policies on purpose: the service role writes and reads; the browser never touches it.

grant select, insert, delete on public.wardrobe_uses to service_role;

commit;

-- Verify:
--   select count(*) from public.wardrobe_uses;
--   select relrowsecurity from pg_class where oid = 'public.wardrobe_uses'::regclass;   -- t
--   select count(*) from pg_policies where tablename = 'wardrobe_uses';                   -- 0
