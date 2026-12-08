# OP10 · The Library's read starts with the page (2026-12-08)

Wave 3, slice B, follow-up the audit asked for after the waterfall in `audit-1207/wave3/op10.md` ("Follow-up").
Bartolic's word: "Start, merge each as it passes".

## Why
Measured live (admin, team account, 907 pictures): on a cold load of /library the list read
(`GET /api/wardrobe?library=1`, 754 kB JSON / 106 kB on the wire) only started once the page's scripts had run
(1.07–1.46 s), and on a click from another page 0.52–0.62 s after the click; the tiles follow the answer by ~40 ms.
The read itself costs ~0.7 s. So the read started late, not slow.

## What changed
- `src/lib/early/libraryEarly.ts` (new, no dependencies): `LIBRARY_READ_URL` is the ONE address (fetchLibrary reads it
  too). `LIBRARY_EARLY_BOOT` is an inline script the root layout runs beside `THEME_BOOT`: on a document load of
  exactly `/library` it starts the same GET (no-store, same-origin) and keeps the promise and its start time on `window`; it never throws
  and never rejects (any failure → null). `takeLibraryEarly()` takes it ONCE and only while it is at most `LIBRARY_EARLY_MAX_MS` (10 s, the Studio's bound) old; an older one is dropped and cleared, so a page that never asked never shows an old list as current (the audit's hold on 281); `earlyOr` uses it only for a clean list
  (`items` an array), anything else (401, offline, bad JSON, an error answer) → the normal read, which reports the error
  as before. No React preload hint.
- `fetchLibrary` (wardrobe.ts): its cached fetcher is `earlyOr(takeLibraryEarly(), () => call("GET", LIBRARY_READ_URL))`.
  Both write paths drop an untaken early read next to `invalidate(WARDROBE_PREFIX)`, so a write always leads to a new read.
- `src/components/shell/warmers.ts` (new): the shell's ONE press listener (it was OP9's `useStudioEarlyOpen` in
  `studio/play/openEarly.ts`, moved here and made a table): `WARMERS` maps an exact path to a warmer called with
  (the link's URL, who), `who` resolved once by `useKeeper`. Rows: `/studio` (OP9's `startOpen`, byte for byte) and
  `/library` (`fetchLibrary()` through the client cache, which shares a read in flight). Pointerdown for the mouse only,
  click for touch / pen / keyboard, capture phase; no hover. `warmOf` is the pure rule; `warmRule.ts`'s `pressedPathOf`
  (same origin, a plain left press, no new tab / download, not the page already open) also answers OP9's
  `leadsToStudio`. To warm another page: one row.
- `scripts/studio-open-golden.mts`: three wiring pins repinned from openEarly.ts / `useStudioEarlyOpen();` to
  warmers.ts / `useWarmers();` (the listener's capture lines, the `/studio` row's `startOpen` line, the shell call);
  every behaviour pin unchanged (51/51).

## Proof
`npm run library-early:golden` (65): the boot script run in a VM (only `/library` starts it, one call at the one
address, 401 / offline / bad JSON → null, never a rejection or a throw), taken once and only while young (older dropped and cleared; the boot script writes the time), the warmer called with the keeper inside a try, the fallback for every unclean
answer, the single address, both writes dropping it, and the press rule (mouse pointerdown, touch click, modifiers,
new tab, download, other origin, the page already open). Planted faults (not taken once; any truthy answer used; a
literal address; one write not dropping it; a prefix match on the path; the Library row emptied) each turn it red.
Numbers and request counts: the PR body and `audit-1207/wave3/op10.md`.
