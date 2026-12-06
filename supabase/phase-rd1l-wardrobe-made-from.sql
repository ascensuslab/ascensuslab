-- Phase RD1l — a Library outfit remembers the raw photo it was extracted from (2026-12-06, Adam: "a raw and its extracted
-- outfit are LINKED and can be found at ANY time; neither can come unlinked after some time"; docs/LIBRARY.md "All outfits",
-- docs/changes/2026-12-06-rd1-raw-done.md "RD1l").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. It only ADDS one nullable column and one partial index to wardrobe_items; nothing existing
-- is touched, nothing is dropped or rewritten, no row is changed; a second run changes nothing (if-not-exists, and the
-- constraint is added only when it is not there).
--
--   made_from   the Library picture (wardrobe_items.id) this outfit was extracted from in the Studio — the raw photo.
--               Written by Save to Library (POST /api/wardrobe/from-outputs → wardrobeFromOutputs.ts madeFromOf), only
--               where it is still null (a link once set never moves). null = not known yet: the app then DERIVES the
--               pair (output → run → stamp → raw; wardrobeExtractedFrom.ts buildOutfitIndex), as before this file.
--               on delete set null: deleting the raw for good leaves the outfit (it falls back to the derived chain).
--   index       (made_from) where made_from is not null — "the outfits of this raw" (a raw's See extracted outfit).
-- The app feature-detects the column (wardrobeOutfitIndexServer.ts isMissingMadeFrom): it works the same without it.
-- After applying: `npm run made-from:backfill` (dry-run) then `-- --apply` fills made_from for the outfits
-- saved before (from the derived pairs; scripts/wardrobe-made-from-backfill.mts).
-- Reads: the existing select-own RLS on wardrobe_items covers the new column; writes: the service role only.
-- Check after:
--   select count(*) filter (where made_from is not null) as linked, count(*) as copies
--     from public.wardrobe_items where url like '%/outfit/studio-%';

begin;

alter table public.wardrobe_items add column if not exists made_from uuid null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'wardrobe_items_made_from_fkey' and conrelid = 'public.wardrobe_items'::regclass
  ) then
    alter table public.wardrobe_items
      add constraint wardrobe_items_made_from_fkey foreign key (made_from) references public.wardrobe_items(id) on delete set null;
  end if;
end $$;

create index if not exists wardrobe_items_made_from_idx on public.wardrobe_items (made_from) where made_from is not null;

comment on column public.wardrobe_items.made_from is 'phase-rd1l: the Library picture (raw photo) this outfit was extracted from in the Studio; written by Save to Library where null; null = derived at read time (wardrobeExtractedFrom.ts).';

commit;
