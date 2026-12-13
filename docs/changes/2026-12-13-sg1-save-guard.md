# SG1 · Saving content made for one character into another character's folder asks first (2026-12-13)

**Ask (Adam, 12-13):** content generated FOR one character (e.g. made with Katzu as the Studio's character) could be
saved straight into ANOTHER character's folder (Elena's) in one click — almost always a mistake. Warn before such a
save; same character, or content with no known character, goes through as today.

**How an output knows its character.** Its `generations` row: Subject 1 (`character_id`), else
`params.characterIds[0]`, else a model run's `params.run.characterId` — `lib/saved/model.ts rowCharacterOf`, the rule
Saved already uses for a save's own character and its Character filter. A character that is gone = unknown.
**How a folder knows its character.** CF1: the top-level folder linked to her (`saved_folders.character_id`); a
subfolder at any depth belongs to its top folder's character. A free folder belongs to no one.

**The one guard.** `lib/saved/saveGuard.ts` (pure): `saveGuardOf({ op, folderId, tree, items, others, names })` → the
question or null; `SAVE_GUARD_COPY` the words; `herSaveFolderOf` where "instead" saves (her Generations, else her
folder). `components/saved/useSaveGuard.ts` reads the rows' characters and the account's characters' names in the
browser (RLS, no route) as soon as the picker knows its rows; a failed read = no question.
`components/saved/SaveGuardDialog.tsx` asks — the app's `.rs-dialog`, never a native dialog:

> **This was made for Katzu.** Save it to Elena's folder anyway?  · [Save to Katzu instead] [Save to Elena anyway] **[Cancel]**

Several at once: one question — "3 of 5 were made for Katzu." / "These 4 were made for Katzu and Isa." "Save to Katzu
instead" only when EVERY item was made for that one character and her folder is there. A move says "Move … anyway".
Cancel is the main button and has focus; Esc and Enter cancel (Enter presses another button only after Tab moved to
it); the scrim cancels; Cancel goes back to the folder list, nothing written. Every button has a tip.

**Where it sits.** `components/saved/SavePicker.tsx` (Save / Move here) — every place that saves or moves an output into
a chosen folder opens this picker: the Studio's Save (a try's header, Select's « Save N » — a right-click on a try opens Select), the
Feed (a tile's bookmark, the set bar's Save to…, the lightbox), a character's Made with lightbox, Saved (Move to… from
the set bar and the lightbox, Save to… on an output), the Content Tracker send's « Choose a folder ». A move between
her own subfolders never asks.

**Not guarded, on purpose.** Trending reels / pictures, uploads (nothing made for anyone); Saved's drag onto a folder
(reels only — an output tile has no drag); the Content Tracker's « Save for Katzu » (her own folder, by the content's
own character); an edit's copy saved beside its source (`lib/editedMedia.ts`); the Library (Save to Library, Assign to,
Add to / Move to, a drag onto her row): its pictures are outfits shared between models by design (RD1o, several
models at once), and Save to Library pre-picks the model whose Raw the photo came from, not the Studio's character —
a warning there would fire on the designed flow; the character page's references (file uploads). Server routes, the
MCP connector: unchanged.

Golden: `npm run save-guard:golden` (19: the rule + the sources). No route, no table, no migration.
