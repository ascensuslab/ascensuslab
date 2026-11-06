-- FOR DANIEL TO REVIEW AND RUN — phase-cc (2026-11-06): the Library's character links carry a PATH — which folder of hers (LB5)
-- APPLIED 2026-11-06 10:44Z on the production project (ufjvirqpzggpmxshkssd) by Fable (the features session) on Daniel's "apply" (2026-11-06, given in that session for this program's SQL); the daily backup of 2026-11-06 01:18Z confirmed first; the verify queries below answered as expected.
-- NOT APPLIED YET: Fable applies it on Daniel's "apply", on the production project (ufjvirqpzggpmxshkssd), after confirming a daily
-- backup (PITR is off). The APPLIED line goes above this one.
-- Idempotent: safe to run twice (add column if not exists; the check added only when it is not there). Rollback:
-- supabase/phase-cc-character-link-paths-rollback.sql.
--
-- Daniel, 2026-11-06: "the characters. They should have folder for raw and clean … raw images is just something you add, and clean
-- is then the images that we clean up … raw is completely raw and never displayed in characters … under clean we have then these
-- personalities … different styles … Any member can add or delete folders from the clean. Also, you can add folders to the raw."
-- A link (wardrobe_character_items — phase-ca) now says WHERE in her folders the picture sits: 'raw' (what is added — the default,
-- so the 196 links of today read 'raw'), 'clean' (what her character page shows), or a folder under either ('clean/gym girl',
-- 'raw/trip 3'). The key stays (item_id, character_id): a picture sits in ONE of her folders; a link moved to another folder of
-- hers is an UPDATE of its path (POST /api/wardrobe/links on conflict update — src/lib/wardrobeLinks.ts). Her EMPTY folders are
-- wardrobe_folders rows with the path 'character:<id>/clean/<name>' (no new table). The code tolerates this column missing: every
-- link reads 'raw', a link write to 'raw' works as before, a write to any other folder answers 503 "Character folders are not set
-- up yet — run supabase/phase-cc-character-link-paths.sql first."
-- The check mirrors src/lib/wardrobe.ts normalizeLinkPath: raw | clean, then names separated by "/" (none empty).

begin;

alter table public.wardrobe_character_items add column if not exists path text not null default 'raw';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'wardrobe_character_items_path_check'
       and conrelid = 'public.wardrobe_character_items'::regclass
  ) then
    alter table public.wardrobe_character_items
      add constraint wardrobe_character_items_path_check check (path ~ '^(raw|clean)(/[^/]+)*$');
  end if;
end $$;

-- the move (on conflict update) writes path / added_by / user_id: the service role's update grant (phase-ca granted select,
-- insert, delete)
grant update on public.wardrobe_character_items to service_role;

comment on column public.wardrobe_character_items.path is
  'phase-cc (LB5, 2026-11-06): the folder of hers the picture sits in — raw (the default: what is added), clean (what her character page shows), or a folder under either (clean/gym girl).';

commit;

-- Verify:
--   select path, count(*) from public.wardrobe_character_items group by 1 order by 1;           -- raw · 196 right after
--   select conname from pg_constraint where conname = 'wardrobe_character_items_path_check';     -- 1 row
--   select has_table_privilege('service_role', 'public.wardrobe_character_items', 'update');      -- t
