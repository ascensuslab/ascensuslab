# FL2 · Library: the Filters button (2026-12-14)

**Replaced the same day by FL3** (`2026-12-14-fl3-people-dropdown.md`): Added by alone, as a dropdown. The Filters button, Model, Added date,
`libraryFilterModel.ts` and `LibraryFilters.tsx` are gone.

**Ask (Adam, 12-14):** in Media · Library, the same Filters button as Saved: who added a picture, whose model folder holds it,
the day it was added.

**The button.** After the search, its number = the sections on. Header row 1 stays on one line from 1280 px, also with Select
mode's bar: the page's total gives way first, then the search (down to 110 px), then the crumb. On the phone it opens the
shell's sheet; the Library had no filter pattern there.

**The cases decided.**

| Case | Answer |
| --- | --- |
| Nobody recorded, or a removed member | Unknown (the tile shows no name for either) |
| No team | no Added by section; a link's `who` filters nothing |
| In a model's folder | a link to her, at any path, as the tree counts; her ★ default alone is not in her folder (LB6) |
| Several models ticked | in at least one; "In no model's folder" adds the pictures without any link |
| More than 8 models | « Search models » above them, as in every model menu |
| A model's folder is open | no Model section: the tree chose her. Its part is dropped, the number follows |
| Another folder opened | Added by and Added stay |
| All outfits | Added by and Added through the same button; its own model chips stay the only model filter |
| A link names a model or a person that is gone | that part filters nothing and isn't counted |
| Nothing left | "Nothing matches" · Clear filters (kind chip and search too), never "Nothing here yet." |
| A selected picture the filters hide | stays selected, "n hidden"; in All outfits it leaves the selection (RD1p) |
| An upload while filtering | the search and the filters are cleared: the new pictures are in view |

**The data.** No table, no route: `GET /api/wardrobe?library=1` already gave `uploaded_by`, `created_at` and the links.

**Files.** New: `components/library/libraryFilterModel.ts` (pure), `LibraryFilters.tsx`. Changed: `libraryModel.ts` (the URL, two
words), `LibraryBody.tsx`, `LibraryPage.tsx`, `AllOutfits.tsx`, `library.css`, `app/(app)/library/page.tsx`. Shared parts:
`ui/filters/Filters.tsx` + `filters.css` (`phone`, a person section's own title, a long list that scrolls, an initial for a model
without a photo). Beside it: an unused import out of `saved/savedView.ts`; `originals:golden` follows the engine's new name (PC1).

Goldens: `library:ui-golden` (K). In a real browser, on fake data, no server: `scripts/library-filters-walk.mts`.
