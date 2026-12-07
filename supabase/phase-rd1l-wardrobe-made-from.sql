-- Phase RD1l — a Library outfit remembers EVERY raw photo it was extracted from (2026-12-06, Adam: "a raw and its extracted
-- outfit are LINKED and can be found at ANY time; neither can come unlinked after some time"; docs/LIBRARY.md "All
-- outfits", docs/changes/2026-12-06-rd1-raw-done.md "RD1l" and "RD1p").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. It only ADDS two columns (constant defaults: no table rewrite) and one GIN index to
-- wardrobe_items; nothing existing is touched, nothing is dropped or rewritten, no row is changed; a second run changes
-- nothing (if-not-exists).
--
--   made_from          uuid[] not null default '{}' — the Library pictures (wardrobe_items.id) this outfit was extracted
--                      from in the Studio: EVERY raw photo of the extraction (an extraction may send several).
--   made_from_checked  boolean not null default false — the marker that says whether made_from is the answer:
--                        false            → not looked at yet: the app DERIVES the pairs (output → run → stamp → raws;
--                                           wardrobeExtractedFrom.ts buildOutfitIndex), as before this file;
--                        true, '{…}'      → these raws, read directly (no generation is scanned for this copy);
--                        true, '{}'       → searched, none found (a plain try, the raws not Library pictures): nothing
--                                           derived, nothing scanned.
--                      Written together by Save to Library (POST /api/wardrobe/from-outputs → wardrobeOutfitIndexServer.ts
--                      writeMadeFrom) and by the backfill, only where made_from_checked is still false (a link once set
--                      never moves). Stored and derived give the same answer (the same rule: every extraction picture of
--                      the output's run stamp, else its batch parent's, that is one of the account's Library pictures).
--   NO foreign key, on purpose: a raw deleted to the Trash (or for good) leaves the id in place — every reader keeps only
--   the ids that are the account's Library pictures now (missing ids and other accounts' ids are ignored), so a Trash
--   restore (trash_put_back / trash_restore: any order) and a purge never meet a constraint and never rewrite this row.
--   index  GIN (made_from) — "the outfits of this raw": where made_from @> array[<raw id>].
-- The app feature-detects the columns (wardrobeOutfitIndexServer.ts isMissingMadeFrom): it works the same without them.
-- After applying: `npm run made-from:backfill` (dry-run) then `-- --apply` fills made_from + made_from_checked for the
-- outfits saved before (from the derived pairs; scripts/wardrobe-made-from-backfill.mts).
-- Reads: the existing select-own RLS on wardrobe_items covers the new columns; writes: the service role only.
-- Check after:
--   select count(*) filter (where made_from_checked) as checked,
--          count(*) filter (where made_from_checked and cardinality(made_from) > 0) as linked,
--          count(*) as copies
--     from public.wardrobe_items where url like '%/outfit/studio-%';

-- APPLIED (found applied) — checked 2026-12-07 ≈ 15:50Z by the thread "Speed up Saved and the Library" (OP7): both columns
-- and wardrobe_items_made_from_gin are on production and the backfill has run (Check after: 19 copies, 19 checked, 19
-- linked; `npm run made-from:backfill` dry run: 0 to fill). Who applied it and when is not recorded. Parity: for every
-- copy, the stored made_from = the derived pairs (buildOutfitIndex with made_from cleared): 0 differences.

begin;

-- a column made_from of another shape (an earlier draft of this file: uuid null + a foreign key) → stop, nothing changed
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'wardrobe_items' and column_name = 'made_from' and data_type <> 'ARRAY'
  ) then
    raise exception 'wardrobe_items.made_from exists and is not uuid[] — ask before going on (nothing changed)';
  end if;
end $$;

alter table public.wardrobe_items add column if not exists made_from uuid[] not null default '{}';
alter table public.wardrobe_items add column if not exists made_from_checked boolean not null default false;

create index if not exists wardrobe_items_made_from_gin on public.wardrobe_items using gin (made_from);

comment on column public.wardrobe_items.made_from is 'phase-rd1l: every Library picture (raw photo) this outfit was extracted from in the Studio; no foreign key (readers ignore ids that are gone or not the account''s); meaningful only when made_from_checked.';
comment on column public.wardrobe_items.made_from_checked is 'phase-rd1l: true = made_from is the answer (''{}'' = searched, none found); false = not looked at yet (the app derives the pairs at read time, wardrobeExtractedFrom.ts).';

commit;
