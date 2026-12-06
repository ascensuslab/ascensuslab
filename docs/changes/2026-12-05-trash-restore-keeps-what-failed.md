# 2026-12-05 · TR1 · a Trash restore keeps what could not come back (APPLIED)

**Status: applied by Daniel on 2026-12-05** on the production project (`supabase/2026-12-05-trash-restore-keeps-what-failed.sql`).
The app reads the new `left` field since TR1b (below).

## The defect

In `supabase/2026-11-25-trash.sql`, `trash_restore` put back what it could, counted the rest as "skipped", then deleted the
Trash row anyway. The skipped rows were still in that row, so they were gone for good. This happens whenever a row's parent
is not there (yet), or a clash cannot be settled:

- **(a)** Remove saves from "Anna/walking" (Trash row R1), then delete that folder (R2). Restore R1 first: every save fails
  (no folder), and R1 is deleted. Restoring R2 brings the folder back empty.
- **(b)** Delete A/B, then delete A. Restore B first: B, its subfolders and its saves are lost.
- **(c)** Restore a character's folder after she has a new one: the one-folder-per-character index refuses it, and the
  "(restored)" retry kept the `character_id`, so the whole tree is lost.
- **(d)** Restore a folder whose "… (restored)" name is taken too: lost the same way.

A smaller one: `trash_delete` copied the rows before its delete, in separate statements. A save committed in between was
deleted with its folder (cascade) but never copied.

## What the file changes

The file re-creates three functions with the same signatures. The answers stay the same, plus one new field.

1. **`trash_restore`** deletes the Trash row only when everything came back. Otherwise the row stays, with its payload
   rewritten to exactly the rows that failed (parents first) and the set-null references that point at them. `count`
   becomes the number of roots that failed (or of rows left). A later restore, once the parent is back, brings them.
   - The answer gains `left`: the rows still in the Trash (0 means the row is gone). `restored`, `skipped` and `kind` are
     unchanged.
   - The references whose parent did come back are set now. Before, one missing parent made its whole group fail.
   - Restoring the missing parent's own Trash row automatically was not done: keeping the failed rows is enough, and
     restoring them again after the parent works.
2. **`trash_put_back`**
   - A Saved folder whose name is taken comes back as "… (restored)", then "… (restored 2)", and so on: the first free
     sibling name, 80 characters at most.
   - A folder whose character already has a folder comes back as an ordinary folder (`character_id` null). No constraint
     prevents it: `saved_folders_character_top` allows null, and there is no foreign key on `character_id`.
   - A row whose id is already there, or a save whose same pointer is already in that folder, counts as back (nothing is
     missing). Without this, such a Trash row could never empty. Before, it was "skipped" and deleted, so the end state is
     the same.
3. **`trash_delete`** locks first (`FOR UPDATE`): the roots, then every row the delete takes. It collects again until no new
   row turns up. An insert under a locked row waits for the delete and then fails, so nothing slips between the copy and
   the delete. The table list keeps `workflow_presets` (2026-11-27).

Everything else behaves exactly as before. The file is idempotent (create or replace only) and touches no data. To take it
back, re-run the three function bodies of `2026-11-25-trash.sql`, then `2026-11-27-trash-owner-final.sql`.

## Proof

This was run on a throwaway `postgres:16` container on the VPS, now removed. It used a minimal copy of the tables
(`saved_folders` / `saved_items` with every constraint and index from phase-bg, bk, bq and 2026-12-03, plus `characters`,
`character_assets` and stubbed `auth.users`) and the 2026-11-25 + 2026-11-27 functions. The same script was run before and
after the file (the file was applied twice).

| scenario | before | after |
|---|---|---|
| (a) restore R1, R2, R1 | R1 gone, 0 saves in "walking" | R1 kept (left 2), then restored 2: 2 saves |
| (b) restore B, A, B | B, C and 2 saves lost (1 folder left) | B kept (left 4), then 3 folders and 2 saves |
| (c) old character folder | skipped 1, tree lost | back as "Anna" with `character_id` null, subfolder and save back, the new folder keeps the link |
| (d) "Walk" and "walk (Restored)" taken | skipped 1, lost | back as "Walk (restored 2)" with its save |
| normal: subfolder, character with 2 refs and a save pointing at her | restored, reference re-set, Trash empty | identical (+ `left: 0`) |

Not raced in the test: the `trash_delete` lock (two sessions at once). It rests on Postgres's rule that a foreign-key check
takes `FOR KEY SHARE` on the parent, which waits on `FOR UPDATE`.

## TR1b · the app follow-up (TypeScript, 2026-12-05)

- `restoreTrash` (`src/lib/trash/store.ts`) sums each answer's `left` (`rowsLeft`: absent or not a number → 0, so an older
  database still works) and `/api/trash/restore` answers `{ restored, skipped, left, missing, kinds }`.
- The restore toast's detail is `restoreDetail` (`src/lib/trash/model.ts`): with `left > 0`, « n could not come back yet —
  they stay in the Trash. Restore what they belong to, then try again. » (singular: « 1 … it stays … what it belongs to »);
  with `left = 0` and rows skipped (an older database), « n could not come back. ». The Trash page and the Undo toast use it.
- The Trash page re-reads the list from the server after every restore (it already did), so a row with `left > 0` stays
  with its new count; with `left = 0` it is gone as before.

## Daniel's decision (2026-12-05)

- Saving one file of a multi-file generation saves the whole row: keep as is.
