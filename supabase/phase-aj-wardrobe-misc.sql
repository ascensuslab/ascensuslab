-- Phase AJ: the wardrobe's third kind, "misc" (2026-09-30 — docs/CHARACTERS_BULK_WAN.md "Misc (2026-09-30)").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the
-- Management API on Daniel's word.
--
-- Daniel: "props can be anything — more clothes, another person. Give props a folder in the wardrobe
-- like outfits and backgrounds, and rename Props to Misc." The bar's Props grid becomes "Misc" and
-- its pictures live in the account-wide library as wardrobe_items.kind = 'misc' (R2 prefix
-- wardrobe/{user}/misc/). Nothing else changes: same table, same folders, same select-own RLS,
-- same service-role writes (/api/wardrobe). Only the kind check widens.
--
-- The check's name. phase-ad-wardrobe.sql declared it inline (`kind text not null check (kind in
-- ('outfit','background'))`), so Postgres named it "wardrobe_items_kind_check" (<table>_<column>_check).
-- To verify BEFORE running:
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conrelid = 'public.wardrobe_items'::regclass and contype = 'c';
-- If the kind check carries another name, put that name in the "drop constraint if exists" line
-- (otherwise the old, stricter check stays next to the new one and 'misc' is still refused).
--
-- Idempotent: drop-if-exists + add, in one transaction — a second run ends in the same state.
-- Until this runs, the app works as before; a Misc upload records nothing: the finder shows
-- "Upload failed — <file>: run supabase/phase-aj-wardrobe-misc.sql" (src/lib/wardrobeServer.ts
-- maps the check violation, Postgres 23514 on this constraint, to that text).
--
-- To check AFTER running:
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conrelid = 'public.wardrobe_items'::regclass and contype = 'c';   -- kind: outfit, background, misc
--   select kind, count(*) from public.wardrobe_items group by kind;

begin;

alter table public.wardrobe_items drop constraint if exists wardrobe_items_kind_check;
alter table public.wardrobe_items add constraint wardrobe_items_kind_check
  check (kind in ('outfit', 'background', 'misc'));

commit;
