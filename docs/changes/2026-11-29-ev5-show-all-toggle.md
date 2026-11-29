# EV5 · "Show all models": the engine menu opens on the team favourites, for everyone (2026-11-29)

**Ask (Bartolic):** "what if instead we just make it so u have a toggle "show all models" and by default its not
selected", "yes managers get that too but they cant star it".

**What changed (`EnginePicker.tsx`, `enginePicker.css`, Image + Video Studio).** Replaces EV4's owner-only
"All models · Manager view" switch.
- Every seat (owner or manager) opens the menu on one list: "Team favourites" (the owners' ★), Search working inside it,
  plus "In use" when the engine in use is not starred (a selection never breaks).
- A "Show all models" switch sits in the panel's foot, off by default, for everyone. On, it shows the full menu
  (Favourites, the families, the variants column). It is page state only (each opening of the page starts off).
- Only owners can star: managers see the ★ as a static mark; the API already refuses a manager's write (EV2, 403).
- Nothing starred yet → the full menu for everyone and no switch (there is nothing to hide).
- The Playground is unchanged.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · studio:play-golden 51/51 · `next build` clean.
**Walk:** the real `EnginePicker` on a throwaway page with stubbed APIs: a manager (desktop light, phone dark) and an
owner (desktop dark), default list then the switch on: 5 rows by default, 14 families with it on, 0 star buttons for the
manager, 0 console errors, no horizontal scroll at 390.
