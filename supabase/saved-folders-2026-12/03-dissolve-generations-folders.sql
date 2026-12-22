-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-12-21 15:36Z on the Pro project by a Claude thread on Bartolic's "apply" (15:28Z), after PR 536 went live
--   (Deploy run 50834591622, 15:35Z) and the 2026-12-21 01:22Z daily backup was confirmed: 102 pointers moved, 6 folders
--   removed; checks: 0 Generations folders left, 0 pointers in one.
-- (Was: NOT APPLIED YET, written 2026-12-21.) Run it AFTER the SL7 code is live (the code no longer
--   treats a folder named Generations as anything special; run before it, the Studio's Save simply opens on her own folder).
-- SL7 · no Generations folders: every output saved in a character's "Generations" folder moves OUT of it — into the content
-- folder of the reel it was made from when that reel is saved in her folders, otherwise up into her own folder — and the
-- Generations folders, now empty, are removed. (Bartolic 2026-12-21: "the team doesn't really like that we have a generations
-- folder … I think what makes sense is that we have our folders like Anna Branding, RealUniGirl, ViroReels … and we just save
-- the generations inside those folders, and then when we go into saved, we have the filter to filter through generated and
-- original saved content" — and, on the proposal "each item moves into the content folder of the reel it was made from when
-- that's known, and otherwise up into the girl's folder; then the empty Generations folders are removed. Nothing is deleted,
-- only moved": "ok go show me the design after".)
-- Pointer moves only: no media, no generation row, no Trending save is touched; nothing is copied. A pointer keeps its
-- saved_by, note, sort, created_at and media_index; only folder_id changes.
-- "The reel it was made from": generations.run_id → workflow_runs.params.originals ("<item id>#<n>", OG1) → the reel's own
-- save in her folder or any folder below it (never a Generations folder) — the folder holding most of them, a tie → the
-- newest save there (the app's own rule: store.homeInside). No such reel saved (most outputs start from Trending directly)
-- → her own top folder.
-- A pointer whose output is ALREADY saved in the target folder stays where it is (and so does its folder): the check below
-- lists it; none expected (dry run on 2026-12-21: 0).
-- A subfolder of supabase/ on purpose: it acts on production rows, never replayed on a copy. A second run changes nothing
-- (no Generations folder is left to read).
-- Dry run on production 2026-12-21 (read only): 6 Generations folders · 101 pointers → Anna 6 · Aria 20 · Isa 1 · Katzu 25 ·
-- Valentine 46 up into her folder, 1 into Valentine/Playback, 1 into Valentine/Talking, 1 into Elena/Biker girl.
-- The pointers (by id, old → new folder) and the six folder rows: docs/changes/2026-12-21-saved-no-generations-records.md.
-- Rollback:
--   re-make the six folders (the records file lists their rows), then
--   update public.saved_items set folder_id = <the Generations folder id> where id in (<that folder's ids in the records file>);

begin;

with recursive
-- 1 · every "Generations" folder directly under a character's own (top-level, linked) folder
gen_folders as (
  select g.id as gen_folder, g.parent_id as her_id, g.user_id
    from public.saved_folders g
    join public.saved_folders p on p.id = g.parent_id and p.parent_id is null and p.character_id is not null
   where lower(btrim(g.name)) = 'generations'
),
-- 2 · her folder and every folder below it (a Generations folder never counts)
subtree as (
  select her_id as root, her_id as id from gen_folders group by her_id
  union all
  select st.root, c.id
    from subtree st
    join public.saved_folders c on c.parent_id = st.id
   where lower(btrim(c.name)) <> 'generations'
),
-- 3 · the outputs saved in those folders
gen_items as (
  select s.id as save_id, s.user_id, s.generation_id, gf.her_id
    from public.saved_items s
    join gen_folders gf on gf.gen_folder = s.folder_id
   where s.generation_id is not null
),
-- 4 · the reels each was made from (the run's originals, "<item id>#<n>" → the item id)
srcs as (
  select distinct gi.save_id, gi.her_id, regexp_replace(o.v, '#\d+$', '') as item_id
    from gen_items gi
    join public.generations gen on gen.id = gi.generation_id
    join public.workflow_runs r on r.id::text = gen.run_id::text
   cross join lateral jsonb_array_elements_text(
          case when jsonb_typeof(r.params->'originals') = 'array' then r.params->'originals' else '[]'::jsonb end) as o(v)
),
-- 5 · where those reels are saved inside her folders: the folder holding most, a tie → the newest save there
held as (
  select sr.save_id, si.folder_id, count(*) as n, max(si.created_at) as at
    from srcs sr
    join public.saved_items si on si.item_id = sr.item_id
    join subtree st on st.root = sr.her_id and st.id = si.folder_id
   group by sr.save_id, si.folder_id
),
best as (
  select distinct on (save_id) save_id, folder_id
    from held
   order by save_id, n desc, at desc
),
plan as (
  select gi.save_id, gi.user_id, gi.generation_id, coalesce(b.folder_id, gi.her_id) as target
    from gen_items gi
    left join best b on b.save_id = gi.save_id
)
update public.saved_items s
   set folder_id = p.target
  from plan p
 where s.id = p.save_id
   and not exists (select 1 from public.saved_items x
                    where x.user_id = p.user_id and x.folder_id = p.target and x.generation_id = p.generation_id);

-- 6 · the Generations folders left EMPTY (no pointer, no subfolder) are removed; one that still holds something stays
delete from public.saved_folders g
 using public.saved_folders p
 where p.id = g.parent_id and p.parent_id is null and p.character_id is not null
   and lower(btrim(g.name)) = 'generations'
   and not exists (select 1 from public.saved_items s where s.folder_id = g.id)
   and not exists (select 1 from public.saved_folders k where k.parent_id = g.id);

commit;

-- check: Generations folders left (0 expected), the pointers still in one (0), and per character folder what sits loose in it
select 'generations folders left' as what, count(*) as n
  from public.saved_folders where lower(btrim(name)) = 'generations'
union all
select 'pointers still in one', count(*)
  from public.saved_items s join public.saved_folders f on f.id = s.folder_id and lower(btrim(f.name)) = 'generations';

select f.name as folder,
       (select count(*) from public.saved_items s where s.folder_id = f.id and s.generation_id is not null) as generations_loose_in_her_folder,
       (select count(*) from public.saved_items s where s.folder_id = f.id and s.item_id is not null) as reels_loose_in_her_folder
  from public.saved_folders f
 where f.parent_id is null and f.character_id is not null
 order by f.name;
