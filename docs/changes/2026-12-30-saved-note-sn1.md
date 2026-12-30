# SN1 · Saved: a note and an outfit on what is to be remade (2026-12-30)

**The ask (Adam).** The team saves Trending content to be remade, and Daniel makes it: he has no way to know what they
expect from it. They need a free note, and an outfit when a specific one is asked for. Easy to use, without changing how
the Lab looks.

**The decision.**
- Writing it: in the « Save to » window (Trending content only), under the folders: a note box and an **Attach an outfit**
  button, each at the window's own size (a first version, one thin line, was read past by Adam). It opens in the same window: Upload first, then the Library's clean outfits (search, whose). A picture dropped or
  pasted on the note is taken too.
- Writing it on what is **already saved** (Adam: « not only the new ones », « when I select the Reel, or a right-click »):
  a right-click on it → **Add a note or an outfit** (or **Edit the note or the outfit**), in Saved and wherever else the
  menu finds it saved; Select mode → **Note & outfit** (the phone: its icon in the bar), one or many at once. One save:
  its note, written over. Several: what is written is added to each, nothing they held is lost. Generated pictures and
  uploads that are in Saved take one too. In « Save to », a folder that already holds it can be picked once a note is
  written: the note goes to the save that is there.
- On a Trending post that is in **no folder yet** (the note goes with the save): a right-click → **Save with a note or an
  outfit…**, or Select mode → **Note & outfit**: « Save to » opens with the cursor in the note. The phone's bar has no room
  for it (its Save sheet shows the note); its main button, whose words were cut at 390, is whole again.
- The same for everyone: no role is looked at anywhere, the saves are the account's, so every member writes, reads and
  edits every note.
- Reading it: the tile's small white tag (the note's first words, a hanger when there is an outfit; all of it on hover),
  then the whole note at the top of the details, the outfit opening full size. **Edit** there, or **Add a note or an outfit**.
- `saved_items.note` holds both, no migration: the words, then a last line `Outfit: <address on our storage>`. An address
  elsewhere is not an outfit. An outfit is never copied: it is the Library's picture or the upload.
- A note is never lost: a move carries it, a move onto the same content joins the two, a second save adds to it.
- Search reads the words, not the outfit's address. `find_media` (source saved) answers `note` and `outfit`.

**The files.** `lib/saved/note.ts` (the column, the words) · `api/saved/note` (PATCH one save's note, or a note added to several) ·
`components/saved/SavedNote.tsx` (the field, the outfits, the details' block, the tile's tag) · `lib/saved/{model,store}.ts` ·
`SavePicker`, `SaveRows`, `SavedPage`, `useSaved`, `unsave` · `contentMenu/{ContentMenu,contentModel,registry}` · `TrendingSelect`, `FeedGrid` · `Lightbox`, `PhoneLightbox` · `TrendingReels` · `lib/mcp/appRead.ts`.

**The gates.** tsc · eslint · `npm run saved-note:golden`, `content-menu:golden` and the other `saved*:golden` · `scripts/saved-note-walk.mts`
(1440 dark and light, the phone at 390, fake data).

**Migration?** None.
