# HK1b · the tiles' names on Trending's kept paint (2026-12-13)

**Why.** HK1 (PR 388) paints Trending's list at once on a return. The www text check found one gap: the tiles'
character names (e.g. "Anna Lush") come from `GET /api/trending/profiles`. `useProfiles` reads it on every mount, and
on a return it ends 468-873 ms after the press. So the painted tiles showed no names for ~0.4-0.8 s. His yes (05:56Z)
asked for the list as he last saw it, names included. The audit gave the GO with conditions.

**What.**
- `src/components/trending/profilesCopy.ts` keeps the followed profiles' last clean answer in this tab's **memory**,
  for one keeper (`keeperOf`; never "me" or ""), for **60 s**. That is the "a minute-old copy serves names" rule that
  useProfiles' own comment already states.
- A look for another keeper gets nothing and drops the copy, so a keeper change clears it. Past 60 s: nothing, and the
  copy is dropped.
- Sign-out (AccountMenu) clears it and moves the epoch, so a read in flight at sign-out keeps nothing.
- `useProfiles`:
  - A mount with `on` starts from this keeper's copy.
  - The fresh read is still made. It replaces the list whole, never a merge, and becomes the copy.
  - An equal answer keeps the array, so the grid's rows don't redraw.
  - A failed fresh read leaves what is shown, and the copy ages out as before.
  - Another keeper's list is never shown, and a keeper change reads again.
- Saved's Trending reels use the same hook, so they get their names at once on a click within the minute.

**Pins.** `npm run kept-lists:golden` (f), 23 new checks, 89 in all:
- the store (age, keeper, "me", shape, epoch);
- useProfiles by behaviour under a real React 19 render: the first render has the copy, the fresh read replaces it,
  an equal answer keeps the array, a failed read leaves it, another keeper / past 60 s / sign-out gets nothing, a read
  in flight at sign-out keeps nothing;
- Trending's kept paint and the profiles in the **same render**;
- the wiring.

12 of 12 planted faults go red.

**Gates.** tsc 0, eslint 0, wan 7/7, build clean. Every golden that reads these files equals main: trending-ui 351,
saved 316/317 (= main, the dev-pages (p)), team 314/4 (= main), shell-ui 147, hardening 126, trending-view 2435,
library-early 69, saved-early 74, studio-open 80, studio-open-kept 108, dubbing.
