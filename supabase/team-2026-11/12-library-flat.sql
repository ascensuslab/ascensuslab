-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-06 10:44Z on the production project (ufjvirqpzggpmxshkssd) by Fable (the features session) on Daniel's "apply" (2026-11-06, given in that session for this program's SQL); the daily backup of 2026-11-06 01:18Z confirmed first; the verify queries below answered as expected.
-- NOT APPLIED YET. The APPLIED line goes above this one.
-- team-2026-11 · 12 · the Library goes flat (LB5, 2026-11-06 — docs/LIBRARY.md "Flat (LB5)"; docs/changes/2026-11-06-library-flat-lb5.md).
-- Daniel, 2026-11-06: "remove all the folders … everything that we already have is under that folder. And it's just added under tags …
-- delete all the folders that we already have. Like, there's like folder misc, and then it's weird."
-- In this order, all accounts (every row today is the team's — 561c2781-…):
--   1. the character-named pictures become RAW links of those characters (they are pictures OF them — "our direction"): the 13 in
--      'outfits/elena and valentine' → elena/valentine (b990f6fe-…), the 2 in 'props/anna' → Anna Lush (bb767d08-…); user_id = the
--      row's, added_by = Daniel's person (9834611f-…), path 'raw'; on conflict do nothing (a link already there stays where it is).
--      The path is written only when phase-cc is applied (the column exists); before it the link is made without one — the same
--      meaning: every link reads 'raw' until phase-cc, which adds the column with the default 'raw'. (Not skipped: step 2 erases
--      the folder names this step reads, so a skipped step 1 could never be made up.)
--   2. flatten: every picture's folder = its kind's top ('outfits' / 'backgrounds' / 'props') — except 'props/references' (LB2's
--      references keep their folder: uploadClient files there); the one outfit-kind row in 'props' → 'outfits'.
--   3. the picture folders' empty rows go: wardrobe_folders where path not like 'character:%' (the 5 rows of today).
-- Prints the counts it changed (RAISE NOTICE). Rows only — never a file, never a picture (originals are sacred; the R2 files never
-- move: a picture's URL is not its folder). Idempotent: a second run changes 0 (step 1 on conflict do nothing; 2 and 3 find nothing).
-- Dry run first (read only):
--   select folder, kind, count(*) from public.wardrobe_items group by 1, 2 order by 1, 2;
--   select count(*) from public.wardrobe_items where folder in ('outfits/elena and valentine', 'props/anna');   -- 15
--   select path from public.wardrobe_folders order by 1;                                                         -- the 5 rows

begin;
do $$
declare
  n bigint;
  has_path boolean;
  daniel constant uuid := '9834611f-1c9d-4374-b6cb-e2c761cec2c4';
begin
  -- 1. the character-named pictures → raw links (only once phase-cc is applied)
  select exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'wardrobe_character_items' and column_name = 'path'
  ) into has_path;
  if has_path then
    execute $q$
      insert into public.wardrobe_character_items (item_id, character_id, user_id, added_by, path)
      select w.id, c.id, w.user_id, $1, 'raw'
        from public.wardrobe_items w
        join public.characters c on c.user_id = w.user_id
         and c.id = case w.folder
                      when 'outfits/elena and valentine' then 'b990f6fe-fa50-4ce7-a401-861e0102e6e4'::uuid
                      when 'props/anna' then 'bb767d08-7ecf-48e6-995b-06ff2ac7f056'::uuid
                    end
       where w.folder in ('outfits/elena and valentine', 'props/anna')
      on conflict (item_id, character_id) do nothing
    $q$ using daniel;
  else
    insert into public.wardrobe_character_items (item_id, character_id, user_id, added_by)
    select w.id, c.id, w.user_id, daniel
      from public.wardrobe_items w
      join public.characters c on c.user_id = w.user_id
       and c.id = case w.folder
                    when 'outfits/elena and valentine' then 'b990f6fe-fa50-4ce7-a401-861e0102e6e4'::uuid
                    when 'props/anna' then 'bb767d08-7ecf-48e6-995b-06ff2ac7f056'::uuid
                  end
     where w.folder in ('outfits/elena and valentine', 'props/anna')
    on conflict (item_id, character_id) do nothing;
  end if;
  get diagnostics n = row_count;
  raise notice '1. % raw link(s) made (elena/valentine ← outfits/elena and valentine, Anna Lush ← props/anna; the path column %)', n,
    case when has_path then 'written' else 'not there yet — they read raw' end;

  -- 2. flatten: every picture in its kind's top folder (the references stay in props/references)
  update public.wardrobe_items w
     set folder = case w.kind when 'outfit' then 'outfits' when 'background' then 'backgrounds' else 'props' end
   where w.folder <> case w.kind when 'outfit' then 'outfits' when 'background' then 'backgrounds' else 'props' end
     and w.folder <> 'props/references';
  get diagnostics n = row_count;
  raise notice '2. % picture(s) moved to their kind''s top folder', n;

  -- 3. the picture folders' rows (her folders' rows — character:… — stay)
  delete from public.wardrobe_folders where path not like 'character:%';
  get diagnostics n = row_count;
  raise notice '3. % folder row(s) deleted', n;
end $$;
commit;

-- Verify:
--   select folder, kind, count(*) from public.wardrobe_items group by 1, 2 order by 1, 2;   -- outfits / backgrounds / props (+ props/references)
--   select count(*) from public.wardrobe_folders where path not like 'character:%';          -- 0
--   select character_id, path, count(*) from public.wardrobe_character_items group by 1, 2;   -- + 13 / + 2 raw
