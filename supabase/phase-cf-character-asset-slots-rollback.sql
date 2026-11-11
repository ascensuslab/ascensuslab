-- ROLLBACK for phase-cf-character-asset-slots.sql (2026-11-11, SL1). FOR DANIEL TO REVIEW AND RUN — ONLY to undo phase-cf.
-- NOT APPLIED. (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- Drops the slot index and checks, then the five columns — WHICH SLOT each reference sits in is lost (the rows stay: 01 stays her
-- face ★, 08 her body ★, the other slotted pictures stay extras with their slot's name as the label), every no-background copy's
-- URL is lost (the FILES stay on storage), and her height, turn and templates are lost (their files stay). No other table, row or
-- file is touched. The code tolerates the columns' absence (src/lib/charactersServer.ts: the reads go again without them — no
-- picture is in a slot; a slot or a copy is refused in words with a 409). Idempotent.

begin;
drop index if exists public.character_assets_one_slot;
alter table public.character_assets drop constraint if exists character_assets_slot_role_check;
alter table public.character_assets drop constraint if exists character_assets_slot_check;
alter table public.characters drop constraint if exists characters_height_cm_check;
alter table public.character_assets drop column if exists slot;
alter table public.character_assets drop column if exists nobg_url;
alter table public.characters drop column if exists height_cm;
alter table public.characters drop column if exists turn;
alter table public.characters drop column if exists templates;
notify pgrst, 'reload schema';
commit;
