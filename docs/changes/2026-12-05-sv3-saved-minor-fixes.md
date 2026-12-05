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
