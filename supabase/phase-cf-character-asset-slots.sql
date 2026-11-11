-- FOR DANIEL TO REVIEW AND RUN — phase-cf (2026-11-11): her 18 reference slots in the data (SL1) — character_assets.slot +
-- nobg_url, characters.height_cm + turn + templates.
-- APPLIED 2026-11-11 13:05:56Z by Fable on Daniel's "apply for the migration!" (production ufjvirqpzggpmxshkssd; the daily backup of
-- 01:18:51Z confirmed first; status 201; verified after: the 5 columns, the 3 checks, the index, 0 slotted of 54 rows).
-- Was NOT APPLIED YET: Fable applies it on Daniel's "apply", on the production project (ufjvirqpzggpmxshkssd), after confirming a
-- daily backup (PITR is off). The APPLIED line goes above this one.
-- Idempotent: safe to run twice (add column if not exists; each check added only when missing; create index if not exists).
-- ONE transaction. Rollback: supabase/phase-cf-character-asset-slots-rollback.sql.
--
-- Daniel, 2026-11-10 / 11 (opus5-changes/2026-11-11-reference-slots/DECISIONS.md): "drop 13 from everyone or put it in extra … so we
-- have 18 main ones" · "just finish everything urself the designer is done". Every character has the same 18 numbered reference
-- pictures (src/lib/characterSlots.ts — 01 Face front … 18 Looking up and away); the number means the same picture for everyone.
-- Fable's decision M1 (DECISIONS.md 1): the KIND of a slotted picture follows the slot — 01 is role face with the ★, 08 is role
-- body with the ★, every other slot is role extra labelled with the slot's fixed name — so every job that takes "her main face /
-- body" takes 01 / 08 unchanged and the other sixteen ride wherever an extra rides. One picture per slot (DECISIONS.md 2); a
-- second take is an extra.
--
--   character_assets.slot      smallint, null = not in a slot (an extra, or a picture from before the slots); 1–18 otherwise.
--                              One picture per (character, slot): the partial unique index character_assets_one_slot — which is
--                              also how two uploads racing for one empty slot are settled (the loser goes to Extras as
--                              "{name} 2", src/lib/charactersServer.ts).
--                              A slotted row has the role the slot gives (1 → face, 8 → body, else extra) and for_use 'any'
--                              (a slot serves every model): character_assets_slot_role_check. Its ★ and its label are written
--                              by the app (charactersServer: 01 / 08 take their kind's ★; the label is the slot's name).
--   character_assets.nobg_url  text, null = none yet: the picture's no-background copy (our storage, under her folder — the
--                              app checks it as it checks `url`). The original stays the reference a job sends.
--   characters.height_cm       smallint, null = not given; 100–220.
--   characters.turn            jsonb, null = none: her turn — { base, frames, width, height } (frames under base/00.webp …).
--   characters.templates       jsonb, null = none: her templates — a template's key → its picture's URL.
-- The three on `characters` are read-only for now (Fable records them; the app reads them).
-- Every existing row passes: no row has a slot (all null), no character has a height. Nothing is dropped or rewritten, no file is
-- touched. Reads: the tables' select-own RLS and grants are unchanged (phase-ab; a table grant covers a new column).
-- The code tolerates the columns missing until this runs: every read goes again without them (no picture is in a slot), and a
-- write that needs them (a slot, a copy) is refused in words with a 409 — "the slots migration is not applied yet
-- (supabase/phase-cf-character-asset-slots.sql)"; GET /api/characters/roles answers { slots: false } from a no-write probe.
--
-- To verify BEFORE running (read-only):
--   select column_name from information_schema.columns
--    where table_schema = 'public' and table_name in ('character_assets', 'characters')
--      and column_name in ('slot', 'nobg_url', 'height_cm', 'turn', 'templates');                       -- 0 rows

begin;

alter table public.character_assets add column if not exists slot smallint;
alter table public.character_assets add column if not exists nobg_url text;
alter table public.characters add column if not exists height_cm smallint;
alter table public.characters add column if not exists turn jsonb;
alter table public.characters add column if not exists templates jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'character_assets_slot_check') then
    alter table public.character_assets add constraint character_assets_slot_check
      check (slot is null or slot between 1 and 18);
  end if;
  -- M1: 01 → face, 08 → body, every other slot → extra; a slot serves every model
  if not exists (select 1 from pg_constraint where conname = 'character_assets_slot_role_check') then
    alter table public.character_assets add constraint character_assets_slot_role_check
      check (slot is null or (for_use = 'any' and role = case slot when 1 then 'face' when 8 then 'body' else 'extra' end));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'characters_height_cm_check') then
    alter table public.characters add constraint characters_height_cm_check
      check (height_cm is null or height_cm between 100 and 220);
  end if;
end $$;

-- one picture per slot (beside character_assets_one_default)
create unique index if not exists character_assets_one_slot on public.character_assets (character_id, slot) where slot is not null;

comment on column public.character_assets.slot is
  'phase-cf (SL1, 2026-11-11): the reference slot it sits in, 1–18 (src/lib/characterSlots.ts: 01 Face front … 18 Looking up and away); null = not in a slot. 01 = role face with the ★, 08 = role body with the ★, every other slot = role extra labelled with the slot''s name; for_use ''any''. One per (character, slot).';
comment on column public.character_assets.nobg_url is
  'phase-cf (SL1, 2026-11-11): the picture''s no-background copy (our storage, under her folder); null = none yet. Jobs send the original.';
comment on column public.characters.height_cm is
  'phase-cf (SL1, 2026-11-11): her height in cm (100–220); null = not given.';
comment on column public.characters.turn is
  'phase-cf (SL1, 2026-11-11): her turn — {base, frames, width, height}: the frames base/00.webp …; null = none.';
comment on column public.characters.templates is
  'phase-cf (SL1, 2026-11-11): her templates — a template''s key (characterSlots SLOT_TEMPLATES) → its picture''s URL; null = none.';

-- PostgREST's schema cache (the new columns reach the API)
notify pgrst, 'reload schema';

commit;

-- Check after running (read-only):
--   select table_name, column_name, data_type, is_nullable from information_schema.columns
--    where table_schema = 'public' and table_name in ('character_assets', 'characters')
--      and column_name in ('slot', 'nobg_url', 'height_cm', 'turn', 'templates') order by 1, 2;
--     → character_assets nobg_url text YES · character_assets slot smallint YES · characters height_cm smallint YES ·
--       characters templates jsonb YES · characters turn jsonb YES
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--    where conname in ('character_assets_slot_check', 'character_assets_slot_role_check', 'characters_height_cm_check');   -- 3 rows
--   select indexdef from pg_indexes where indexname = 'character_assets_one_slot';
--     → CREATE UNIQUE INDEX character_assets_one_slot ON public.character_assets USING btree (character_id, slot) WHERE (slot IS NOT NULL)
--   select count(*) filter (where slot is not null) as slotted, count(nobg_url) as copies, count(*) as total from public.character_assets;   -- 0 · 0 · n
--   select count(height_cm), count(turn), count(templates) from public.characters;   -- 0 · 0 · 0
-- The app: GET /api/characters/roles answers { …, slots: true }.
