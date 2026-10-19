-- Phase BG — SAVED: the user's own folders of agency reels (2026-10-19, slice SV1; opus5-changes/2026-10-19-saved/BRIEF.md
-- §1; docs/SAVED.md). Daniel, 2026-10-19: "put them in specific folders … like a cloud storage on Realstagram … no
-- duplicates or extra storage".
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. It only ADDS two tables (+ their indexes, RLS, grants); nothing existing is touched, nothing
-- is dropped or rewritten; a second run changes nothing (if-not-exists / drop-policy-if-exists everywhere).
--
-- A save is a POINTER to an item the trending store already holds (trending_items, the shared files under trending/…):
-- no second copy of any media, ever. Removing a save (or deleting a folder with force) deletes pointer rows only — never
-- a trending_items row, never a file (originals are sacred).
--
--   saved_folders   one row per folder of the user's tree. parent_id null = a top-level folder. The name is unique
--                   among its siblings, case-insensitively (the MCP resolves "Anna/walking reels" by path — two
--                   siblings "Anna" and "anna" would make that ambiguous). A name never holds "/" (the path
--                   separator). Depth ≤ 4 is enforced in the app (src/lib/saved/model.ts MAX_DEPTH). Deleting a
--                   folder deletes its subfolders and their pointers (cascade) — the app refuses a non-empty folder
--                   unless asked with force.
--   saved_items     one pointer per (user, folder, item): the same reel may sit in several folders, never twice in
--                   one (a second save there is a no-op — the unique rule below). character_id = the For character at
--                   the save (null when none; a deleted character leaves the save). note = the user's / the agent's
--                   words.
-- Reads + writes: RLS own rows (select / insert / update / delete), the insert/update checks also require the folder
-- (and a parent) to be the user's own. The app itself writes through the service role (/api/saved/*, the MCP), which
-- bypasses RLS and checks ownership in code.

begin;

-- ── the folders ────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.saved_folders (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  parent_id  uuid references public.saved_folders (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 80 and position('/' in name) = 0),
  sort       int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- unique (user_id, parent_id, name) — siblings only; a top-level folder's parent is null, so the null is folded to a
-- fixed uuid (a plain unique constraint treats every null as distinct)
create unique index if not exists saved_folders_sibling_name_idx
  on public.saved_folders (user_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
-- the tree: every folder of a user
create index if not exists saved_folders_user_idx on public.saved_folders (user_id, parent_id, sort);

-- ── the pointers ───────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.saved_items (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  folder_id    uuid not null references public.saved_folders (id) on delete cascade,
  item_id      text not null references public.trending_items (id) on delete cascade,
  character_id uuid references public.characters (id) on delete set null,
  note         text check (note is null or char_length(note) <= 2000),
  sort         int not null default 0,
  created_at   timestamptz not null default now(),
  unique (user_id, folder_id, item_id)
);
-- a folder's grid, in order
create index if not exists saved_items_folder_idx on public.saved_items (user_id, folder_id, sort);
-- "is this reel saved anywhere" (Trending's bookmark mark: one in(...) per page)
create index if not exists saved_items_item_idx on public.saved_items (user_id, item_id);

-- ── RLS + grants ───────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.saved_folders enable row level security;
alter table public.saved_items   enable row level security;

drop policy if exists "own saved folders read" on public.saved_folders;
create policy "own saved folders read" on public.saved_folders for select using (auth.uid() = user_id);
drop policy if exists "own saved folders insert" on public.saved_folders;
create policy "own saved folders insert" on public.saved_folders for insert with check (
  auth.uid() = user_id
  and (parent_id is null or exists (select 1 from public.saved_folders p where p.id = parent_id and p.user_id = auth.uid()))
);
drop policy if exists "own saved folders update" on public.saved_folders;
create policy "own saved folders update" on public.saved_folders for update using (auth.uid() = user_id) with check (
  auth.uid() = user_id
  and (parent_id is null or exists (select 1 from public.saved_folders p where p.id = parent_id and p.user_id = auth.uid()))
);
drop policy if exists "own saved folders delete" on public.saved_folders;
create policy "own saved folders delete" on public.saved_folders for delete using (auth.uid() = user_id);

drop policy if exists "own saved items read" on public.saved_items;
create policy "own saved items read" on public.saved_items for select using (auth.uid() = user_id);
drop policy if exists "own saved items insert" on public.saved_items;
create policy "own saved items insert" on public.saved_items for insert with check (
  auth.uid() = user_id
  and exists (select 1 from public.saved_folders f where f.id = folder_id and f.user_id = auth.uid())
);
drop policy if exists "own saved items update" on public.saved_items;
create policy "own saved items update" on public.saved_items for update using (auth.uid() = user_id) with check (
  auth.uid() = user_id
  and exists (select 1 from public.saved_folders f where f.id = folder_id and f.user_id = auth.uid())
);
drop policy if exists "own saved items delete" on public.saved_items;
create policy "own saved items delete" on public.saved_items for delete using (auth.uid() = user_id);

revoke all on public.saved_folders, public.saved_items from anon, authenticated;
grant select, insert, update, delete on public.saved_folders, public.saved_items to authenticated;
grant all on public.saved_folders, public.saved_items to service_role;

comment on table public.saved_folders is
  'phase-bg: the user''s Saved folders (a tree: parent_id; depth ≤ 4 in the app; names unique among siblings, case-insensitive). docs/SAVED.md.';
comment on table public.saved_items is
  'phase-bg: a POINTER to a trending_items row in one of the user''s Saved folders (no media copy, ever; one per folder). character_id = the For character at the save. docs/SAVED.md.';

commit;

-- PostgREST's schema cache (the two new tables)
notify pgrst, 'reload schema';

-- Check after running (read-only):
--   select table_name, column_name, data_type, is_nullable from information_schema.columns
--    where table_name in ('saved_folders', 'saved_items') order by table_name, ordinal_position;
--   select indexname from pg_indexes where tablename in ('saved_folders', 'saved_items');
--   select tablename, policyname from pg_policies where tablename in ('saved_folders', 'saved_items');
