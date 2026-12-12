# SP-W5 7 · The Library's early read leaves with the first stylesheet, not after (2026-12-12)

The audit's read: the Library's boot (OP10, `lib/early/libraryEarly.ts`) was still a plain inline script, which
waits for every stylesheet ahead of it and holds the parser (the thing PR 327 fixed for the Studio). On www (3 cold
loads each, cache off, 12-12): the Library's read left 44–148 ms after the document's first stylesheet request;
History's (an async module) 1–4 ms after.

## What changed
- `src/app/layout.tsx`: `LIBRARY_EARLY_BOOT` is an async inline module beside the Studio's, History's and Trending's,
  in the body ahead of the theme script (the one plain inline script left).
- `libraryEarly.ts`: History's taken mark. `takeLibraryEarly` sets `LIBRARY_EARLY_TAKEN_KEY` first, whatever is there
  (a write's drop too); the boot reads nothing once it is there (an async module may run after the page's first read).
- The same read, the same address, the same take and fallback otherwise.

## Checked locally (dev)
`/library`: one `GET /api/wardrobe?library=1`, before the last script request, 120 tiles, 0 console errors, the taken
mark set.

## Pins
`npm run library-early:golden`: the boot run as strict code (a module); a boot after the take reads nothing; the take
sets the mark first; the layout runs it as an async module, once, ahead of every plain inline script (SP-W5 7 REPIN of
"the layout runs the boot script"). 3 red on the base, 67/67 here.

## Sign-out drops it (the audit's read of 355, same shape for both)
- `dropLibraryEarly()` (libraryEarly.ts) clears the read and sets the taken mark, as `dropTrendingEarly()` does; the
  account menu's sign-out calls both right after `auth.signOut()` (a soft navigation keeps `window`, so a read left over
  would otherwise be offered to the next account within its 10 s).
- The Library's key is its one address: the boot and the page read the same `LIBRARY_READ_URL`, with no parameters.
- library-early-golden: a drop check and a sign-out wiring check (both drops). Plants: no Trending drop, no Library drop,
  a drop without the taken mark, a drop that keeps the read — each 1 red.
