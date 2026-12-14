# SG2 · Save to: each model's folder (2026-12-14)

**Ask (Adam, 12-14):** « Save to » saves every selected output into ONE folder. When the selection holds outputs of
several models, one option should save each output into the default folder of the model it was made for.

**The option.** One row at the top of the Saved picker's list, « Each model’s folder », with the split under it
(« Aria 20 · Katzu 14 · Anna 12 ») and, when some have nowhere to go, « 3 without a model folder stay out ». It is there
only for a save of outputs (no reels, no post's pictures, no move) made for at least two characters who have a folder;
it hides while « Find a folder » is in use.

**The rule.** `lib/saved/saveSplit.ts` (pure): `saveSplitOf({ tree, items, names })` → the groups, most outputs first,
and the ids left out; null = no option. An output's character and the live names are SG1's facts (`useSaveGuard.ts`, no
new read); the folder is SG1's `herSaveFolderOf` (her Generations, else her folder).

**Picked first.** The row is selected when the option appears, unless the user already picked a row. The facts arrive a
moment after the picker opens: Save pressed before that still waits for them, and SG1's question then asks, as before,
about the folder that was selected when Save was pressed (`guardTo`).

**Saving.** One `saveOutputsToFolder` per model, in sequence, no SG1 question. A failure stops there, shows in the
picker and keeps it open; Save again is safe (`store.saveOutputs` skips an output already in the folder).

**The answer.** `PickerDone` gets `split` (folder, name, ids per model) and `leftOut`; `folder` is then
`{ id: null, path: "3 models’ folders" }`. The Studio's and the Feed's toasts: « Saved 46 to 3 models’ folders », the
split, what stayed out, Open → Saved. The Feed marks each tile with its own folder, never one that stayed out.

**Content Tracker.** Its « Choose a folder » goes on to send every file as saved, so it passes `needAll`: the row is
offered only when nothing stays out.

**Files.** `lib/saved/saveSplit.ts` (new), `components/saved/SavePicker.tsx`, `saved.css`,
`studio/play/session/SaveTries.tsx`, `feed/FeedNext.tsx`, `ctExport/useCtSend.tsx`.

Golden: `npm run save-guard:golden` (28: section E + the sources). No route, no table, no migration.
