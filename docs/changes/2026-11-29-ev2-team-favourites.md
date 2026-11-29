# EV2 · Team favourites in the Studio engine menu, owners only (2026-11-29)

**Ask (Bartolic, after EV1):** "can i select which models i can add to favourites?" then "yes only owners can do that
please and it shows for whole team".

**What was there:** the Playground's ★ (`model_favourites`, `/api/models/favourites`) is already keyed by the session's
account id (`requireActiveUser().user.id` is the data owner in team mode), so it was already one list for the team, but
any seat could change it, and the Studio engine menu did not show it.

**What changed.**
- `/api/models/favourites`: PUT and DELETE answer 403 `FAV_WORDS.ownerOnly` unless the seat's role is owner. GET is
  unchanged (everyone reads). The Playground's ★ for a non-owner now gets that message as a toast.
- `EnginePicker.tsx`: a ★ on every row (owners: a button, shown on hover on desktop and always on the phone; others:
  a filled ★ on a favourite, nothing else). A "Favourites" section heads the list (the order starred; a click picks).
  A model row's ★ stars the variant its click picks, and its click picks the variant in use, else a favourite
  variant, else the recommended one. The rule's pick (EV1) is now a "Recommended" tag instead of a ★, so the ★ means
  one thing only: the team's choice. Rows are now `Row` (the picking button + the actions beside it, never nested).
- No migration.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · studio:play-golden 51/51 · models-page golden 308/308 ·
`next build` clean. (`studio-ui-golden` needs the untracked `design/` folder; it fails the same on main in the cloud.)
**Walk:** the real `EnginePicker` on a throwaway public page with stubbed APIs (favourites stub accepts PUT/DELETE):
1440 light + dark, iPhone 13 light + dark, a manager seat (no ★ buttons, filled ★ on favourites): starring adds to
Favourites, a model row click picks its favourite variant; 0 console errors, no horizontal scroll.
