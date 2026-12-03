# SL1 · Library on the Studio's right side (2026-12-02)

**Ask (Bartolic, 12-02 07:08Z):** the Studio's right-side switch (Output · Trending · Saved · Her photos · Templates)
gets a Library tab too, "so we have Saved and Library also there".

**Built:** `library` is a new source key (`src/lib/studio/source.ts`), between Saved and Her photos, in both the Image
and the Video Studio. Its feed (`SourcePane.tsx` → `LibraryFeed`) shows the Library the way the Add sheet's Library tab
does — one kind at a time (Outfits · Backgrounds · Props), filtered by whose (Everyone, or a character with linked
pictures; the Studio's character first when she has some; her clean folder first). Tiles drag into the bar or go in with
+, like the other feeds. The filtering moved into one hook, `components/library/useLibraryPicks.ts`, now used by both the
Add sheet and the new feed (no copy).

No migration, no new route, no paid call.

## SL2 · search (12-02 07:18Z)

Bartolic: "I need to be able to search in the library too just like I can there." The Library tab (and the Add
sheet's Library tab) get the Library page's search box: `libraryModel.searchPictures`, every word somewhere in the
picture's name, tags or description, inside the open kind / whose view. The field is `components/library/LibrarySearch.tsx`
(class `.st-libsearch`, play.css); on the phone it takes the filter row's free width.

## SL3 · clean only (12-03 01:50Z)

Bartolic: "in the Studio library, there should only be clean images that are displayed, not the raw variants." The
Studio's Library tab and the Add sheet's Library tab (one hook, `useLibraryPicks`) now list only pictures that sit in a
character's **Clean** (or a folder under it — the link's `paths` root). Raw links and pictures linked to nobody stay on the
Library page and are not shown in the Studio. "Everyone" = every clean picture; a character = her Clean; the counts count
clean only. Empty line: "No clean pictures here yet." No migration, no route change, no paid call.
