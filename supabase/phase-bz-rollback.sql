-- ROLLBACK for phase-bz-library-uses.sql (2026-11-04). Drops the "Used in" table; the code tolerates its absence
-- (nothing recorded, the Library's "Used in" shows nothing). Idempotent.

begin;
drop table if exists public.wardrobe_uses;
drop index if exists public.wardrobe_items_user_url_key;
commit;
