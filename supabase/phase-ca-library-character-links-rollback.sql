-- ROLLBACK for phase-ca-library-character-links.sql (2026-11-05, LB3). Drops the character links; the pictures stay as they
-- are (a link was a row beside the picture). The code tolerates the table's absence (the character folders show only each
-- character's default outfit; a link write answers 503 in words). Idempotent.

begin;
drop table if exists public.wardrobe_character_items;
commit;
