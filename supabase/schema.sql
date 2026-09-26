-- Phase B schema (see archive/docs/PHASE_B_SUPABASE.md). Applied 2026-07-06.
-- profiles: one row per user; holds credits + plan

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  credits integer not null default 20,        -- starter credits so new users can try
  plan text not null default 'free',
  created_at timestamptz not null default now()
);

-- auto-create a profile on signup
create function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end; $$;
create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- generations: one row per generation
create table public.generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending',      -- pending | processing | completed | failed
  endpoint text not null,                       -- 'raw' | 'turbo'
  provider_job_id text,                         -- RunPod jobRef  "endpoint:jobId"
  model text, mode text, sampler_backend text,
  prompt text,
  params jsonb,                                 -- steps, cfg, sampler, scheduler, seed, dims, loras, custom_lora_url...
  image_urls text[],                            -- R2 public URLs
  error text,
  r2_prefix text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index on public.generations (user_id, created_at desc);

-- RLS: users see only their own rows; all WRITES go through the server (service role bypasses RLS)
alter table public.profiles enable row level security;
alter table public.generations enable row level security;
create policy "own profile read"     on public.profiles     for select using (auth.uid() = id);
create policy "own generations read" on public.generations  for select using (auth.uid() = user_id);

-- atomic credit deduction: returns true only if the user had enough
create function public.deduct_credits(p_user uuid, p_amount int)
  returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.profiles set credits = credits - p_amount
    where id = p_user and credits >= p_amount;
  get diagnostics n = row_count;
  return n > 0;
end; $$;

-- refund on failure
create function public.refund_credits(p_user uuid, p_amount int)
  returns void language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set credits = credits + p_amount where id = p_user;
end; $$;

-- Realtime on generations (consumed in the webhook phase; polling drives v1)
alter publication supabase_realtime add table public.generations;

-- Grants. Required: tables created over a direct Postgres connection in this
-- project only got TRIGGER/REFERENCES/TRUNCATE for the API roles — without
-- these, service_role writes and RLS-guarded authenticated reads both 403.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant select on public.profiles, public.generations to authenticated;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
