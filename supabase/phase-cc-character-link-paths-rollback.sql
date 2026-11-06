-- ROLLBACK for phase-cc-character-link-paths.sql (2026-11-06, LB5). Drops the links' path (every link reads 'raw' again — the code
-- tolerates the column missing: a link write to any folder but Raw answers 503 in words). The links themselves stay; her empty
-- folders' wardrobe_folders rows ('character:<id>/…') stay too (harmless rows; delete them by hand if wanted). Idempotent.

begin;
alter table public.wardrobe_character_items drop constraint if exists wardrobe_character_items_path_check;
alter table public.wardrobe_character_items drop column if exists path;
commit;
