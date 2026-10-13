-- Phase AP — the Library's folders (2026-10-12, Hairline U5; docs/HAIRLINE_PLAN.md U5; round 7 CHANGES §7 "Library").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction: all of it lands, or nothing does. A second run changes nothing (see step 2's guard).
--
-- The wardrobe becomes the Library: one tree of folders. Its three kinds (outfit · background · misc) were three
-- separate trees; they become three TOP-LEVEL folders — outfit → "outfits", background → "backgrounds",
-- misc → "props" — and every existing picture moves under its kind's folder:
--     folder = '<kind word>' || '/' || folder        ('' → just '<kind word>')
--   e.g. outfit "gym" → "outfits/gym", outfit "agent/upscaled" → "outfits/agent/upscaled", misc "" → "props".
-- A row whose folder already IS one of the three words or sits under one ("props", "outfits/…") is left alone
-- (today: one outfit in "props" — it stays in "props", which is where a prop belongs).
-- Moving a picture is a row update: the R2 file never moves, no URL changes (originals are sacred).
--
--   wardrobe_items.kind      STAYS (not null, the check unchanged): the UI no longer shows it; the R2 prefix of a new
--                            upload still follows it (the app derives it from the top folder). Dropped in a later
--                            migration, once nothing reads it.
--   wardrobe_items.made_by   NEW: 'user' (default — every existing row) | 'agent': who put the picture in.
--   wardrobe_folders         NEW: a folder that has to exist without pictures in it — one the user made in the
--                            Library that holds nothing yet, or one the agent made (made_by 'agent' = the sparkle in
--                            the tree, e.g. "plan 3 picks"). The tree = the paths of the items ∪ these rows. A row
--                            here is a path only; deleting it never touches a picture.
-- Reads: select-own RLS on the new table, like wardrobe_items. Writes: service-role routes only (/api/wardrobe).
--
-- To check BEFORE running (read-only):
--   select kind, folder, count(*) from public.wardrobe_items group by 1, 2 order by 1, 2;
-- To check AFTER running:
--   select kind, folder, count(*) from public.wardrobe_items group by 1, 2 order by 1, 2;   -- outfits/… backgrounds… props…
--   select made_by, count(*) from public.wardrobe_items group by 1;                          -- user, every row
--   select count(*) from public.wardrobe_folders;                                            -- 0

begin;

-- 1 · the folders table (empty / agent-made folders)
create table if not exists public.wardrobe_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  path text not null check (path ~ '^[^/]+(/[^/]+)*$' and char_length(path) <= 200),
  made_by text not null default 'user' check (made_by in ('user', 'agent')),
  created_at timestamptz not null default now(),
  unique (user_id, path)
);
alter table public.wardrobe_folders enable row level security;
drop policy if exists "own wardrobe folders read" on public.wardrobe_folders;
create policy "own wardrobe folders read" on public.wardrobe_folders for select using (auth.uid() = user_id);
grant select on public.wardrobe_folders to authenticated;
grant all on public.wardrobe_folders to service_role;
comment on table public.wardrobe_folders is
  'phase-ap: Library folders that exist without pictures (made empty in the Library, or by the agent: made_by agent = the sparkle). The tree = wardrobe_items.folder paths ∪ these.';

-- 2 · made_by on the pictures + the kinds → top-level folders. The move runs ONCE: only while made_by is not there
--     yet (it is added in the same block), so a second run never prefixes a picture the user has moved since.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'wardrobe_items' and column_name = 'made_by'
  ) then
    update public.wardrobe_items w
       set folder = p.word || case when w.folder = '' then '' else '/' || w.folder end
      from (values ('outfit', 'outfits'), ('background', 'backgrounds'), ('misc', 'props')) as p(kind, word)
     where p.kind = w.kind
       and not (w.folder in ('outfits', 'backgrounds', 'props')
                or w.folder like 'outfits/%' or w.folder like 'backgrounds/%' or w.folder like 'props/%');

    alter table public.wardrobe_items add column made_by text not null default 'user';
    alter table public.wardrobe_items add constraint wardrobe_items_made_by_check check (made_by in ('user', 'agent'));
  end if;
end $$;

comment on column public.wardrobe_items.made_by is
  'phase-ap: who put the picture in the Library — user (default) | agent.';
comment on column public.wardrobe_items.folder is
  'The Library folder (a path, "" = the top). Since phase-ap the kinds are top-level folders: outfits/…, backgrounds/…, props/….';

-- the tree reads the whole library per user by folder
create index if not exists wardrobe_items_user_folder_idx on public.wardrobe_items (user_id, folder, sort, created_at);

commit;
