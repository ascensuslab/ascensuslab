-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-12-16 06:37Z with PR 480's deploy (his "yes" to shipping, 06:23Z; backup 12-16 01:22Z): 6 Generations
--   folders made, 146 pointers moved (Anna 6 · Aria 20 · Elena 1 · Isa 1 · Katzu 25 · Valentine 93), 2 to the Trash; 0 loose (verified).
-- SL1 · every character's Saved folder gets a "Generations" subfolder, and the outputs saved loose in a character's top
-- folder move into the Generations folder of the girl each was MADE FOR (Bartolic 2026-12-16 05:47Z, "ok thats good ig
-- lets do it like this" on the Saved logic proposal: "Build it all"; 05:54Z on the 21 Valentine outputs saved in Elena's
-- folder: "yeah do whatever u think is best" → they go to Valentine). The Studio's Save and the Feed's quick save already
-- start the picker on "<her folder>/Generations" (SS3, FG1), but the picker never makes folders (SP3), so until now every
-- output landed loose in her top folder.
-- Pointer moves only: no media, no generation row and no Trending save is touched; nothing is copied. Two of the
-- Valentine outputs in Elena's folder were saved twice (once in Valentine, once in Elena, 13 s apart): the Elena copy goes
-- to the Trash (restorable there) because the same output already lands in Valentine/Generations.
-- An output made for no character, or for one without a folder of her own, goes to the Generations folder it sits over.
-- A subfolder of supabase/ on purpose: it acts on production rows, never replayed on a copy. A second run changes
-- nothing (the folder is made only where none is there; a pointer moves only from a TOP folder, and only if the same
-- output is not in that Generations folder already; one pointer per output and folder).
-- The pointers, by id, with their old folder: docs/changes/2026-12-16-sl1-generations-records.md.
-- Rollback:
--   update public.saved_items set folder_id = <old folder id> where id in (<that folder's ids in the records file>);
--   the Trash row "2 saves from Elena (also in Valentine)" → Restore in the app's Trash;
--   delete from public.saved_folders g where g.name = 'Generations' and g.created_at >= '2026-12-16'
--    and not exists (select 1 from public.saved_items s where s.folder_id = g.id)
--    and not exists (select 1 from public.saved_folders k where k.parent_id = g.id);

begin;

-- 1 · her Generations folder (sort 0: the app lists a folder's subfolders by sort, then name)
insert into public.saved_folders (user_id, parent_id, name, sort)
select f.user_id, f.id, 'Generations', 0
  from public.saved_folders f
 where f.parent_id is null
   and f.character_id is not null
   and exists (select 1 from public.characters c where c.id = f.character_id)
   and not exists (select 1 from public.saved_folders g where g.parent_id = f.id and lower(trim(g.name)) = 'generations');

-- 2 · the two double-saves in Elena's top folder → the Trash (only while each still sits there and its twin is still
--     saved in Valentine's folder or her Generations)
select public.trash_delete(a.user_id, 'saved_items', 'saved_items', a.ids, '2 saves from Elena (also in Valentine)', null)
  from (select s.user_id, array_agg(s.id::text) as ids
          from public.saved_items s
          join public.saved_folders f on f.id = s.folder_id and f.parent_id is null
                                     and f.character_id = 'b990f6fe-fa50-4ce7-a401-861e0102e6e4'
         where s.id in ('2c2fb687-34b7-44bf-a408-39e13dc52638', 'ca26ddef-f312-4dd1-b236-6260fbb2da04')
           and exists (select 1 from public.saved_items t
                         join public.saved_folders v on v.id = t.folder_id
                        where t.user_id = s.user_id and t.generation_id = s.generation_id and t.id <> s.id
                          and (v.character_id = '22c3723c-eb50-47ec-9d88-a4d26c81e7aa'
                               or v.parent_id = (select id from public.saved_folders
                                                  where character_id = '22c3723c-eb50-47ec-9d88-a4d26c81e7aa')))
         group by s.user_id) a;

-- 3 · the loose outputs move: to the Generations folder of the girl the output was made for (her own folder, linked);
--     else to the Generations folder of the top folder they sit in. Trending saves stay where they are.
with plan as (
  select distinct on (s.user_id, coalesce(mine.id, here.id), s.generation_id)
         s.id, coalesce(mine.id, here.id) as target
    from public.saved_items s
    join public.saved_folders f on f.id = s.folder_id and f.user_id = s.user_id
                               and f.parent_id is null and f.character_id is not null
    join public.generations gen on gen.id = s.generation_id
    left join public.saved_folders hers on hers.user_id = s.user_id and hers.parent_id is null
                                       and hers.character_id = gen.character_id
    left join public.saved_folders mine on mine.parent_id = hers.id and mine.user_id = s.user_id
                                       and lower(trim(mine.name)) = 'generations'
    left join public.saved_folders here on here.parent_id = f.id and here.user_id = s.user_id
                                       and lower(trim(here.name)) = 'generations'
   where s.generation_id is not null
     and coalesce(mine.id, here.id) is not null
     and not exists (select 1 from public.saved_items x
                      where x.user_id = s.user_id and x.folder_id = coalesce(mine.id, here.id)
                        and x.generation_id = s.generation_id)
   order by s.user_id, coalesce(mine.id, here.id), s.generation_id, (s.folder_id = hers.id) desc, s.created_at
)
update public.saved_items s
   set folder_id = p.target
  from plan p
 where s.id = p.id;

commit;

-- check: per character folder, outputs left loose (0 expected) and what her Generations folder holds, by who it was made for
select f.name as folder,
       (select count(*) from public.saved_items s where s.folder_id = f.id and s.generation_id is not null) as loose_outputs,
       (select count(*) from public.saved_items s where s.folder_id = g.id) as in_generations,
       (select count(*) from public.saved_items s join public.generations gen on gen.id = s.generation_id
         where s.folder_id = g.id and gen.character_id is distinct from f.character_id) as made_for_someone_else
  from public.saved_folders f
  left join public.saved_folders g on g.parent_id = f.id and lower(trim(g.name)) = 'generations'
 where f.parent_id is null and f.character_id is not null
 order by f.name;
