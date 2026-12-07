# OP7 · C3: the Library's screens show the reads that land, never an older one (2026-12-07)

Overnight slice C (brief `audit-1207/overnight-brief.md` C3: LIB-5, LIB-6, LIB-8, LIB-9, LIB-10), on Bartolic's overnight
word of 12-07. No SQL, nothing paid.

## What changed

- **LIB-5** `useLibraryData.patchLinks` bumps `seq` (a Library read already in flight started before the link write: its
  answer is dropped; the writer's `invalidate` already keeps it out of the cache) and schedules **one** read 1.5 s after
  the last link write (`TRAILING_READ_MS`; a run of drags / Done marks makes one read). Timer cleared on unmount.
- **LIB-6** `useLibraryData` subscribes to `LIBRARY_KEY`: a value that lands behind the page (the cache answered an older
  copy at once and read again; another view's read) is shown, no extra request; a read already shown is not set twice
  (`shown` ref). All outfits subscribes to `OUTFIT_PAIRS_KEY` the same way (pairs read again behind it are shown).
  OP2a's 30 s page cache keeps the RSC shell only; this is the client data cache, unchanged in TTL.
- **LIB-8** one Esc rule for the page: `escLayers.ts` (`layerAboveDetail`, moved out of `LibraryDetail.tsx`, which
  re-exports it). Select mode's Esc (LibraryBody) and All outfits' selection Esc wait while any menu / dialog / listbox is
  open; « Remove from ▾ » closes on Esc first (capture, handled), so the selection stays.
- **LIB-9** `useLibraryPicks` and `useLibraryFolders` share one read (`fetchLibrary`, subscribed): the Studio's Library
  source no longer reads the whole Library twice (`/api/wardrobe` + `/api/wardrobe?library=1`, ≈ 730 kB each for the
  team account). Interfaces unchanged (D's files untouched). The Save to Library popover (`studio/play/session/
  SaveToLibrary.tsx`, D's file) still reads `fetchLibrary` itself — it now hits the same cache entry; not edited tonight.
- **LIB-10** « Used in » kept per picture for one minute (a failed read is not kept; follow-up of the audit read: a run started from the page shows after the minute, not only after a reload).

## Proof

`npm run library:reads-golden` (new, 9 checks: the cache behaviours the hooks rely on — a background re-read is heard,
an invalidated read in flight is heard by nobody — `layerAboveDetail` on stubs, and the wiring). Repins (the rule moved
file): `pair-view-golden` E 5 and `library-handoff-golden` B / C read `escLayers.ts`. Local walk of /library (see the PR).

## Not tonight

Delete of many in one request (a delete path), LIB-2 (the page as one component: a redesign) — measured in the result
note.
