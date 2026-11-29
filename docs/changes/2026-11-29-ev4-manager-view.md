# EV4 · The engine menu's manager view: managers see only the team favourites (2026-11-29)

**Ask (Bartolic):** "is it possible to have owner view and manager view?", "so managers only see starred models yes",
"and owner can toggle to see the manager view for example".

**What changed (`EnginePicker.tsx`, Image + Video Studio).**
- A manager seat (the app's two roles are owner and manager) sees one list: "Team favourites" (the owners' ★, the order
  starred), with Search working inside it. No families, no variants column; the panel is one column (460 px).
- The engine in use stays visible under "In use" when it is not a favourite, so a manager's selection never breaks.
- Nothing starred yet → a manager gets the full menu, never an empty one.
- An owner has the full menu plus a toggle above the search: All models · Manager view. It shows the menu exactly as a
  manager sees it (with "Nothing starred yet, so managers see every model." when that applies). The toggle is kept
  while the page lives, not saved.
- The Playground is unchanged (everyone sees every model there).
- `models` is no longer a manual `useMemo` (the React Compiler memoizes the component; the manual one could not be
  preserved once the manager rows read the same version objects).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · studio:play-golden 51/51 · `next build` clean.
**Walk:** the real `EnginePicker` on a throwaway page with stubbed APIs: a manager (desktop light + dark, phone light +
dark), a manager with nothing starred (full menu), an owner (All models, then Manager view); a manager's pick from the
list works; 0 console errors, no horizontal scroll.
