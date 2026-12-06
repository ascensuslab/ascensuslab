# SL4 · The Studio's Library has the Library page's folders (2026-12-06)

**Ask (Adam, 12-06):** in the Studio, the right side's Library showed clean pictures only (SL3), so a RAW outfit could not
be picked there to clean it. Media › Library has one folder tree on its left (each character with Raw · Clean · her folders
under them, then Pictures); the Studio's Library should show those same folders.

**Built:**
- The Library source (`src/components/studio/play/source/SourcePane.tsx` → `LibraryFeed`) gets a folder rail at its left —
  the Library page's tree, read as it is: `libraryModel.libraryTree` over the page's own read (`fetchLibrary`, the same
  cache) and the Studio's characters (the page's order), drawn with the page's rows (`LibraryBody.TreeRow`, library.css).
  Same names, same order, no counts (the page's tree shows none).
- First entry, picked by default: **All clean** = the view as it was (Kind menu, Whose menu, search, clean pictures only, the
  Studio's character first when she has clean pictures). Nothing about that view changed.
- A folder picked shows that folder's pictures as the page shows them (her row = her Clean; Raw and Clean deep; Pictures =
  every picture), Raw included, still filtered by the Kind menu and the search box; the Whose menu hides while a folder is
  picked. Empty folder → "Nothing in this folder yet." The tiles are the Library tiles as before (drag or + into the bar,
  `from: "Library"`).
- The rail is 196 px, sticky at the pane's top and as tall as the pane (its own list scrolls); a toggle at the filter row's
  left hides or shows it ("Hide the folders" / "Show the folders" on hover). On the phone: no rail, a "Library folder" Menu
  (the Saved feed's, indented options) at the filter row's left.
- Pure helpers in `src/components/library/libraryModel.ts`: `railFolders`, `railPick` (a folder gone since → All clean),
  `folderPicks`; the hook `useLibraryFolders` in `src/components/library/useLibraryPicks.ts`. The Library page and its
  tree are unchanged.

**Not changed:** the Add sheet's Library tab (`studio/play/PickSheet.tsx`) stays clean only, without folders. The picked
folder is not kept across visits (CSW7's `KeptView` has no field for it; it stays while the Studio is open).

**Checks:** `npx tsc --noEmit` 0 · `npm run lint` 0 errors · `studio:source-golden` 53/57 (8 new SL4 cases pass; the 4
failures are the ones already failing on origin/main) · `studio:keep-golden` 39/39 · `saved:golden` 299/299 ·
`library:ui-golden`, `characters:ui-golden`, `studio:play-golden` (a CSS import under tsx) and `studio:ui-golden` (a
`design/` fixture missing) fail on origin/main too, unchanged.

No migration, no new route, no paid call.
