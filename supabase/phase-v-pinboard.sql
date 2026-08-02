-- Phase V (UX overhaul Phase D): the pinboard — FOR DANIEL TO RUN.
-- Drag results into a persistent sidebar; pins survive refreshes, browsers
-- and machines. A video pin can hold a paired reference image
-- (pair_image_url) — complete pairs batch-queue as SKY video generations.
create table public.pinboard_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('image', 'video')),
  url text not null,
  generation_id uuid, -- source generation when pinned from a card (Reuse)
  pair_image_url text, -- video pins: the paired reference image
  sort numeric not null default 0,
  created_at timestamptz not null default now()
);

create index pinboard_user_sort_idx on public.pinboard_items (user_id, sort);

alter table public.pinboard_items enable row level security;
create policy "read own pins" on public.pinboard_items
  for select using (auth.uid() = user_id);

-- Same grant gotcha as every other table (Phase B): authenticated needs
-- select for RLS reads; writes go through the service role only.
grant select on public.pinboard_items to authenticated;
grant all on public.pinboard_items to service_role;
