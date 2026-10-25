-- Phase BP — EXTRAS: a character's pictures are Face · Body · Expressions · Extras (2026-10-25, slice EX1 —
-- opus5-changes/2026-10-25-extras/BRIEFS.md "EX1"; docs/CHARACTERS_BULK_WAN.md "Roles"). Daniel, 2026-10-25: "in the
-- character, there should be face, body, expressions, and like extra … that's where everything else will go."
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. A second run changes nothing (no solo / full row is left to convert; the check is dropped if
-- it exists and added again, the same).
--
-- What it does — nothing is deleted, no file is touched (originals are sacred):
--   1. the AR1 sheet roles FOLD INTO extras: every `solo` picture becomes an `extra` labelled "Solo sheet" (its own label
--      kept when it has one), every `full` picture an `extra` labelled "Full sheet"; an extra never holds a ★, so their
--      is_default goes false (the ★ of the old sheet roles had no use outside them: a job never took a sheet by default).
--      Their ids, URLs, names, sizes, for_use, sort and dates stay as they are — a run that sent one keeps pointing at it.
--   2. character_assets_role_check  ('face','body','expressions','solo','full') (phase-bi) → ('face','body','expressions',
--      'extra'). An extra = any picture of hers with a label (1–80, phase-ar's `label` column — the app refuses an extra
--      without one, and never sets an extra as the default; the partial unique index character_assets_one_default is per
--      (character, role) and stays as it is).
-- Until it runs, the app reads a solo / full row AS an extra (role "extra", the label "Solo sheet" / "Full sheet" when it
-- has none, no ★), and answers an upload to Extras with "the extras migration is not applied yet" (GET
-- /api/characters/roles probes the check without writing; POST /api/characters/assets maps the check's 23514 to those
-- words) — nothing reaches storage, nothing is written.
--
-- To verify BEFORE running (read-only):
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'character_assets_role_check';
--     → CHECK ((role = ANY (ARRAY['face'::text, 'body'::text, 'expressions'::text, 'solo'::text, 'full'::text])))
--   select role, count(*), count(label), count(*) filter (where is_default) from public.character_assets group by role;
-- AFTER: the first query shows face / body / expressions / extra; the second has no solo / full row, and every extra has
-- a label and no ★; the app's GET /api/characters/roles answers { extras: true }.
-- To undo: the check back to phase-bi's five roles (the labels say which extra was which sheet:
--   update public.character_assets set role = 'solo' where role = 'extra' and label = 'Solo sheet'; and 'full' likewise).

begin;

-- the old check refuses 'extra': it goes first, the rows are converted, the new check comes last
alter table public.character_assets drop constraint if exists character_assets_role_check;

update public.character_assets
   set role = 'extra', label = coalesce(label, 'Solo sheet'), is_default = false
 where role = 'solo';

update public.character_assets
   set role = 'extra', label = coalesce(label, 'Full sheet'), is_default = false
 where role = 'full';

alter table public.character_assets add constraint character_assets_role_check
  check (role in ('face', 'body', 'expressions', 'extra'));

comment on column public.character_assets.role is
  'phase-bp (EX1): face · body · expressions · extra (any other picture of hers, with a label; never the ★). Outfits and backgrounds live in wardrobe_items (phase-ad).';

commit;
