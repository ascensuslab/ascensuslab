# 2026-11-04 · LB1 — the Library tab: the wardrobe as a page (Fable — BACKEND; one Opus agent)

**Claim (2026-11-04 ~17:10Z, in flight).** NEW `src/app/(app)/library/page.tsx`, `src/components/library/LibraryPage.tsx` (+ `LibraryBody.tsx`),
`docs/LIBRARY.md`. EDIT `src/components/library/**` (the window refactored into a reusable body — behaviour unchanged), `src/components/shell/dest.ts`
(a ninth tab "Library" after Saved), `src/components/shell/PhoneStrip.tsx` (the switch), `AccountMenu.tsx` only if the phone needs it,
`src/lib/search/model.ts` if ⌘K lists pages, the library / shell / models-page / search goldens, `docs/CHARACTERS_BULK_WAN.md` (one pointer line).
Untouched: the Studio files, `src/lib/wan/**`, the MCP (92 tools), the API routes, the phone TAB_BAR.

**Ask.** Daniel, 2026-11-04: "we need library for clothing / background / misc items … basically Saved but for other stuff that's not content …
Library should be a shared thing where we store whatever references we need" → "go" (after the TEAM plan's naming decision: Saved stays Saved,
Characters stays Characters, a NEW tab Library — `docs/changes/2026-11-04-team-plan.md`).

