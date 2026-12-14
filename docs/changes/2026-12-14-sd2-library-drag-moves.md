# SD2 · Library: a drag onto a folder moves (2026-12-14)

**Ask (Adam, 12-14):** in the Library, select pictures, press on the selection and drag it onto the folder of his choice: they
move there.

**Before.** A drop on another character's folder only added a link: the pictures stayed in the first one's folder too. A
selected picture moved at once painted (unselected) instead of dragging.

**The drop**, by the open view (`libraryDropModel.ts` `dropPlanOf`):

| The open view | Dropped on | What happens |
| --- | --- | --- |
| a folder of A | a folder of B | linked at B's path, then unlinked from A |
| a folder of A | another folder of A | her link's path changes, as before |
| Pictures | any folder | added, nothing removed, as before |

Link first; only the pictures whose link the answer confirms leave A. The unlink refused: « … are in both Anna and Elena ». A
picture with no link to A (her ★ default, one picked in another folder) is only added, said in the toast. Everything there
already: « Already in Elena · Clean », nothing sent. One drop is written at a time.

**Undo.** On a move's toast, 10 s. A's links come back from the Trash rows the unlink wrote (path, who, when), then B's go back
to what they were by compare-and-set, with the clean outfits a Done brought. Not offered when it would not be exact: a write
failed, no Trash row, the clean outfits' follow failed, or the drop in B's Raw starts the Raw sort (a raw never sorted: it may
be filed in Clean a minute later).

**The gesture.** Saved's (SD1): `dragPressOf`, `dragAction`, `holdOnDragTile`, `data-selbox` (28 px target). Touch, the phone
and her character page's section: unchanged.

**Side effects to know** (the server's rules, unchanged). A raw moved to B's Done brings its clean outfit to B's Clean, and A
keeps that outfit in hers. Any other move leaves the raw's outfit, or the outfit's raw, with A. A Clean outfits batch still
running files its result with whoever holds the raw when it ends, unless it was given a destination. A raw never sorted dropped
in B's Raw starts its Raw sort. Each move between characters leaves a « removed from A » row in the Trash.

**Not built.** The tree has no closed rows, so nothing to open under a held drag. All outfits has no drag.

**Files.** `components/library/` `libraryDropModel.ts` (new), `LibraryBody.tsx`, `libraryModel.ts` (words), `library.css`,
`PictureMenu.tsx`; `lib/trash/undo.ts` (`restoreTrashRows`, moved from the picture menu).

Goldens: `library:ui-golden` (J, and repins in p, C, H), `context-menu:golden` (I 5 repinned). The gesture in a real browser, on fake data, no server:
`scripts/library-drag-walk.mts`. No route, no table, no migration.
