-- Phase BK — TRASH: the Feed's "Move to Trash" (2026-10-24, slice AR5 — opus5-changes/2026-10-24-adam-review/BRIEFS.md
-- "AR5"; docs/SAVED.md "Trash (AR5)"). Daniel, 2026-10-24: "nobody can really delete — you can just move it from the feed
-- to the saved … failed generations: fine [hidden]".
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. A second run changes nothing (if-not-exists / drop-if-exists everywhere; the one rebuilt index
-- is rebuilt the same).
--
-- What it does — nothing is deleted, no row is rewritten, no file is touched (originals are sacred):
--   generations.trashed_at   non-null = the owner moved this output out of the Feed into Trash (the Feed, its lightbox
--                            and the MCP's list_feed skip it; History, Costs and every other reader keep showing it).
--                            Restore sets it back to null. Set by the app's service role only (POST /api/saved/trash,
--                            the MCP's feed_trash); the existing select-own policy covers the new column.
--   generations_trash_idx    the owner's Trash in order (the Trash view, its count, History's "in Trash" chip). The Feed's
--                            own filter (trashed_at is null) rides the existing generations_live_idx — a trashed row is
--                            a rare one, filtered on the way.
--   saved_folders.system     'trash' = the owner's Trash folder: ONE per owner (the unique index below), at the top
--                            level, created by the app on first use, never renamed / moved / nested / deleted (the app
--                            keeps it out of the folder rules; the check keeps it at the top). null = the owner's own folder.
--   saved_folders_sibling_name_idx  rebuilt to cover the owner's own folders only (system is null): a folder of the
--                            owner's own called "Trash" and the system Trash live side by side.
--   saved_items.generation_id  a Trash item = a POINTER to a generations row (on delete cascade — a row that goes takes
--                            its pointer); item_id (a trending reel) becomes nullable; the check: exactly one of item_id /
--                            generation_id per pointer. One pointer per (owner, folder, generation) — the unique index.
-- RLS: the saved_items insert / update policies also require the pointed generation to be the user's own (the app
-- writes through the service role anyway and checks ownership in code).

begin;

-- ── generations: the Trash mark ────────────────────────────────────────────────────────────────────────────────────
alter table public.generations add column if not exists trashed_at timestamptz;
create index if not exists generations_trash_idx on public.generations (user_id, trashed_at desc) where trashed_at is not null;
comment on column public.generations.trashed_at is
  'phase-bk (AR5): non-null = moved out of the Feed into the owner''s Trash (Saved › Trash; Restore clears it). History and Costs still show the row; no file is touched.';

-- ── saved_folders: the system Trash folder ─────────────────────────────────────────────────────────────────────────
alter table public.saved_folders add column if not exists system text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'saved_folders_system_check' and conrelid = 'public.saved_folders'::regclass) then
    alter table public.saved_folders add constraint saved_folders_system_check
      check (system is null or (system = 'trash' and parent_id is null));
  end if;
end $$;
-- one Trash per owner (null = the owner's own folders: never equal, never a clash). A plain (not partial) unique index, so
-- the app's insert … on conflict (user_id, system) do nothing finds it.
create unique index if not exists saved_folders_system_idx on public.saved_folders (user_id, system);
-- the sibling-name rule for the owner's own folders only (a folder named "Trash" may sit beside the system one)
drop index if exists public.saved_folders_sibling_name_idx;
create unique index saved_folders_sibling_name_idx
  on public.saved_folders (user_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name))
  where system is null;

-- ── saved_items: a pointer to a generation ─────────────────────────────────────────────────────────────────────────
alter table public.saved_items alter column item_id drop not null;
alter table public.saved_items add column if not exists generation_id uuid references public.generations (id) on delete cascade;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'saved_items_one_target' and conrelid = 'public.saved_items'::regclass) then
    alter table public.saved_items add constraint saved_items_one_target check ((item_id is null) <> (generation_id is null));
  end if;
end $$;
-- one pointer per (owner, folder, generation); a plain unique index (the reels' pointers carry null here — never a clash),
-- so the app's insert … on conflict (user_id, folder_id, generation_id) do nothing finds it
create unique index if not exists saved_items_generation_key on public.saved_items (user_id, folder_id, generation_id);
-- "is this generation in the Trash" (Restore's pointer delete)
create index if not exists saved_items_generation_idx on public.saved_items (user_id, generation_id) where generation_id is not null;

-- the insert / update policies: the folder AND (for a Trash item) the generation are the user's own
drop policy if exists "own saved items insert" on public.saved_items;
create policy "own saved items insert" on public.saved_items for insert with check (
  auth.uid() = user_id
  and exists (select 1 from public.saved_folders f where f.id = folder_id and f.user_id = auth.uid())
  and (generation_id is null or exists (select 1 from public.generations g where g.id = generation_id and g.user_id = auth.uid()))
);
drop policy if exists "own saved items update" on public.saved_items;
create policy "own saved items update" on public.saved_items for update using (auth.uid() = user_id) with check (
  auth.uid() = user_id
  and exists (select 1 from public.saved_folders f where f.id = folder_id and f.user_id = auth.uid())
  and (generation_id is null or exists (select 1 from public.generations g where g.id = generation_id and g.user_id = auth.uid()))
);

comment on column public.saved_folders.system is
  'phase-bk (AR5): ''trash'' = the owner''s Trash folder (one per owner, top level, made by the app on first use; never renamed, moved, nested or deleted). null = the owner''s own folder.';
comment on column public.saved_items.generation_id is
  'phase-bk (AR5): a Trash item — a POINTER to a generations row (exactly one of item_id / generation_id is set). No file is ever copied or touched.';

commit;

-- PostgREST's schema cache (the new columns)
notify pgrst, 'reload schema';

-- Check after running (read-only):
--   select column_name, data_type, is_nullable from information_schema.columns
--    where (table_name = 'generations' and column_name = 'trashed_at')
--       or (table_name = 'saved_folders' and column_name = 'system')
--       or (table_name = 'saved_items' and column_name in ('item_id', 'generation_id'));
--   select indexname, indexdef from pg_indexes
--    where indexname in ('generations_trash_idx', 'saved_folders_system_idx', 'saved_folders_sibling_name_idx',
--                        'saved_items_generation_key', 'saved_items_generation_idx');
--   select conname from pg_constraint where conname in ('saved_folders_system_check', 'saved_items_one_target');
