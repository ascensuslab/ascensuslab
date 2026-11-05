-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-05 07:42:44Z by Fable on Daniel's "apply" (07:41Z): generations 7 · characters 8 · character_assets 51 ·
-- character_agency_names 8 · outfit_picks 182 · saved_folders 12 · saved_items 1 633 · wardrobe_folders 2 · wardrobe_items 342 ·
-- wardrobe_uses 0 moved; admin keeps 4 002 generations; a daily backup COMPLETED 01:18Z confirmed first; the moved ids in
-- opus5-changes/2026-11-05-admin-content-to-team/08-moved-ids.json.
-- team-2026-11 · 08 · the `admin` account's CHARACTERS, SAVED and LIBRARY move into the team account (Daniel, 2026-11-05 07:36Z:
-- "put just all characters + saved + library from admin to there" — "there" = the team, `team@ascensuslab.com`, "Ascensus Lab").
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never moves accounts.
--
-- What it does, in one transaction (user_id → the team's id; the rows keep their ids; files never move — the stored URLs keep
-- admin's id in their path and stay valid on our storage):
--   characters · character_assets · character_agency_names · outfit_picks        (the characters and what hangs on them)
--   saved_folders · saved_items                                                   (the Saved page — 1 626 trending pointers,
--                                                                                  7 outputs, 12 folders incl. the system Trash)
--   + the 7 generations those 7 saved outputs point at                            (so the team's Saved page can show them —
--                                                                                  an output is read from its generation row)
--   wardrobe_folders · wardrobe_items · wardrobe_uses                             (the Library — 342 pictures, 2 folders, 0 uses)
-- NOT moved: admin's other generations (4 002), workflow runs / steps / workflows, reviews, bulk / carousel legacy, templates,
-- the per-person tables (api_tokens, agent_*, provider_keys). Consequence to know: admin's History keeps its generations, but
-- their characters now belong to the team, so admin's own Feed / History tiles lose the character they were made with.
-- The team holds 0 rows in every table touched (counted 2026-11-05 07:37Z), so no unique rule can clash (saved_folders'
-- (user_id, system) Trash; wardrobe_items (user_id, url); wardrobe_folders (user_id, path); character_agency_names
-- (user_id, name_lower)). Idempotent: a second run moves 0 rows. The moved ids are kept in
-- opus5-changes/2026-11-05-admin-content-to-team/08-moved-ids.json: the rollback is `update <table> set user_id = <admin>
-- where id = any(<ids>)` per table (character_agency_names by character_id; wardrobe_uses by item_id).
-- (PITR is OFF on the project: a daily backup COMPLETED 2026-11-05 01:18Z was confirmed before the run.)

begin;

do $$
declare
  a uuid := (select id from auth.users where email = 'admin@ascensuslab.com');
  t uuid := (select id from auth.users where email = 'team@ascensuslab.com');
  tbl text;
  n bigint;
begin
  if a is null then raise exception 'the admin login was not found'; end if;
  if t is null then raise exception 'the team login was not found'; end if;
  if a = t then raise exception 'admin and team resolve to the same user'; end if;

  -- the 7 generations the saved outputs point at (first: saved_items moves next and the pointer must resolve for the team)
  update public.generations g set user_id = t
   where g.user_id = a
     and g.id in (select s.generation_id from public.saved_items s where s.user_id = a and s.generation_id is not null);
  get diagnostics n = row_count;
  raise notice 'generations (saved outputs): % row(s) moved to the team', n;

  foreach tbl in array array['characters', 'character_assets', 'character_agency_names', 'outfit_picks',
                             'saved_folders', 'saved_items',
                             'wardrobe_folders', 'wardrobe_items', 'wardrobe_uses'] loop
    execute format('update public.%I set user_id = $1 where user_id = $2', tbl) using t, a;
    get diagnostics n = row_count;
    raise notice '%: % row(s) moved to the team', tbl, n;
  end loop;
end $$;

commit;

-- Check (both 0 for admin, the counts above for the team):
--   select (select count(*) from public.characters where user_id = (select id from auth.users where email = 'admin@ascensuslab.com')) as admin_chars,
--          (select count(*) from public.characters where user_id = (select id from auth.users where email = 'team@ascensuslab.com')) as team_chars,
--          (select count(*) from public.saved_items where user_id = (select id from auth.users where email = 'team@ascensuslab.com')) as team_saved,
--          (select count(*) from public.wardrobe_items where user_id = (select id from auth.users where email = 'team@ascensuslab.com')) as team_library;
