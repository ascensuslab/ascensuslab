# SV1 · Saved audit fixes (2026-12-05)

A read-only audit of the Saved section found eleven faults. This slice fixes them; nothing in the schema, the routes'
shapes or the wording of Wan prompts changed. Golden: `npm run saved:golden`, section (p).

| # | Fault | Fix |
|---|-------|-----|
| 1 | Bulk writes over 200 items were refused whole (the routes take ≤ 200 ids of each kind) | `useSaved.ts` `inBatches`: save, save outputs, move, remove, Move to Trash and Restore are cut into batches of 200 (each kind), sent one after the other, the answers added up (`addAnswers`). A batch that fails stops the rest: `SavedBatchError` ("Stopped after 200 of 450: the other 250 were left as they were. …" / "None of the 201 were changed. …"); a single batch keeps the route's own words. The tree is re-read either way; Undo and the outputs' marks cover what was answered |
| 2 | The folder list was read once per browser session | `useSavedTree({ fresh: true })` on the Saved page and every save picker: a re-read on mount, de-duplicated (`freshSavedTree`: none while one runs or within 2 s of the last). `findSavedOutputs` re-reads the tree before answering when its home sits under a top folder the tree doesn't know (`homeUnknown` — the server may have just made her folder) |
| 3 | A write during a running tree read reused that (older) read | `refreshSavedTree(afterWrite)`: writes queue exactly one more read after the running one, however many writes land meanwhile |
| 4 | An edit saved from Saved's lightbox did not show in Saved › Outputs | `SavedPage` re-reads its list on `onOutputsChanged` |
| 5 | Dragged items stayed selected; a later Remove claimed them | `onDrop` clears the set (as the set bar's Move); Remove / Move / drop count only what was sent — items with no save in this view are named ("3 no longer here — left as they were."), and "Nothing removed / moved" when none was sent |
| 6 | Move to… moved only the newest save | `moveGroupsOf` (savedView): every save in scope leaves its folder (the route drops the second as "already"); used by the set bar, the drop and the lightbox's Move to… (`LbSaved.groupsOf`) |
| 7 | No busy guard on Remove / folder Delete | Remove: a ref guard, the list re-read in `finally`; Delete confirm: a busy flag (`aria-disabled`); a refused delete re-reads the list and the tree |
| 8 | `Select all {n}` counted loaded entries only | `selectAllMissingOf`: while pages are missing and nothing filters, the unread entries and outputs are added |
| 9 | Trending's bookmark never said "Saved in 2 folders" | `PickerDone.saved` / `SaveToRow`'s `added`: a save the route answers as new adds one folder to the tile's count (a picture's save, or a set only partly new, keeps "at least saved") |
| 10 | Every 23505 read as a folder-name clash | `store.ts` `check`: folder writes keep the clash words; pointer writes answer `POINTER_CLASH` (409) |
| 11 | Unfinished generations could be saved | `saveOutputs`: only `status = "completed"` rows; the others are `missing` (the answer's shape unchanged) |

Not verified here: a logged-in walk (no dev server in this slice), the batches against the real routes (the golden stubs
`fetch`), and team-member / agent folder changes appearing live (covered by the re-read on mount, not by a push).
