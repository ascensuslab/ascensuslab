-- Phase Z7 — MotionBoard: the whiteboard for pairing driving videos with
-- character refs, ported into the app at /board. One jsonb doc per board
-- (view/cards/bundles — the local board.json shape; card.file holds absolute
-- R2 URLs). House rules (phase-z2): select-only RLS for users, all writes via
-- service role, no realtime.
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor.

create table public.motion_boards (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null default 'Untitled',
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index motion_boards_user_updated_idx
  on public.motion_boards (user_id, updated_at desc);

alter table public.motion_boards enable row level security;

create policy "boards are readable by their owner"
  on public.motion_boards for select to authenticated
  using (user_id = auth.uid());

grant select on public.motion_boards to authenticated;
grant all    on public.motion_boards to service_role;
