# P1b · The followed profiles' read starts with the document on Trending and Saved (2026-12-13)

**Why.** The helper split the read on www after P1a (b-results/profiles-split-after.md):
- `GET /api/trending/profiles` now spends only 115–134 ms on the server, but on a cold page it starts 650–750 ms after
  the first byte, because it waits for the JS and useProfiles' effect.
- It ends at ~2.0 s on Trending and ~2.35 s on Saved.
- The tiles' character names wait for it: on Saved they appear ~0.6 s after the first tiles.

The plan the audit approved is b-results/profiles-boot-plan.md.

**What.** `lib/early/profilesEarly.ts`, in the Trending and Saved boots' shape:
- **PROFILES_EARLY_BOOT.** An async inline module in the root layout, on the same two documents as those boots:
  `/trending` with an empty query, and `/saved` with no `folder`. It starts the same GET useProfiles makes
  (`PROFILES_URL`, the one builder both use). Any other path or query starts nothing. It never throws or rejects.
- **takeProfilesEarly.** The read is taken once: the mark is set first and the keys cleared. It is used only with the
  exact key, under 10 s old, and with the answer's shape (`isProfilesAnswer`). Otherwise the hook makes its own read,
  with its errors as before.
- **useProfiles takes it on its first read only.**
  - The taken promise is held until that read answers. An effect that runs again before then (dev's double effect, a
    keeper change) waits on the same answer: no second GET.
  - A reload, a focus refresh or a tick always reads itself.
  - A mount that starts from HK1b's copy takes nothing and leaves the slot alone, so on a return the copy stays the
    only paint.
  - The boot's answer goes through the same path as a fetched one, `keepProfilesCopy` included.
- **Document loads only.** The shell's warmers have no profiles row.
- **Sign-out drops it** (AccountMenu, beside `clearProfilesCopy`).
- **No follow or unfollow hook.** The app has no such write: the profiles routes are GET only, and a follow reaches the
  store by the CRM's webhook. The 10 s age bounds a change. This was the audit's call.

**Pins.** `npm run profiles-early:golden` is new, 77 checks:
- (a) The boot is run in a vm as the browser would run it:
  - one GET on /trending and on /saved, also with filters;
  - nothing on /trending with any query, on `/saved?folder=…` (Trash included), or on 9 other paths;
  - failures give null, with no throw;
  - the taken mark.
- (b) It runs on exactly the documents where Trending's or Saved's own boot runs.
- (c) The take, the drop, the shape, and `profilesEarlyOr`.
- (d) useProfiles under a real React 19 render, with the boot run first in the same window:
  - exactly ONE profiles GET per document load, on both pages;
  - the answer is kept as HK1b's copy;
  - a failed take (401, a bad shape, too old) leads to the own read, with its error as before;
  - only the first read takes: a reload doesn't;
  - a return with a copy takes nothing and leaves the slot alone;
  - StrictMode's double effect makes one GET;
  - sign-out's drop leads to the own read.
- (e) The wiring: the layout, sign-out, no warmer row, the hook's one URL.

Planted faults: 19 of 19 red (/tmp/sp/plants-p1b.py).

**Gates.**
- tsc 0, lint 0 errors, wan 7/7, build clean.
- Goldens: kept-lists 92/92 (HK1b's useProfiles pins, unchanged), saved-early 98, character-early 105,
  library-early 69, trending:view 2435, trending:ui 351, trending:profiles 28, history-ui 158, hardening 126,
  studio-open 80, studio-open-kept 108, shell 147, shell-seed 13, shell-seed-one 64, mw-hops 24, dubbing.
- team: 4 fails, the same 4 as on main.
- The www A/B follows the merge. Its headline is the names at the first tile frame on Saved.
