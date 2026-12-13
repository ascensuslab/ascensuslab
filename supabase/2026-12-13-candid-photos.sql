-- CA1 — CANDID PHOTOS (2026-12-13): a character's pictures gain one stored kind, `candid` — very good real-looking photos
-- of her (good generations of ours, or imported pictures) kept as examples of her, beside her References and Templates
-- (the character page's References tab › Candid photos; the Studio's Her photos › Candid photos). Bartolic, 2026-12-13:
-- "we're also gonna add a new category, which is candid photos … good representations of the model that we can use for
-- references … that needs to be implemented for all the models."
-- APPLIED 2026-12-13 12:18Z on the Pro project (Management API, on Bartolic's "Apply and merge"; daily backup 2026-12-13 01:22Z
-- COMPLETED checked first). After: the check lists 'candid'.
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied through the Management API on his word
-- ("apply"). PITR is OFF on the project: confirm a daily backup in the dashboard first. ONE transaction. A second run
-- changes nothing (the check is dropped if it exists and added again, the same).
--
-- What it does — no row is changed, nothing is deleted, no file is touched:
--   character_assets_role_check  ('face','body','expressions','extra') (phase-bp) → ('face','body','expressions','extra',
--   'candid'). A candid photo is never the ★ (the app never sets is_default on one; character_assets_one_default is per
--   (character, role) and stays as it is), sits in no slot, and needs no label.
-- Until it runs, the app answers an add to Candid photos with "the candid photos migration is not applied yet" (GET
-- /api/characters/roles probes the check without writing; POST /api/characters/assets maps the check's 23514 to those
-- words) — nothing is written.
--
-- To verify BEFORE running (read-only):
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'character_assets_role_check';
--     → CHECK ((role = ANY (ARRAY['face'::text, 'body'::text, 'expressions'::text, 'extra'::text])))
-- AFTER: the same query lists 'candid' too; GET /api/characters/roles answers { candids: true }.
-- To undo (only while no candid photo is stored — the check refuses a row it does not allow):
--   select count(*) from public.character_assets where role = 'candid';   -- must be 0, else move them to the Trash first
--   alter table public.character_assets drop constraint if exists character_assets_role_check;
--   alter table public.character_assets add constraint character_assets_role_check check (role in ('face', 'body', 'expressions', 'extra'));

begin;

alter table public.character_assets drop constraint if exists character_assets_role_check;

alter table public.character_assets add constraint character_assets_role_check
  check (role in ('face', 'body', 'expressions', 'extra', 'candid'));

comment on column public.character_assets.role is
  'phase-bp (EX1): face · body · expressions · extra (any other picture of hers, with a label; never the ★). CA1 (2026-12-13): candid = one of her candid photos (an example of her; never the ★, no slot, no label needed). Outfits and backgrounds live in wardrobe_items (phase-ad).';

commit;