**Decision.** The wardrobe becomes a page at `/library` with a strip tab, built from the pick window's parts (the window stays for picks): the folder
tree, search by tags, Upload, Manage; the three kinds shown as **Clothing · Backgrounds · Misc** (display words; paths and kinds unchanged); a
picture's detail (name, folder, the derived line, the labels as rows, tags, Open original, Rename / Move / Remove) and **"Default for…"** (a character's
★ default outfit set from the Library; the ★ chip on the tile). Labels and tags stay the agent's to write. Shared across the team once TM1 exists.
The per-character wardrobe (outfits belonging to a character, the Studio's Pick scoped to hers) = the outfit redesign, a design round after this.

**Migration?** None.

**Files (the Opus agent's diff — `opus5-changes/2026-11-04-library-tab/patch.diff`, reasons in its NOTES.md).**
- NEW `src/components/library/LibraryBody.tsx` — the window's body as one piece: `useLibraryData` (the pictures, the
  folders, the characters — now with their `default_outfit_id`), `useLibraryBody` (the state and the writes moved from
  `Library.tsx` as they were — upload three at a time into the open folder, move = a row update, remove = the row only;
  `renameItem · moveIds · removeIds` returned for the page's detail) + the parts (search, tree, folder buttons, sub-header
  lines, grid, actions, Move-to menu, file input), `TreeRow`, `FolderButton`, `FolderMenu`, the icons. The page-only
  options: `nav` (the URL's folder + search), `chipOf` (★), `tick: false`, `grabEsc: false`.
- `src/components/library/Library.tsx` — the window's frame only (modal / phone sheet, context line, None, pick-and-close,
  Esc, scrim); its markup as before but for the three words (16 before / after renders compared — NOTES); a `phone` prop
  for the golden.
- `src/components/library/libraryModel.ts` — `TOP_FOLDER_WORDS` + `topFolderWord` (outfits → Clothing, backgrounds →
  Backgrounds, props → Misc; display only), `folderLabel`, `folderPathLabels`, `LibFolder.label`; `headingOf` /
  `uploadCaptionOf` / `phoneFolderParts` read the words; the page's copy (`meta`, the detail's words, `defaultClear` =
  `SET_COPY.outfitClear`), `readLibraryUrl` / `librarySearch`, `LABEL_ROWS` + `labelRowsOf`, `tagsLine`, `LibCharacter`,
  `defaultsByItem`, `starChip`, `canBeDefault`, `defaultPatchOf` (the toggle). The search (Fable, after the review —
  Daniel's rule "tags live in ONE place … the finder's search box matches them"): `searchPictures` matches every word of
  the query in the slug, the display name, the tags or the derived line (`searchTextOf`) — the page's and the window's.
- NEW `src/components/library/LibraryPage.tsx` — the page (Saved's bands: crumb · meta · search · Upload · Manage; the
  window's sub-header as row 2; the tree in a 260 pane; the grid; the ★ chip; the detail panel / phone sheet with the
  rows, Default for…, Open original, Rename · Move to · Remove); `writeDefaultFor` (the PATCH). NEW
  `src/app/(app)/library/page.tsx` (Suspense; trending.css + library.css).
- `src/components/library/library.css` — the window's phone rules also name `.libp-root.phone` (same specificity); the
  ★ chip; the page, the detail, the phone page. `src/components/library/index.ts` — `topFolderWord` exported (the page is
  imported by its route only).
- `src/components/shell/dest.ts` — `StripDest` "library", the ninth tab after Saved, `destOf("/library")`.
  `src/components/shell/PhoneStrip.tsx` — `pushedOf("/library")` (the phone's pushed "Library", Back → the Feed).
  `src/components/shell/AccountMenu.tsx` — the phone popover's first row "Library" (the switch has no room at 390: ≈ 300 px
  needed, 252 free — NOTES). `src/components/shell/TabBar.tsx` — ONE line outside the claim, needed for the type:
  `phoneTabOf("library")` → null (no tab lit; `TAB_BAR`'s five tabs untouched).
- Goldens: `scripts/library-ui-golden.mts` 34 → 68 (REPINS: `uploadCaptionOf(null)` "to outfits" → "to Clothing";
  `phoneFolderParts("outfits/street").parent` "outfits/" → "Clothing/"; the two search checks' names — the rule — values
  unchanged), `scripts/shell-ui-golden.mts` 114 → 118 (REPINS:
  the nine tabs; the phone menu's text + Library), `scripts/models-page-golden.mts` 321 (REPIN: the nine tabs).
  `scripts/search-golden.mts` untouched (⌘K lists no pages; Saved is not there either).
- Docs: NEW `docs/LIBRARY.md`; `docs/CHARACTERS_BULK_WAN.md` (one pointer line under "Wardrobe").

**Gates (agent).** `npx tsc --noEmit` 0 · `npm run lint` 0 errors (27 warnings, none in the slice's files) ·
library:ui 68/68 · shell 118/118 · models:page 321/321 · search 69/69 · wardrobe:labels 11/11 · characters:ui 91/91 ·
saved 203/203 · wan 7/7 · mcp:notes 48/48 (92 tools).

_The build, the walk (/library 1440 light + dark + 390) and the landing: Fable's._

**Fable's review, gates and the landing (2026-11-04 ~18:40Z).** Decisions on the agent's questions: the phone reaches the Library from the
account menu + a pushed "‹ Library" screen (the Feed switch has no room for a fourth segment at 390 unless "Trending Hub" is shortened — Daniel's
word); the window says Clothing / Backgrounds / Misc too (one map); the one-line `TabBar.tsx` edit accepted; **the search matches the name, the tags
and the derived line** (Daniel's rule of 2026-10-03: "tags live in ONE place — the finder's search box matches them" — over the window's name-only
search; one function for the page and the window; two checks added). tsc 0 · lint 0 · library:ui 68/68 (34 before) · wardrobe:labels 11/11 ·
shell 118/118 · models:page 321/321 · search 69/69 · characters:ui 91/91 · saved 203/203 · mcp:notes 92 tools · wan 7/7 · `npm run build` clean
(`/library` in the output) · walk 17/17 (`design/showcase/lb1-walk.mjs`, untracked: 1440 light + dark — the tab lit, "Library · 319 pictures in
17 folders", Clothing / Backgrounds / Misc in the tree, 319 tiles, a background's detail and an outfit's detail with its label rows and Default
for…, a search "gym" 319 → 37; 390 — the account menu's Library row, the pushed screen with Back, the tree, a tile's detail sheet; 0 console
errors; shots in `design/showcase/out/lb1/`).
