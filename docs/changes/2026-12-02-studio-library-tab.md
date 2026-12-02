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
