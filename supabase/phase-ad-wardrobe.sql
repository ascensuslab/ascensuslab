-- Phase AD: the wardrobe library (2026-09-25b — docs/CHARACTERS_BULK_WAN.md "Wardrobe (2026-09-25b)").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by the agent.
-- Needs phase-ab-characters.sql first. ONE transaction: all of it lands, or nothing does (a second
-- run stops at "relation wardrobe_items already exists" and changes nothing).
--
-- Outfits and backgrounds leave the characters: they become ONE account-wide library with folders
-- (wardrobe_items — kind outfit | background; folder = a path such as "anna/dresses", '' = the
-- top). A character keeps only its three references (character_assets: face, body, expression
-- sheet) plus a default outfit (characters.default_outfit_id → wardrobe_items; on delete set null).
-- New library files go to R2 under wardrobe/{user}/{outfit|background}/…; folders live only in this
-- table (moving a picture = a row update, no R2 rename). Reads: select-own RLS. Writes:
-- service-role routes only (/api/wardrobe, /api/characters PATCH default_outfit_id). Removing a
-- picture removes the row only; the R2 file stays (old batches and videos reference it by URL).
--
-- The data move (step 2) — for every outfit / background asset of every character:
--   · it becomes a wardrobe item (same id, url, name, size, sort, created_at; its characters/… URL
--     is kept) in the folder named after its character: the name made into a valid folder path —
--     control characters removed, runs of dots made one dot (".." never appears), spaces around
--     "/" dropped, "//" collapsed, the outer "/" and spaces stripped; a name that leaves nothing
--     becomes "character-<first 8 characters of its id>";
--   · the character's current default outfit — the flagged one, else the first by (sort,
--     created_at), as the app picked it — is matched by url to its new item: default_outfit_id;
--   · the moved asset rows are deleted, and character_assets.role is narrowed to the three
--     references (the partial one-default index stays: one default per reference role).
--
-- The role check's name. phase-ab declared it inline, so Postgres named it
-- "character_assets_role_check" (<table>_<column>_check). To verify BEFORE running:
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conrelid = 'public.character_assets'::regclass and contype = 'c';
-- If it carries another name, put that name in the "drop constraint if exists" line of step 3
-- (otherwise the old check simply stays next to the new one — harmless: the new one is stricter).
--
-- To check AFTER running:
--   select role, count(*) from public.character_assets group by role;         -- face / body / expressions only
--   select kind, folder, count(*) from public.wardrobe_items group by 1, 2;    -- the moved pictures
--   select id, name, default_outfit_id from public.characters;

begin;

-- 1 · the library and the default outfit (the approved plan's §1, verbatim)
create table public.wardrobe_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('outfit','background')),
  folder text not null default '' check (folder = '' or folder ~ '^[^/]+(/[^/]+)*$'),
  url text not null, name text, width int, height int,
  sort int not null default 0, created_at timestamptz not null default now()
);
create index wardrobe_items_user_idx on public.wardrobe_items (user_id, kind, folder, sort, created_at);
alter table public.wardrobe_items enable row level security;
create policy "own wardrobe read" on public.wardrobe_items for select using (auth.uid() = user_id);
grant select on public.wardrobe_items to authenticated; grant all on public.wardrobe_items to service_role;
alter table public.characters add column default_outfit_id uuid references public.wardrobe_items(id) on delete set null;
create index characters_default_outfit_idx on public.characters (default_outfit_id) where default_outfit_id is not null;

-- 2 · move every outfit / background asset into the library, in its character's folder
with folders as (
  select
    c.id as character_id,
    coalesce(
      nullif(
        btrim(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(c.name, '[\x01-\x1f\x7f-\x9f]', '', 'g'),  -- control characters
                '\.{2,}', '.', 'g'),                                      -- "..": one dot
              '[[:space:]]*/[[:space:]]*', '/', 'g'),                     -- spaces around "/"
            '/{2,}', '/', 'g'),                                           -- "//" → "/"
          '/ '),                                                          -- outer "/" and spaces
        ''),
      'character-' || left(c.id::text, 8)
    ) as folder
  from public.characters c
)
insert into public.wardrobe_items (id, user_id, kind, folder, url, name, width, height, sort, created_at)
select a.id, a.user_id, a.role, f.folder, a.url, a.name, a.width, a.height, a.sort, a.created_at
from public.character_assets a
join folders f on f.character_id = a.character_id
where a.role in ('outfit', 'background');

-- each character's current default outfit (the flagged one, else the first by sort), by url
update public.characters c
set default_outfit_id = d.item_id
from (
  select distinct on (a.character_id) a.character_id, w.id as item_id
  from public.character_assets a
  join public.characters ch on ch.id = a.character_id
  join public.wardrobe_items w on w.url = a.url and w.user_id = ch.user_id and w.kind = 'outfit'
  where a.role = 'outfit'
  order by a.character_id, a.is_default desc, a.sort, a.created_at, (w.id = a.id) desc
) d
where d.character_id = c.id;

delete from public.character_assets where role in ('outfit', 'background');

-- 3 · a character's own pictures are its three references
alter table public.character_assets drop constraint if exists character_assets_role_check;
alter table public.character_assets add constraint character_assets_role_check check (role in ('face','body','expressions'));

commit;
