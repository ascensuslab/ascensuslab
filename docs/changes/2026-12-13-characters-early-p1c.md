# P1c · Trending + Saved: the character list starts with the document too (2026-12-13)

**Why.** P1b's A/B (b-results/profiles-boot-after.md, 48 cold loads) left the names at Saved's first tile frame at 0/99,
in both arms. The tile's name is OUR character's chip (trendingModel `tileOf` → `chip` = `r.character`), matched against
the character list: `useOurCharacters` → `fetchCharacters` → `GET /api/characters`. That read started only after the
page's code (~1.39–1.48 s). In 4 extra loads, the names landed 16–117 ms after it ended, every time. The early profiles
read was done before the first tile in every load, but the list was not. The audit asked for the list in the same boot.

**What.** `PROFILES_EARLY_BOOT` (lib/early/profilesEarly.ts) also runs `CHARACTERS_EARLY_START`, the statement History's
and a character page's boots already run. It sits behind the same path check: `/trending` with an empty query, and
`/saved` with no `folder`. Each read starts unless ITS OWN taken mark is set. Before P1c, the profiles mark ended the
whole boot.

The list's slot keeps every existing rule (lib/early/charactersEarly.ts, lib/characters.ts):
- fetchCharacters' first read takes it once (the client cache shares that read), under 10 s, and only a clean answer
  (`isCharactersAnswer`); anything else → the page's own GET.
- Every character write drops it at its start and again at its answer (`write` → `dropCharacterEarly`), and so do the
  wardrobe, sheet-build and Trash-restore writes.
- Sign-out drops it (AccountMenu).

profilesEarly.ts now imports charactersEarly.ts, which imports nothing.

**Pins.** `npm run profiles-early:golden` went from 77 to 105 checks.
- (a) The boot now makes two reads: the profiles, then the list. Each has its own mark (REPIN: the profiles' mark no
  longer stops the list). The other paths and queries start neither read.
- (e) The statement appears once, behind the path check. REPIN: the import rule.
- (f) New, by behaviour, under a real React 19 render of `useOurCharacters`, with the boot run in the same window:
  - exactly ONE `/api/characters` GET per document load on /trending, /saved and /saved?type=reel, and none by the page;
  - no boot on a query or a folder → the page's own GET;
  - a 401, a bad shape or too old → the page's own GET;
  - StrictMode → one GET;
  - a character write made on Trending or on Saved drops the slot at its start and at its answer, and the page then
    reads itself;
  - sign-out drops it.
- 12 plants, all red (/tmp/sp/plants-p1c.py). P1b's plants: 17 of 19 still apply, all red; the other 2 target the old
  boot text and are covered by P1c's plants.
