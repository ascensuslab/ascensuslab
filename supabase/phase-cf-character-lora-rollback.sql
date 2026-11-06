-- ROLLBACK for phase-cf-character-lora.sql (2026-11-06, K2). FOR DANIEL TO REVIEW AND RUN — ONLY to undo phase-cf.
-- NOT APPLIED. (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- Drops characters.lora_name / lora_strength / lora_trigger and their checks — every character's Krea 2 LoRA is lost (the
-- characters and every other column stay; Krea 2 is then offered for nobody). The code tolerates the columns' absence
-- (src/lib/charactersServer.ts withLora: the reads go again without them — the thumbnail and the agency names kept; a `lora` write
-- answers "run supabase/phase-cf-character-lora.sql"). No file is touched. Idempotent.

begin;
alter table public.characters drop constraint if exists characters_lora_name_check;
alter table public.characters drop constraint if exists characters_lora_strength_check;
alter table public.characters drop constraint if exists characters_lora_trigger_check;
alter table public.characters drop column if exists lora_name;
alter table public.characters drop column if exists lora_strength;
alter table public.characters drop column if exists lora_trigger;
notify pgrst, 'reload schema';
commit;
