# C1 + C2 · One character's page starts her Made with page and the character list early (2026-12-13)

**Why.** On www (f6419476, Aria) the page's reads left only after its code: a cold load sent them at ~1.03 s (after
30 JS files), so the references waited for the character list (drawn 1.49 s at 1440) and Made with for its 907 kB
first page (drawn 2.02 s). On a click from Characters the list is in the client cache already. Made with's read left only
after the RSC answer, the route's code and the mount (~0.6 s), and its first picture came at 1.37-1.66 s.
Plan: `b-results/character-page-plan.md`. The audit's GO came with seven conditions.

**What.** New `src/lib/early/characterEarly.ts` (the Library / Saved shape):
- **C1, the boot.** An async inline module in the root layout. It runs only when the document's path is
  `/characters/<uuid>` (`CHARACTER_PAGE_RE`: the whole path; the id's hex in any case, lower-cased as the page does).
  It starts two reads:
  - Her Made with page (`madeWithUrl(id)`, now the one builder of `readMadeWith`'s URLs), in its own slot with its key,
    start time and taken mark.
  - The character list, through charactersEarly's existing slot and statement. Its one URL `CHARACTERS_READ_PATH` is
    now also `readCharacterList`'s GET.
- **C2, the press.** A pattern row in the shell's warmers (`WARMER_PATTERNS`: the same uuid test, the same trigger as
  the other rows; the page on screen never warms, by its id). `warmMadeWithEarly` writes the slot fresh at the press
  unless a young read of the same key is waiting, so pointerdown + click = one GET. There is no list read at a press:
  every page that links here has the list in its client cache.
- **The take.** `useMadeWith`'s first read only (a first-read mark). It takes once, under 10 s, for the exact key, and
  uses only a clean answer (`isMadeWithAnswer`). Anything else falls back to the page's own GET with its error as
  before. Later reads (focus, the tick, older pages) never take.
- **The drops** (`dropCharacterEarly`: both slots cleared, both marks left), each at the write's start and when it
  answers:
  - every character write (lib/characters.ts `write`: create, rename / settings, every reference write, delete);
  - the sheet-build hide / show;
  - the wardrobe's writes that drop the character list (the list embeds the default outfit);
  - a Trash restore.
  - Sign-out drops them too (AccountMenu).

**Not changed.** The subject-box reads (C3, not now). `stats?all=1`. The routes.

**Pins.**
- `npm run character-early:golden` (new, 105 checks). On main it fails at the import.
- REPINs: characters-ui (j) for the first read's take; history-ui EB8 for the write's two drops and the list's GET
  through `CHARACTERS_READ_PATH`.
- 28 planted faults, all red.
