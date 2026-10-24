-- Phase BI — SHEET ROLES: two more kinds of character picture (2026-10-24, slice AR1 — opus5-changes/2026-10-24-adam-review/
-- BRIEFS.md "AR1"; docs/CHARACTERS_BULK_WAN.md "Roles"). Daniel, 2026-10-24: "they are engraved in there. Instead I want
-- them easily accessible to the character references for that character … multiple choices … maybe for some model it's
-- better to have just one, just front view."
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. A second run changes nothing (the check is dropped if it exists and added again, the same).
--
-- What it does — nothing is deleted, no row is rewritten, no file is touched (originals are sacred):
--   character_assets_role_check  widened from ('face','body','expressions') (phase-ad narrowed it to these three) to
--                                ('face','body','expressions','solo','full'):
--     solo  one front picture of the character (the "Solo sheet" section on the character page)
--     full  face + expressions + body in one picture (the "Full sheet" section)
--   They get versions and a ★ default exactly as the three roles do (the partial unique index character_assets_one_default
--   is per (character, role) already); the Studio's Image mode sends them to Qwen 2.1 only when picked.
-- Until it runs, the app answers an upload to Solo sheet / Full sheet with "the sheet-roles migration is not applied yet"
-- (GET /api/characters/roles probes the check without writing; POST /api/characters/assets maps the check's 23514 to
-- those words) — nothing reaches storage, nothing is written.
--
-- To verify BEFORE running (read-only):
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'character_assets_role_check';
--     → CHECK ((role = ANY (ARRAY['face'::text, 'body'::text, 'expressions'::text])))
--   select role, count(*) from public.character_assets group by role;   -- face / body / expressions only
-- AFTER: the first query shows the five roles; the app's GET /api/characters/roles answers { sheets: true }.
-- To undo (only while no solo / full picture exists): the same two lines with the three roles.

begin;

alter table public.character_assets drop constraint if exists character_assets_role_check;
alter table public.character_assets add constraint character_assets_role_check
  check (role in ('face', 'body', 'expressions', 'solo', 'full'));

comment on column public.character_assets.role is
  'phase-bi (AR1): face · body · expressions · solo (one front picture) · full (face + expressions + body in one picture). Outfits and backgrounds live in wardrobe_items (phase-ad).';

commit;
