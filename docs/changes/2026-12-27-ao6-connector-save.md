# AO6 · the Claude connector saves into a Saved folder (2026-12-27)

**The ask.** Bartolic, 12-27: "yes make sure the connector has that ability please". The Content Tracker only takes files
saved in a character's folder, and the connector had no save: 21 upscales had to be saved through the browser first.

**The decision.** One tool over the app's own save, no second path (`src/lib/mcp/appSave.ts`, server 2.8.0):
`save_to_folder { folder? | folder_name?, files, note?, anyway? }`.
- Up to 200 of the account's own generations (URLs, generation ids, `<id>#<n>`) through `lib/saved/store.ts saveOutputs`:
  one pointer per folder and generation, a repeat = already there, `saved_by` = the token's person. A save holds the whole
  generation, as in the app.
- The folder must be there already; an unknown or ambiguous name is refused with the folders listed.
- **No confirm code**, unlike the Content Tracker send: a save is free, stays inside the app and is undone with Unsave.
- The app's **save guard** (SG1) holds: one character's work into another's folder is refused with the question to ask the
  person and her own folder's id; `anyway: true` is their yes.
- Not finished, in the Trash or not the account's → `not_saved`, each with why; the rest is saved.

**Files.** `appSave.ts` (new), `appTracker.ts` (`filesPicked` exported, `savedFolderOf` taken out of its folder read; the
"not a generation" words no longer name the Content Tracker), `server.ts`, `types.ts` (instructions), `guide.ts`,
`scripts/saved-golden.mts` ((ao6), over the memory store), docs/MCP.md, CODE_MAP.

**Not tested:** a call on the live account. **Migration?** None.
