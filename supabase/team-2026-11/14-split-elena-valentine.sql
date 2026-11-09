-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on his word
-- APPLIED 2026-11-09 12:32:34Z by Fable on Daniel's "split elena and valentine into 2 separate models please" (a first run at 12:31:23Z was refused by the agency-name sync trigger and rolled back — nothing written; the order fixed): Elena = b990f6fe (the old row: 10 pictures, 62 links, 1 326 generations), Valentine = 22c3723c (new: 10 copied pictures, 62 links, 0 generations); the name rows elena → b990f6fe, valentine → 22c3723c.
-- NOT APPLIED YET. The APPLIED line goes above this one.
-- team-2026-11 · 14 · "split elena and valentine into 2 separate models please" (Daniel, 2026-11-09). The team's character
-- "elena/valentine" (b990f6fe-fa50-4ce7-a401-861e0102e6e4) is ONE face with TWO agency names (Elena, Valentine — the same ten reference pictures). The split:
--   • the existing row stays and becomes "Elena" (agency name Elena) — it keeps its id, so the 1 326 generations, 391 runs, 47 outfit picks
--     and the Library links made under the merged name stay with her (the history names both agency names in its params and cannot be
--     told apart — Daniel knows);
--   • a NEW character "Valentine" (22c3723c-eb50-47ec-9d88-a4d26c81e7aa) gets COPIES of the ten pictures (copied in R2 by Fable before this runs, under the team's own
--     prefix characters/561c2781-1ac1-4914-8501-82ccb4669f37/22c3723c-eb50-47ec-9d88-a4d26c81e7aa/refs/ — the originals untouched), the same settings / gender / notes, the agency name Valentine
--     (the character_agency_names row moves), the avatar (her copied default face), and the same 62 Library links (path 'clean').
-- Guarded: the merged row must exist with both names and exactly 10 pictures and 62 links, else nothing is written. Idempotent: a second
-- run finds Valentine present and stops. Rows only — no file is deleted or moved.
begin;
do $$
declare n int;
begin
  if exists (select 1 from public.characters where id = '22c3723c-eb50-47ec-9d88-a4d26c81e7aa') then raise notice 'Valentine already exists — nothing to do'; return; end if;
  select count(*) into n from public.characters where id = 'b990f6fe-fa50-4ce7-a401-861e0102e6e4' and name = 'elena/valentine' and agency_names @> array['Elena','Valentine'];
  if n <> 1 then raise exception 'the merged character is not as expected (% rows) — stopped', n; end if;
  select count(*) into n from public.character_assets where character_id = 'b990f6fe-fa50-4ce7-a401-861e0102e6e4'; if n <> 10 then raise exception '% pictures, expected 10 — stopped', n; end if;
  select count(*) into n from public.wardrobe_character_items where character_id = 'b990f6fe-fa50-4ce7-a401-861e0102e6e4'; if n <> 62 then raise exception '% links, expected 62 — stopped', n; end if;

  -- Elena FIRST: the sync trigger (characters_agency_names_sync) rebuilds her name rows from the array, which frees "valentine";
  -- the same trigger then refuses a name held by another character — so Valentine's insert must come after this.
  update public.characters set name = 'Elena', agency_names = array['Elena'], updated_at = now() where id = 'b990f6fe-fa50-4ce7-a401-861e0102e6e4';
  if exists (select 1 from public.character_agency_names where name_lower = 'valentine') then raise exception 'valentine still held — stopped'; end if;

  -- Valentine (the trigger writes her agency-name row)
  insert into public.characters (id, user_id, name, gender, template_id, notes, extra, settings, created_at, updated_at, default_outfit_id, avatar_url, agency_names, created_by)
  select '22c3723c-eb50-47ec-9d88-a4d26c81e7aa', user_id, 'Valentine', gender, template_id, notes, extra, settings, now(), now(), default_outfit_id, 'https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/22c3723c-eb50-47ec-9d88-a4d26c81e7aa/refs/1790417001810-5925d96b.png', array['Valentine'], created_by
    from public.characters where id = 'b990f6fe-fa50-4ce7-a401-861e0102e6e4';


  insert into public.character_assets (id, character_id, user_id, role, url, name, width, height, is_default, sort, for_use, label, added_by) values
    (gen_random_uuid(), '22c3723c-eb50-47ec-9d88-a4d26c81e7aa', '561c2781-1ac1-4914-8501-82ccb4669f37', 'face', 'https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/22c3723c-eb50-47ec-9d88-a4d26c81e7aa/refs/1790416959441-3545467b.png', 'Frame 44.png', 1494, 2560, false, 0, 'any', null, null),
    (gen_random_uuid(), '22c3723c-eb50-47ec-9d88-a4d26c81e7aa', '561c2781-1ac1-4914-8501-82ccb4669f37', 'expressions', 'https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/22c3723c-eb50-47ec-9d88-a4d26c81e7aa/refs/1790416964802-94a231f7.png', 'ChatGPT Image 23. sep. 2026, 17_58_31 2.png', 1198, 649, false, 0, 'any', null, null),
    (gen_random_uuid(), '22c3723c-eb50-47ec-9d88-a4d26c81e7aa', '561c2781-1ac1-4914-8501-82ccb4669f37', 'body', 'https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/22c3723c-eb50-47ec-9d88-a4d26c81e7aa/refs/1790416968177-d35b12a8.png', 'Frame 45 (1).png', 2357, 2560, true, 0, 'any', null, null),
    (gen_random_uuid(), '22c3723c-eb50-47ec-9d88-a4d26c81e7aa', '561c2781-1ac1-4914-8501-82ccb4669f37', 'face', 'https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/22c3723c-eb50-47ec-9d88-a4d26c81e7aa/refs/1790417001810-5925d96b.png', 'ChatGPT Image 23. sep. 2026, 17_58_31 1-Photoroom 1.png', 1362, 1471, true, 1, 'any', null, null),
    (gen_random_uuid(), '22c3723c-eb50-47ec-9d88-a4d26c81e7aa', '561c2781-1ac1-4914-8501-82ccb4669f37', 'expressions', 'https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/22c3723c-eb50-47ec-9d88-a4d26c81e7aa/refs/1790417009924-5a092c73.png', 'ChatGPT Image 23. sep. 2026, 17_58_31 copy.png', 1198, 1313, false, 1, 'any', null, null),
    (gen_random_uuid(), '22c3723c-eb50-47ec-9d88-a4d26c81e7aa', '561c2781-1ac1-4914-8501-82ccb4669f37', 'body', 'https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/22c3723c-eb50-47ec-9d88-a4d26c81e7aa/refs/1791213130055-a2fef806.png', '5f900ecf3bd843f99747bda17dc8b2e4.png', 1964, 2134, false, 1, 'any', null, null),
    (gen_random_uuid(), '22c3723c-eb50-47ec-9d88-a4d26c81e7aa', '561c2781-1ac1-4914-8501-82ccb4669f37', 'expressions', 'https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/22c3723c-eb50-47ec-9d88-a4d26c81e7aa/refs/1790430653410-ab1b76e7.png', 'Frame 46.png', 1256, 625, true, 2, 'any', null, null),
    (gen_random_uuid(), '22c3723c-eb50-47ec-9d88-a4d26c81e7aa', '561c2781-1ac1-4914-8501-82ccb4669f37', 'expressions', 'https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/22c3723c-eb50-47ec-9d88-a4d26c81e7aa/refs/1790679220667-07105547.png', 'ChatGPT Image 28. sep. 2026, 21_59_14.png', 1254, 1254, false, 3, 'any', null, null),
    (gen_random_uuid(), '22c3723c-eb50-47ec-9d88-a4d26c81e7aa', '561c2781-1ac1-4914-8501-82ccb4669f37', 'expressions', 'https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/22c3723c-eb50-47ec-9d88-a4d26c81e7aa/refs/1791737560369-dabf3de7.png', 'IMAGES · expressions (28 Sep) — Qwen swaps + carousels', null, null, false, 4, 'any', null, null),
    (gen_random_uuid(), '22c3723c-eb50-47ec-9d88-a4d26c81e7aa', '561c2781-1ac1-4914-8501-82ccb4669f37', 'expressions', 'https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/22c3723c-eb50-47ec-9d88-a4d26c81e7aa/refs/1791737564656-35d2def1.png', 'VIDEO · expressions (Frame 46) — Wan videos', null, null, false, 5, 'any', null, null);


  insert into public.wardrobe_character_items (item_id, character_id, user_id, added_by, added_at, path)
  select item_id, '22c3723c-eb50-47ec-9d88-a4d26c81e7aa', user_id, added_by, now(), path from public.wardrobe_character_items where character_id = 'b990f6fe-fa50-4ce7-a401-861e0102e6e4';

  raise notice 'split done: Elena = b990f6fe-fa50-4ce7-a401-861e0102e6e4, Valentine = 22c3723c-eb50-47ec-9d88-a4d26c81e7aa (% pictures, % links copied)', 10, 62;
end $$;
commit;
-- Verify (read only):
--   select id, name, agency_names, (select count(*) from public.character_assets a where a.character_id = c.id) as pictures,
--          (select count(*) from public.wardrobe_character_items l where l.character_id = c.id) as links
--     from public.characters c where id in ('b990f6fe-fa50-4ce7-a401-861e0102e6e4', '22c3723c-eb50-47ec-9d88-a4d26c81e7aa');
--   select name_lower, character_id from public.character_agency_names where name_lower in ('elena', 'valentine');
