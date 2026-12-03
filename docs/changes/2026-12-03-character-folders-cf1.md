# CF1 · Every character owns her Saved folder (2026-12-03)

**Asked (Bartolic, 01:52Z):** "whenever a new model or character is created, automatically attach it to a folder in saved
tied to its name … the folders that we have for Anna, Elena, Isa, and Katzu become tied to the characters we already have,
and then we still have freedom to do any subfolders in there … when we are in studio, whenever we have the characters
selected … the priority display … that specific model folder". Then: "show me which folders will you match to which
model before you do that" — the list was shown and confirmed on a card (01:54Z, "Yes, link as listed").

**Built**
- `saved_folders.character_id` (migration `supabase/2026-12-03-saved-character-folders.sql`; the six production links in
  `supabase/saved-folders-2026-12/01-link-character-folders.sql`: Anna → Anna Lush, Aria → the new Aria (12-01), Elena,
  Isa, Katzu, Valentine). Duo scenario, Fails, unigirl pics, new folder, test-folder, model non existant stay free; the
  second account's Katzu folder is left alone (that account has no characters).
- A new character gets her folder (`store.characterFolder`, from `createCharacter`): an existing free top-level folder
  with exactly her name is linked instead of a duplicate.
- Renaming her renames her folder; retiring or deleting her never touches it. Her folder can't be deleted or moved under
  another while she exists. Subfolders are free.
- The Studio's Save: the start folder is `<her linked folder>/Generations` (no more name / first-name guessing), and her
  folder is shown first in the picker.

**Chosen without asking:** no FK (a character restored from the Trash keeps her folder); a name clash with another
character's folder makes "Name 2"; a failed folder write never fails the character's own save.

**Gates:** tsc 0 · lint 0 errors · saved:golden 221/221 · build.
