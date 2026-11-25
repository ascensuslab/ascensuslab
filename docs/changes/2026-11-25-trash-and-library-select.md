# 2026-11-25 · TR1 — the Library selects like Trending / the Feed; a 30-day Trash for every delete

**Asked (Bartolic).** "In the media library … the selection doesn't work exactly the same as in Trending Hub or Feed … hold to
select for all the rest images. And also if we accidentally delete some images, they should be able to restore in 30 days"
→ "the 30day delete should be for everything that is supposed to go into delete and there should also be like a rewind
then in the trashbin".

**Selection.** The Library page's tiles (`LibraryBody.tsx SelectTile`) now use the shared gestures of
`src/lib/ui/useHold.ts` exactly as Trending and the Feed do: a hold (450 ms) enters Select mode on the desktop too (was
phone only), and a mouse press that moves paints across the grid (`usePaint` — each picture entered takes the first one's
new state). Touch: the hold, then taps (a touch drag scrolls — the same as Trending / the Feed). The Library's own drag onto
her folders keeps working: a press held still past 450 ms then moved drags (Saved's rule); in the mode a desktop hold does
nothing, so a held drag keeps the selection whole. The tile is one `role="button"` element in both modes (a paint that
enters the mode must not swap the pressed element).

**Trash.** `docs/TRASH.md`. One mechanism for every delete: `trash_delete` copies the rows and their cascade into
`trash_items` before deleting, `trash_restore` puts them back; daily purge after 30 days. New page `/trash` (Media › Trash).
Migration `supabase/2026-11-25-trash.sql` — NOT APPLIED (until it is, deletes work as before and the page shows only the
Feed's outputs). Tested on a local Postgres 16 with the real FK shapes (cascade, set null, a self-referencing folder tree,
an identity column, the agency-names trigger, slot clashes, name clashes) and run twice.

**Goldens.** Repins: `library:ui-golden` (c) the confirm's words, (A) the same, (B) the tile is a `div role=button`, (H) the
hold and the paint; `shell:golden` the Media group has Trash (five checks). `characters:ui-golden` (j) was red on main
before this change. Green: wan 7/7, trending:ui, saved, mcp:saved, search, wardrobe:links, wardrobe:uses.
