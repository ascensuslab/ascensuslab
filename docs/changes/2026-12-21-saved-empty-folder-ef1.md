# EF1 · Empty a Saved folder — 2026-12-21

**Asked:** Andrei (teammate) through Bartolic, 12-21: "a feature, or a button, so that I can click and remove … all of
the content saved in a specific folder, because … some folders have multiple hundreds of videos and pictures in them and
I'd like to remove everything start fresh in some of the folders." Bartolic 14:06Z: "yes please build this".

## What it does

- Saved › the left pane › a folder's **⋯** menu: Rename · New subfolder · Move to… · **Empty folder…** · Delete.
- **Empty folder…** asks in the menu's place, as Delete does: « Empty “Katzu”? All 159 saves in it leave Saved,
  subfolders included — the folders stay. Nothing is deleted: the outputs stay in All generations. Trash keeps it 30
  days. » · Cancel · **Empty folder**. Off (faded, « Nothing in this folder to take out ») when the folder's count is 0.
- One request takes every save in the folder **and its subfolders** out of Saved — reels, pictures, outputs, uploads, and
  the pointer of an output that sits in Trash (so it doesn't come back into the folder on a Restore). The folders stay.
- **Her folder** (a character's top folder) can be emptied; it still can't be deleted (`herFolderDelete`), so before EF1
  the only way there was Select all → Remove from folder.
- ONE Trash row « N saves from <path> »: the shell's « Moved to Trash · Undo » toast, and Saved › Trash / Trash's Restore
  put every pointer back. Pointers only: no `trending_items` row, no `generations` row, no file is touched.

## How

- `src/lib/saved/store.ts` `emptyFolder(db, user, id)` → `{ unsaved, outputs }`: `folderOf` (an unknown folder, another
  account's or the system Trash → 404), `db.saves({ folderIds: subtreeIds })`, `db.deleteSaves(ids, { label })` (the
  existing Trash path — `trash_delete` over `saved_items`, the same as Remove from folder). `outputs` = the generation rows
  that left.
- `src/app/api/saved/folders/route.ts` `DELETE ?id=&empty=1` (in `withTrashReceipt`, so the answer carries `trash`);
  `model.readFolderDelete` reads `empty`.
- `src/components/saved/useSaved.ts` `emptySavedFolder` (Undo offered, the saved marks told, the tree re-read);
  `SavedTree.tsx` `TreeEdits.onEmpty` + `FolderMenu` (one question at a time: Delete's or Empty's); `SavedPage.tsx`
  `onEmpty` (the open list reads again). Words: `SAVED_COPY.empty` / `emptyGo` / `emptyNothing` / `emptyConfirm`.
- No migration.

## Checked

- `npm run saved:golden` (ef1): her folder emptied (5 saves of both kinds, the hidden one too), one delete with the label,
  the folders kept, another folder / the Trash's pointer / the store / the rows untouched, the tree at 0, an empty folder
  sends nothing, a subfolder leaves its parent's saves, another account's / the Trash / an unknown id → 404, the words,
  the wiring. (h) repinned: `readFolderDelete` answers `empty`.
- Pre-existing reds, the same on main without this change: `team:golden` (E, I), `trending:copy-golden` (3 DM checks).
