# DN1 — Done means an outfit was extracted (2026-12-12, agency agent)

**Adam:** "in All outfits › Done some photos have no extracted outfit, yet they are in Done. Either they were not processed and
have nothing to do in Done, or the extracted outfits were not attached to their RAW photo. Fix it."

## What was found (account 561c2781, read-only first)
59 photos in a model's Done, 50 raw ↔ outfit pairs, **19 Done photos with no outfit**:
- **3** lost their outfit to the Trash (two RD2 test cleans deleted 2026-12-07, one leather-corset outfit deleted 2026-12-11):
  deleting an outfit left its raw in Done.
- **16** (Valentine 5, Aria 6, Isa 5) were linked at `raw/done` ≈ 1 s after their upload, and no outfit was ever saved from them
  (only extraction trials of 2026-12-07/08 that were never filed): an upload made with her **Raw › Done** folder open landed
  in Done (`uploadTargetOf` kept the open folder's path).
No outfit was "lost": none of the 19 has a saved outfit anywhere (Library or Trash) except the 3 deleted ones.

## The fix (every account, every future case)
- **Upload** (`libraryModel.ts uploadViewOf`): her Done, or a folder under it, takes no upload — the picture lands in her Raw
  (the tile's caption and the drop overlay say « to Valentine / Raw »).
- **Delete** (`wardrobeServer.ts deleteWardrobeItem` → `wardrobeDoneSync.ts revertDoneOfDeleted`): an outfit deleted → each
  raw it was made from (its `made_from`) with NO outfit left goes back from Done to Raw, for every model. "Outfit left" = a
  copy whose `made_from` holds it; while an unchecked Studio copy exists, the full outfit index too.
- **Put back** (`trash/store.ts restoreTrash`, the Undo too → `redoneOfRestored`): the outfit's raws go to Done again (the
  Save to Library rule, `rawDoneMovesEveryOf`).
- Every move is a compare-and-set on the link's path (`casRevertLinks`); nothing is deleted; a failure moves nothing and logs.
- « Mark as done » by hand is left as it is (a person's choice).

## Data
`scripts/done-sync-repair.mts` (dry run by default, `--apply`, `--account`): every Done photo with no pair in its account's
outfit index → her Raw. Run 2026-12-12: only account 561c2781 had any — **19 links moved** (Valentine 8, Aria 6, Isa 5);
after: 40 linked Done photos, 0 without an outfit. All outfits › Done: 50 (40 + 10 unassigned, Done by their pair).

## Gates
tsc 0 · lint 0 errors · `done-sync:golden` 17/17 (new) · raw-done 161/161 · clean-batch 64/64 (J2 repinned: Seedream 2K
$0.0344 → $0.0301, the 2026-12-11 catalog sync — failing on main before this slice) · context-menu 56/56 · pair-view 28/28 ·
model-list 57/57 · library-handoff OK · wan:golden 7/7 · `npm run build` clean · walk (Adam's Chrome, localhost:3005): All
outfits › Done 50, Valentine › Raw › Done caption « to Valentine / Raw », 0 console errors. Live no-op check of the two
server functions on the real account (paired raws, restored copies already Done): 0 moves, no warning.
