-- Phase AB: characters for Wan 3.0 (docs/CHARACTERS_BULK_WAN.md §1).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by the agent.
--
-- A character = a name, a gender and its pictures — face / body / expression sheet (refs), a
-- wardrobe of outfits, backgrounds — plus default notes for Gemini, a default extra instruction
-- and default video settings. Studio › Video and Bulk (Wan clips) turn one into the plain
-- WanCharacter a job takes; nothing about the prompt changes. Files live on R2 under
-- characters/{user}/{character}/…; a video made with a character keeps its generations row
-- (character_id) and its mp4 under characters/{user}/{character}/videos/{generation}/.
-- Reads: select-own RLS. Writes: service-role routes only (no insert/update policies).
-- Deleting a character cascades its assets and sets generations.character_id null; R2 files stay.
-- (The Phase K characters table — HF-URL LoRAs — was dropped in phase-u; this is a new table.)

create table public.characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  gender text not null default 'woman' check (gender in ('woman','man')),
  template_id uuid references public.templates(id) on delete set null, -- future LoRA/images link, unused now
  notes text not null default '',       -- default "Notes for Gemini"
  extra text not null default '',       -- default extra instruction
  settings jsonb not null default '{}', -- {resolution?, ratio?, describe?}
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index characters_user_idx on public.characters (user_id, created_at desc);
alter table public.characters enable row level security;
create policy "own characters read" on public.characters for select using (auth.uid() = user_id);

create table public.character_assets (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references public.characters(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('face','body','expressions','outfit','background')),
  url text not null,                    -- our R2 URL under characters/{user}/{character}/…
  name text, width int, height int,
  is_default boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index character_assets_char_idx on public.character_assets (character_id, role, sort);
create unique index character_assets_one_default on public.character_assets (character_id, role) where is_default;
alter table public.character_assets enable row level security;
create policy "own character assets read" on public.character_assets for select using (auth.uid() = user_id);

alter table public.generations add column if not exists character_id uuid references public.characters(id) on delete set null;
create index if not exists generations_character_idx on public.generations (character_id, created_at desc) where character_id is not null;

-- Same grant gotcha as Phases B/C/F/G/K/M/R/S — raw-SQL tables get no API-role DML without
-- explicit grants. (Added by Slice G: the contract's SQL above is verbatim; every other table
-- in this project carries these two lines.)
grant select on public.characters, public.character_assets to authenticated;
grant all    on public.characters, public.character_assets to service_role;
