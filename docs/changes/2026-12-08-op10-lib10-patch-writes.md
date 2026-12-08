# OP10 · LIB-10 · Rename, Move to and Tag as patch the Library instead of reading it again (2026-12-08)

Wave 3, slice B, third PR (the audit asked for LIB-10 on its own). Bartolic's word: "Start, merge each as it passes".

## Why
Every Library write waited for a read of the WHOLE Library before the page let go (`await changed()` → `refresh(true)`).
Measured live 12-08 (admin, team account, 907 pictures): `GET /api/wardrobe?library=1` = 753 kB, 600–809 ms (5 reads). The
link writes (Done marks, drags onto a folder, Assign) already patched their answer in place (patchLinks, LIB-5); Rename,
Move to and Tag as did not, although their PATCH answers the updated row.

## What changed
- `libraryPatchModel.ts` (new, pure): `patchItemsOf(items, rows)` — each answered row's own columns (name, folder, kind,
  sort, url, size, labels, tags, description, made_by) replace the picture's; what only the Library read adds
  (`characters`, `paths`, `uploaded_by`) is kept; a picture not on screen is skipped; nothing answered → the same array.
- `useLibraryData`: `patchItems(rows)` — patchLinks' rule (the audit's read): bumps `seq` so a read already in flight
  (started before the write) is dropped, and ONE read follows the last patch after 1.5 s (`readAfter`, the timer now shared
  with patchLinks; a patch inside the window moves it). That read brings what a dropped read was for (an upload, a Remove,
  a Clean batch's end), the server's order of a moved picture, and refills the cache the write emptied.
- `renameItem`: the PATCH answer patched in; no read. `moveIds` (Move to, Tag as): every answered row patched; if any
  picture failed the page still reads the Library again (the list may be out of step). `o.onChange` still runs (the
  character page's frame keeps its own read).
- Unchanged: Remove (its Undo toast restores rows, so the read stays), uploads, folder create / delete, link writes.

## Numbers
The page no longer waits for a whole-Library read after a Rename / Move to / Tag as: 753 kB and 600–809 ms (live, 12-08)
off the busy time of each; a run of them inside 1.5 s makes one read instead of one each; the PATCH itself is unchanged. With the memoised grid (PR 261) the patched list redraws only
the changed tiles. Not walked live: a rename saves (admin walks press nothing that saves); the golden carries it.

## Gates
tsc 0 · lint 0 errors · wan 7/7 · `npm run library-patch:golden` 8/8 (new; 4 of 4 planted faults caught) · the 11 goldens
that read the Library identical to main (library-ui 147/162, raw-done 161/161, library-grid 19/19) · build clean.
