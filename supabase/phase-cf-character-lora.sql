-- FOR DANIEL TO REVIEW AND RUN — phase-cf (2026-11-06): her Krea 2 LoRA on the character, BY NAME (three nullable columns + checks — K2).
-- NOT APPLIED YET: Fable applies it on Daniel's "apply", on the production project (ufjvirqpzggpmxshkssd), after confirming a
-- daily backup (PITR is off) — BEFORE K2's code deploys (additive columns are harmless ahead of the code). The APPLIED line goes above this one.
-- Idempotent: safe to run twice (add column if not exists; the checks guarded by pg_constraint lookups). Rollback:
-- supabase/phase-cf-character-lora-rollback.sql. The code tolerates the columns missing until this runs (src/lib/charactersServer.ts
-- withLora: the character reads go again without them — the thumbnail and the agency names kept; a `lora` write answers
-- "run supabase/phase-cf-character-lora.sql").
--
-- Daniel, 2026-10-31: "krea2 require[s] a lora so its not available for all". 2026-11-06: "the goal is to just put Anna and … Katzu"
-- → "actually, no … only the character LoRAs that are available" — the LoRAs are BAKED into the Krea 2 worker's image
-- (diobrando0/krea2-worker) and picked by name; no links, no downloads at run time (opus5-changes/2026-11-06-krea2/PLAN.md
-- decisions 7–8; docs/changes/2026-11-06-krea2-lora.md).
--   lora_name     = one of the image's baked ids (src/lib/krea2Loras.ts KREA2_LORA_IDS: anna_lush · katzu · aria · elena — the app
--                   refuses any other; the check below holds the shape only, so a new LoRA needs no migration); null = none (Krea 2 is
--                   not offered for her — the Studio lists it only then, the builder refuses in words otherwise)
--   lora_strength = the LoRA's strength_model, 0–2; null = 1
--   lora_trigger  = the trigger word her Krea 2 prompts start with, 1–200; null = the LoRA's own
-- Set on her page (Characters › her › … › LoRA) and by the MCP's character_update — OWNERS only (the keys' rule; a member is refused
-- in words). Seeded for the four characters the team has files for by supabase/team-2026-11/13-krea2-loras.sql (run AFTER this).
-- No grants (select on characters is granted to authenticated; writes are the service role's); RLS inherited (phase-by's "own
-- characters read"). No index (read with the row, never searched). The c717f79 fingerprint is untouched (additive columns after it).

begin;

alter table public.characters add column if not exists lora_name text;
alter table public.characters add column if not exists lora_strength numeric;
alter table public.characters add column if not exists lora_trigger text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'characters_lora_name_check') then
    alter table public.characters add constraint characters_lora_name_check
      check (lora_name is null or lora_name ~ '^[a-z0-9_]{1,40}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'characters_lora_strength_check') then
    alter table public.characters add constraint characters_lora_strength_check
      check (lora_strength is null or (lora_strength >= 0 and lora_strength <= 2));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'characters_lora_trigger_check') then
    alter table public.characters add constraint characters_lora_trigger_check
      check (lora_trigger is null or char_length(lora_trigger) between 1 and 200);
  end if;
end $$;

comment on column public.characters.lora_name is
  'phase-cf (K2, 2026-11-06): her identity LoRA for the Krea 2 worker, one of the image''s baked set (src/lib/krea2Loras.ts) — by name, never a link; null = Krea 2 is not available for her. Set by an owner only.';
comment on column public.characters.lora_strength is
  'phase-cf (K2): her LoRA''s strength_model, 0–2; null = 1.';
comment on column public.characters.lora_trigger is
  'phase-cf (K2): the trigger word her Krea 2 prompts start with (1–200); null = the LoRA''s own (src/lib/krea2Loras.ts).';

-- PostgREST's schema cache (the new columns reach the API)
notify pgrst, 'reload schema';

commit;

-- Check after running (read-only):
--   select column_name, data_type, is_nullable from information_schema.columns
--    where table_schema = 'public' and table_name = 'characters' and column_name like 'lora\_%' order by 1;
--     -- 3 rows: lora_name text YES · lora_strength numeric YES · lora_trigger text YES
--   select conname from pg_constraint where conname like 'characters\_lora\_%' order by 1;
--     -- characters_lora_name_check · characters_lora_strength_check · characters_lora_trigger_check
--   select count(*) filter (where lora_name is not null) as with_lora, count(*) as total from public.characters;   -- 0 · n (before 13)
