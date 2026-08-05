-- Phase M: Models (design drop 9) — named bundles of media references.
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by the agent.
--
-- A model (e.g. "model1") bundles cherry-picked imported media, direct
-- uploads and manually-added generations. Memberships are REFERENCES with a
-- denormalized snapshot: the model page renders from model_items alone, and
-- the two product promises hold in the schema itself —
--   1. removing an imported account never empties a model (soft FK set null
--      + snapshot + R2 copies moved to preserved/ by the delete flow);
--   2. deleting a model deletes only the bundle (memberships cascade, media
--      rows/files untouched).

create table public.models (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index models_user_name_idx on public.models (user_id, lower(name));
create index on public.models (user_id, created_at desc);
alter table public.models enable row level security;
create policy "own models read" on public.models
  for select using (auth.uid() = user_id);

-- Direct uploads are their own library (uploads/{userId}/… on R2),
-- independent of any model — deleting a model never touches them.
create table public.uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  media_type text not null check (media_type in ('image','video')),
  r2_url text not null,
  poster_url text,                             -- client-captured video frame (optional)
  filename text,
  bytes bigint not null default 0,
  width int, height int,
  created_at timestamptz not null default now()
);
create index on public.uploads (user_id, created_at desc);
alter table public.uploads enable row level security;
create policy "own uploads read" on public.uploads
  for select using (auth.uid() = user_id);

create table public.model_items (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references public.models(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,

  -- provenance drives the page's two buckets: generated vs source material
  source text not null check (source in ('generated','ig','tt','x','uploaded')),

  -- dedupe key, server-built: 'gen:{generationId}:{mediaIdx}' |
  -- 'imp:{importItemId}' | 'upl:{uploadId}'. Survives FK set-null; powers
  -- the picker's "n already in" and upsert-ignore adds.
  ref_key text not null,

  -- soft source links (exactly one set at insert; import links null out
  -- when the account is removed — that IS the "source removed" UI state)
  generation_id uuid references public.generations(id) on delete cascade,
  media_idx int not null default 0,            -- index into generations.image_urls
  import_item_id uuid references public.import_items(id) on delete set null,
  source_account_id uuid references public.import_accounts(id) on delete set null,
  upload_id uuid references public.uploads(id) on delete cascade,

  -- snapshot written at add time; URLs rewritten to preserved/ on account delete
  media_type text not null check (media_type in ('image','video')),
  media_url text not null,
  poster_url text,
  post_url text,                               -- Open original ↗, kept forever
  caption text,
  posted_at timestamptz,
  source_platform text,                        -- instagram | tiktok | x (imports only)
  source_handle text,
  source_avatar_url text,
  bytes bigint not null default 0,
  width int, height int,

  created_at timestamptz not null default now(),
  unique (model_id, ref_key)
);
create index on public.model_items (model_id, created_at desc);
create index on public.model_items (user_id, created_at desc);
create index on public.model_items (import_item_id);
create index on public.model_items (source_account_id);
create index on public.model_items (generation_id);
create index on public.model_items (upload_id);
alter table public.model_items enable row level security;
create policy "own model items read" on public.model_items
  for select using (auth.uid() = user_id);

-- No realtime publication: only the user's own API calls mutate these tables
-- (mutate-then-refetch in the UI); the rare server-side rewrite on account
-- delete is covered by the page reload that follows the removal.

-- Same grant gotcha as Phases B/C/F/G/K/S — raw-SQL tables get no API-role DML:
grant select on public.models, public.uploads, public.model_items to authenticated;
grant all    on public.models, public.uploads, public.model_items to service_role;
