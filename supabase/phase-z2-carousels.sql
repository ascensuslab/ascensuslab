-- ⚠️ FOR DANIEL TO REVIEW AND RUN (Supabase SQL editor)
-- Phase Z2 — Carousel v2 (Luna + Nano Banana, always 4 predefined slides).
-- Starts by dropping the scrapped v1 tables if they still exist (dead test rows only).
-- House rules: select-only RLS for users, all writes via service role, no realtime.

drop table if exists public.carousel_slides;
drop table if exists public.carousels;

create table public.carousels (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null default 'untitled',
  source_url  text not null,
  ratio       text not null check (ratio in ('4:5', '3:4', '9:16')),
  manifest    jsonb,          -- Luna scene manifest (stored verbatim; re-rolls reuse its prompts)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.carousel_slides (
  id               uuid primary key default gen_random_uuid(),
  carousel_id      uuid not null references public.carousels (id) on delete cascade,
  user_id          uuid not null references auth.users (id) on delete cascade,
  idx              int  not null,
  recipe           text not null check (recipe in
                     ('subtle_variation', 'side_profile', 'back_view', 'pose_change')),
  status           text not null default 'wait' check (status in
                     ('wait', 'generating', 'done', 'failed')),
  instruction      text,           -- the prompt Luna wrote for this slide (read-only in UI)
  provider_job_id  text,           -- Atlas prediction id
  image_url        text,           -- our R2 mirror, never the signed Atlas URL
  prev_image_url   text,           -- stashed during a re-roll; restored if it fails
  nsfw             boolean not null default false,  -- quiet badge, image stays visible
  error            text,
  credit_cost      int not null default 0,          -- stamped at deduct; refunds return exactly this
  created_at       timestamptz not null default now(),
  completed_at     timestamptz
);

create index carousels_user_created_idx  on public.carousels (user_id, created_at desc);
create index carousel_slides_car_idx     on public.carousel_slides (carousel_id, idx);
create index carousel_slides_user_status on public.carousel_slides (user_id, status);

alter table public.carousels      enable row level security;
alter table public.carousel_slides enable row level security;

create policy "carousels are readable by their owner"
  on public.carousels for select to authenticated
  using (user_id = auth.uid());

create policy "carousel slides are readable by their owner"
  on public.carousel_slides for select to authenticated
  using (user_id = auth.uid());

grant select on public.carousels, public.carousel_slides to authenticated;
grant all    on public.carousels, public.carousel_slides to service_role;
