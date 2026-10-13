-- Phase AQ — a character's agency names (2026-10-12, Hairline U5; docs/HAIRLINE_PLAN.md D14; round 7 CHANGES §9
-- "Agency names row + picker").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. A second run changes nothing (if-not-exists / or-replace; the backfill runs only on the first
-- run — steps 0 and 4).
--
-- The agency knows our characters by its own model names ("Valentine", "Aria"); a character carries the list:
--   characters.agency_names   text[] not null default '{}' — the names, as the agency spells them, in the order
--                             added. Trimmed, 1–80 characters each, no case-insensitive duplicate, at most 50.
-- D14: one name belongs to AT MOST ONE character per user, case-insensitively. A unique index cannot reach inside
-- an array, so the rule lives in a helper table kept by a trigger (the simpler of the two options in the brief — an
-- expression index cannot do it, and the array stays the one thing the app and the trending code read):
--   character_agency_names(user_id, name_lower, character_id) — primary key (user_id, name_lower). The trigger on
--   characters rewrites a character's rows whenever its agency_names (or user_id) change; a name already on
--   another of the user's characters fails the write with SQLSTATE 23505 and the message
--   'agency name "<name>" is on another character' (detail = that character's id). Deleting a character cascades.
-- Reads: the app reads characters.agency_names (select-own RLS unchanged); the helper table is select-own too.
--
-- To check AFTER running:
--   select name, agency_names from public.characters order by user_id, created_at;
--   select * from public.character_agency_names order by user_id, name_lower;

begin;

-- 0 · remember whether this is the first run (the column is not there yet): only then does step 4 fill anything,
--     so a second run never refills a list the user emptied on purpose. (set_config(…, true) = this transaction only.)
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'characters' and column_name = 'agency_names'
  ) then
    perform set_config('realstagram.aq_first_run', '1', true);
  end if;
end $$;

-- 1 · the column
alter table public.characters add column if not exists agency_names text[] not null default '{}';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'characters_agency_names_max_check') then
    alter table public.characters add constraint characters_agency_names_max_check
      check (cardinality(agency_names) <= 50);
  end if;
end $$;
comment on column public.characters.agency_names is
  'phase-aq: the agency''s model names for this character (D14), as the agency spells them; unique per user case-insensitively through character_agency_names (trigger).';

-- 2 · the helper table that enforces "one name → at most one character per user"
create table if not exists public.character_agency_names (
  user_id uuid not null references auth.users(id) on delete cascade,
  name_lower text not null,
  character_id uuid not null references public.characters(id) on delete cascade,
  primary key (user_id, name_lower)
);
create index if not exists character_agency_names_character_idx on public.character_agency_names (character_id);
alter table public.character_agency_names enable row level security;
drop policy if exists "own agency names read" on public.character_agency_names;
create policy "own agency names read" on public.character_agency_names for select using (auth.uid() = user_id);
grant select on public.character_agency_names to authenticated;
grant all on public.character_agency_names to service_role;
comment on table public.character_agency_names is
  'phase-aq: kept by the characters_agency_names triggers — one row per (user, lower(name)); the primary key is D14''s rule.';

-- 3 · the triggers: BEFORE cleans the list (trim, drop blanks, drop case-insensitive repeats keeping the first
--     spelling, refuse a name over 80); AFTER rewrites the helper rows and refuses a name another character holds.
create or replace function public.characters_agency_names_clean() returns trigger
language plpgsql as $$
declare
  n text;
  out_names text[] := '{}';
begin
  foreach n in array coalesce(new.agency_names, '{}') loop
    n := btrim(n);
    if n is null or n = '' then continue; end if;
    if char_length(n) > 80 then
      raise exception using errcode = '23514', message = format('agency name "%s…" is over 80 characters', left(n, 40));
    end if;
    if not exists (select 1 from unnest(out_names) x where lower(x) = lower(n)) then
      out_names := out_names || n;
    end if;
  end loop;
  new.agency_names := out_names;
  return new;
end $$;

create or replace function public.characters_agency_names_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  clash record;
begin
  select c.name_lower, c.character_id into clash
    from public.character_agency_names c
   where c.user_id = new.user_id
     and c.character_id <> new.id
     and c.name_lower in (select lower(x) from unnest(new.agency_names) x)
   limit 1;
  if found then
    raise exception using errcode = '23505',
      message = format('agency name "%s" is on another character', clash.name_lower),
      detail = clash.character_id::text;
  end if;
  delete from public.character_agency_names where character_id = new.id;
  insert into public.character_agency_names (user_id, name_lower, character_id)
    select new.user_id, lower(x), new.id from unnest(new.agency_names) x;
  return null;
end $$;

drop trigger if exists characters_agency_names_clean on public.characters;
create trigger characters_agency_names_clean
  before insert or update of agency_names on public.characters
  for each row execute function public.characters_agency_names_clean();

drop trigger if exists characters_agency_names_sync on public.characters;
create trigger characters_agency_names_sync
  after insert or update of agency_names, user_id on public.characters
  for each row execute function public.characters_agency_names_sync();

-- 4 · backfill: today the trending code matches a character by its NAME while this column is missing
--     (src/lib/trending/marks.ts agencyNamesOf; e.g. "Aria" = the agency's model "Aria" — the Done tiles live today).
--     Once the column exists an empty list means "known by none", so each character starts with its own name, which
--     keeps today's matches exactly. A name the agency does not list shows with the faint dot ("not on the agency's
--     list") and goes with one click. Only on the first run (step 0); a name two of a user's characters share (case
--     aside) is skipped for both, so the run never fails.
--     (To start every list empty instead, delete this step before running.)
update public.characters ch
   set agency_names = array[btrim(ch.name)]
 where coalesce(current_setting('realstagram.aq_first_run', true), '') = '1'
   and ch.agency_names = '{}'
   and btrim(ch.name) <> '' and char_length(btrim(ch.name)) <= 80
   and not exists (select 1 from public.character_agency_names a where a.character_id = ch.id)
   and not exists (
     select 1 from public.characters o
      where o.user_id = ch.user_id and o.id <> ch.id and lower(btrim(o.name)) = lower(btrim(ch.name)))
   and not exists (
     select 1 from public.character_agency_names a
      where a.user_id = ch.user_id and a.name_lower = lower(btrim(ch.name)));

commit;
