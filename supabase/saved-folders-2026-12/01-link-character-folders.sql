-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-12-03 ~02:15Z on Bartolic's "apply" (02:14Z): the six links listed below; 6 folders linked (verified).
-- CF1 · the production account's existing character folders linked to their characters — the list Bartolic confirmed
-- (2026-12-03). Needs 2026-12-03-saved-character-folders.sql first. A subfolder of supabase/ on purpose: production ids,
-- never replayed on a copy. Only folders that are free and top-level are linked; a second run changes nothing.
-- Rollback: update public.saved_folders set character_id = null where id in (<the ids below>);

update public.saved_folders f
   set character_id = m.character_id, updated_at = now()
  from (values
    ('d3d20183-194e-4add-a18e-35b863bbc183'::uuid, 'bb767d08-7ecf-48e6-995b-06ff2ac7f056'::uuid), -- Anna      → Anna Lush
    ('fc012841-925e-4281-ac4d-f9de30361f52'::uuid, '1df11479-d68b-4e06-ae70-23a7cb250a59'::uuid), -- Aria      → Aria (new, 12-01)
    ('2646f671-963f-4dea-9075-1dd4dfe9dcbf'::uuid, 'b990f6fe-fa50-4ce7-a401-861e0102e6e4'::uuid), -- Elena     → Elena
    ('eb32583e-cf84-47d1-93bf-3eaeb61f32ba'::uuid, '074243ff-364a-41ea-ba00-142b52f75acf'::uuid), -- Isa       → Isa
    ('bccb5b59-589b-4d59-a47a-c2b9ecb0fdca'::uuid, 'd280a78b-e435-49f6-85c1-67c5633ce1b1'::uuid), -- Katzu     → Katzu
    ('e8b75d98-6820-449f-abc5-e6210586917a'::uuid, '22c3723c-eb50-47ec-9d88-a4d26c81e7aa'::uuid)  -- Valentine → Valentine
  ) as m(folder_id, character_id)
 where f.id = m.folder_id
   and f.parent_id is null
   and f.character_id is null
   and not exists (select 1 from public.saved_folders o where o.character_id = m.character_id);

-- check: the six links
select f.name as folder, c.name as character from public.saved_folders f join public.characters c on c.id = f.character_id order by f.name;
