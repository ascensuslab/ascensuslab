# AB1 · "Added by" on every All outfits card (Adam, 2026-12-07)

**Ask.** Adam: every Library card must carry the small tag of the person who added it, as the regular Library grid and the
generations do — « la librairie ne doit pas y échapper ». Library › All outfits (Clean · Raw · Done) did not draw it.

**Decision.** `AllOutfits.tsx` draws LibraryBody's tag on each card, unchanged: `saverName(team.mode, it.uploaded_by,
people)` + `savedOnDate(it.created_at)`, `<span className="by">` bottom-right on the picture (the existing `.lib-tile .by`
CSS), tooltip `Added by: <name> · <day>`. Team mode only; no `uploaded_by` or a person not among the seed's people → no tag.
The data was already there (`GET /api/wardrobe?library=1` answers `uploaded_by`).

**Checked, no change needed.** The detail panel (LibraryDetail) already shows "Added by"; the Done folders and every model
folder are LibraryBody tiles (tag already there); CleanPanel only lists 24 px skipped rows (no card). Every path that creates
an outfit stamps `uploaded_by`: POST /api/wardrobe (upload), saveOutputsToLibrary (Save to Library, Clean outfits — the
run's `started_by`), POST /api/agency/raw-outfits (the token's person, always set when the team columns exist). Assign /
Remove from only write links; a Trash restore puts the row back whole.

**The 329 outfits without an uploader** (all 2026-09-25 → 10-28, before TM1): their file key names the uploading account —
22 daniel, 281 admin (Daniel's own account) by hand, 26 admin by an agent. `supabase/2026-12-07-ab1-outfits-uploaded-by.sql`
(NOT APPLIED — Daniel's "apply") sets the 303 hand uploads to daniel; the 26 agent ones wait for Daniel's word.

**Files.** `src/components/library/AllOutfits.tsx` · `supabase/2026-12-07-ab1-outfits-uploaded-by.sql` · this page · CHANGELOG.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · raw-intake 37/37 · model-list 57/57 · raw-done 158/158 ·
library-handoff 29/29 · pair-view 28/28 · context-menu 56/56 · build clean. Migration: none (the SQL file is data only, unapplied).
