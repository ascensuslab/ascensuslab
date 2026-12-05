# SV3 · Saved minor fixes (2026-12-05)

Three defects from the Saved audit. No schema change, no route shape change. Golden: `npm run saved:golden`, section (v).

## SV3a

| # | Defect | What the code did | Fix |
|---|--------|-------------------|-----|
| A4 | Two concurrent folder moves can create a loop | `moveFolder` checked "not into my own subfolder" on its own read only: A into B and B into A at the same time both landed; `buildTree` drew only folders whose parent is null or gone, so the two folders (and everything under them) vanished from the tree | `store.moveFolder` reads the ancestry again after its write (`model.loopsAbove`); a move that closed a loop is undone (old parent back) and refused, `SAVED_ERR.moveLoop` (409). `buildTree` draws a loop already in the rows from its first folder at the top; moving one of them to the top repairs it. No SQL needed |
| A6 | Move drops a duplicate pointer | Server: `moveItems` keeps one pointer per (folder, item) in the target, deletes the leaving one, answers `already`, and hands a pinned `file` to the kept pointer (SV2a) — correct. The screens: `SavePicker` folded `already` into its count and both move toasts said only "Moved to …", so a merged save disappeared without a word | `PickerDone.already`; `savedView.moveDetailOf` → "N were already there — kept once." in the set bar's / picker's and the drop's toasts. Server behaviour pinned by a golden (the file is kept whichever pointer had it) |
| A8 | A deleted character's folder | Her folder and its saves were never touched (good), but `moveFolderRule` still refused moving it under another ("a character's folder") and the tree still drew it as hers, against SAVED.md's "once she is deleted it is an ordinary folder" | `moveFolder` asks `characterNames`: once she is gone her folder moves as any folder and the move clears its link (the top-level check); `tree` drops a dead link from the node (`buildTree`'s `live`). Saves are never destroyed; a save for her id is refused (`badCharacter`, unchanged). Rule written in SAVED.md "Her folder" |

Not verified here: a logged-in walk (no dev server), the real database (the golden runs in memory; the undo of A4 is
application-level, so a crash between the write and the undo can still leave a loop — the tree then still draws it).

## SV3b

Golden: `npm run saved:golden` 295 (section (w), 7 new checks; section (l)'s meta words updated — the meta never says
"outputs" now).

| # | Defect | What the code did | Fix |
|---|--------|-------------------|-----|
| B7 | Counts: rows vs files | The tree's badges, All saved's and the meta count SAVES (a swap ×4 = one save, the documented row rule); the grid's Outputs heading, `{n} selected` and the Remove toast count TILES (four). The count line switched unit by itself: while pages were missing it took `output_total` (saves), once read the tiles — a folder of 61 reels and a swap ×4 + one picture read "61 reels · 2 outputs" under "Outputs · 5". The meta said "2 outputs in 1 folder" for those 5 tiles | `savedView.countTextOf`: the tiles shown once every output is read (even while reels page); until then "{n} saved outputs" (`countLine`'s `outputSaves`). `SAVED_COPY.meta` says "{n} saved" as soon as an output is in it; the tree's badges carry `SAVED_COPY.countTip` ("… an output with several pictures is one save"). No server change. Rule in SAVED.md |
| B8 | An edit made from the Feed is not filed | LE1's rule (the edit is saved in the original's folder) ran only on the Saved tab: `Lightbox` took the folder from `LbSaved.inOf`, which the Feed does not pass (it would add the In: / Move to… / Remove rows), so a Feed edit of a saved output landed in All generations only. Nothing else is auto-filed anywhere (no generation, not "her folder") — that part of the label is not a defect | `LbSaved.editFolderOf` (filing only, no rows); the Feed passes `useSavedMarks.savedFolderOf` — the original's first folder by path (its saved tag's first; a folder just made named by `fresh`); `Lightbox`'s holder = `inOf ?? editFolderOf`. Rule written in SAVED.md |
| C | The Feed's folder list read once per session | `FeedNext` and `useSavedFiles` (the Studio's saved tags) called `useSavedTree()`: the tree read on first use only | `useSavedTree({ fresh: true })` in both (the same `freshSavedTree` de-duplication — none while a read runs or within 2 s) |

Not verified here: a logged-in walk (no dev server, no browser) — the Feed's edit filing and the tooltips are proven by
pure checks and wiring checks only. With the original in several folders the edit goes to ONE (the first by path).
