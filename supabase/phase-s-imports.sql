-- Phase S: social imports (Apify → R2 per-account media Library).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by the agent.
--
-- Three tables mirroring the bulk shape: import_accounts (the Library's
-- spine — one row per @handle·platform), import_jobs (one Apify run,
-- carries the run ids + real cost), import_items (one media file; the
-- unique (account_id, post_id, media_idx) constraint IS the incremental
-- sync — re-running an account only inserts posts it hasn't seen).

create table public.import_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('instagram','tiktok','x')),
  handle text not null,                        -- normalized, no leading @
  profile_url text not null,                   -- as pasted (canonicalized)
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, platform, handle)
);
create index on public.import_accounts (user_id, created_at desc);
alter table public.import_accounts enable row level security;
create policy "own import accounts read" on public.import_accounts
  for select using (auth.uid() = user_id);

create table public.import_jobs (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references import_accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'running',      -- running | fetching | done | failed | cancelled
  apify_run_id text,
  apify_dataset_id text,
  requested int not null default 0,            -- post limit asked for
  found int not null default 0,                -- media items discovered
  fetched int not null default 0,              -- landed on R2
  failed int not null default 0,
  cost_usd numeric not null default 0,         -- real Apify usage + egress estimate
  bytes bigint not null default 0,
  error text,
  params jsonb,                                -- { url, limit, actorId } snapshot
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on public.import_jobs (user_id, created_at desc);
create index on public.import_jobs (account_id, created_at desc);
alter table public.import_jobs enable row level security;
create policy "own import jobs read" on public.import_jobs
  for select using (auth.uid() = user_id);

create table public.import_items (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references import_jobs(id) on delete cascade,
  account_id uuid not null references import_accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null,
  post_id text not null,                       -- platform-native post/tweet id
  media_idx int not null default 0,            -- position within a carousel post
  media_type text not null check (media_type in ('image','video')),
  post_url text,                               -- original post permalink (kept for attribution)
  caption text,
  posted_at timestamptz,
  media_url text,                              -- transient CDN url from the scrape (expires!)
  r2_url text,                                 -- permanent copy on storage.realstagram.ai
  status text not null default 'pending',      -- pending | fetching | done | failed
  error text,
  bytes bigint,
  width int, height int,
  created_at timestamptz not null default now(),
  unique (account_id, post_id, media_idx)
);
create index on public.import_items (account_id, posted_at desc);
create index on public.import_items (job_id, status);
create index on public.import_items (user_id, created_at desc);
alter table public.import_items enable row level security;
create policy "own import items read" on public.import_items
  for select using (auth.uid() = user_id);

-- Live monitor: the /imports grid subscribes to item + job changes.
alter publication supabase_realtime add table public.import_jobs;
alter publication supabase_realtime add table public.import_items;

-- Same grant gotcha as Phases B/C/F/G/K — raw-SQL tables get no API-role DML:
grant select on public.import_accounts, public.import_jobs, public.import_items to authenticated;
grant all    on public.import_accounts, public.import_jobs, public.import_items to service_role;
