-- ROLLBACK for phase-cd-character-assets-added-by.sql (2026-11-06, WD1). FOR DANIEL TO REVIEW AND RUN — ONLY to undo phase-cd.
-- NOT APPLIED. (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- Drops character_assets.added_by — WHO ADDED each reference is lost (the pictures and every other column stay). The code
-- tolerates the column's absence (src/lib/charactersServer.ts: the reads go again without it — no "Added by" in her
-- references' lightbox; the insert goes again without the stamp, once, with a server warning). No file is touched. Idempotent.

begin;
alter table public.character_assets drop column if exists added_by;
notify pgrst, 'reload schema';
commit;
