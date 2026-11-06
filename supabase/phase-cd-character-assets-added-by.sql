-- FOR DANIEL TO REVIEW AND RUN — phase-cd (2026-11-06): who added each of her references — character_assets.added_by (WD1).
-- APPLIED 2026-11-06 10:44Z on the production project (ufjvirqpzggpmxshkssd) by Fable (the features session) on Daniel's "apply" (2026-11-06, given in that session for this program's SQL); the daily backup of 2026-11-06 01:18Z confirmed first; the verify queries below answered as expected.
-- NOT APPLIED YET: Fable applies it on Daniel's "apply", on the production project (ufjvirqpzggpmxshkssd), after confirming a
-- daily backup (PITR is off). The APPLIED line goes above this one.
-- Idempotent: safe to run twice (add column if not exists). Rollback: supabase/phase-cd-character-assets-added-by-rollback.sql.
--
-- Daniel, 2026-11-06: "now that we have a team, everything that is being done, there must be a log who did what. So if somebody
-- adds an image, it needs to be recorded somewhere who added that image. Obviously, it shouldn't be visible immediately, but if
-- you click on it on the lightbox, for example, it should show who added that image." (docs/changes/2026-11-06-who-did-it-wd1.md;
-- docs/TEAM.md "Who did it (WD1)").
-- phase-by (2026-11-04) gave eight tables their actor column; character_assets (her face / body / expression sheet / extras) got
-- none. This adds it in the actor idiom: a nullable uuid, NO foreign key (a person's login may go while what they added stays
-- signed — phase-by's columns, LB3's wardrobe_character_items.added_by), no index (it is read with its row, never searched).
--   user_id  = the ACCOUNT (unchanged — every read and policy), added_by = the PERSON who added the picture.
-- Written by the one insert of a reference, charactersServer.addCharacterAsset (the character page's upload through
-- POST /api/characters/assets, and the MCP's character_asset_add), with team.ts actorOf(...) — the signed-in person / the
-- token's person. A make-main, a use / label change, a remove write no actor (they are not adds). Read with the character
-- (GET /api/characters → the asset's `added_by`) and shown ONLY in her reference's lightbox, in team mode: "Added by | daniel ·
-- 5 Nov". The code tolerates the column missing until this runs: the reads go again without it (no row shown), the insert goes
-- again without the stamp (once, with a server warning) — nothing is refused.
-- No backfill: the 2026-11-04 … 06 references carry no actor (who added them was never recorded); they show no "Added by".

begin;

alter table public.character_assets add column if not exists added_by uuid;

comment on column public.character_assets.added_by is
  'phase-cd (WD1, 2026-11-06): the person who added the picture (the signed-in person / the MCP token''s person — team.ts actorOf); user_id stays the account. No foreign key on purpose. Null = not recorded (rows before WD1).';

-- PostgREST's schema cache (the new column reaches the API)
notify pgrst, 'reload schema';

commit;

-- Check after running (read-only):
--   select column_name, data_type, is_nullable from information_schema.columns
--    where table_schema = 'public' and table_name = 'character_assets' and column_name = 'added_by';   -- 1 row: uuid, YES
--   select count(*) filter (where added_by is not null) as stamped, count(*) as total from public.character_assets;   -- 0 · n
