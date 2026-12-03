# RS1 · References follow the character everywhere in the Studio (2026-12-03)

**Asked (Bartolic, 12-03):** "when we switch models, the references that are there should switch automatically …
if a reference is for one model and the other one is missing, then just don't use that."

**What was already there (CSW7, 12-01):** `lib/studio/herSwitch.ts` swaps every picture of the previous character
in the Studio bar (plain Image / Video models, Character swap's picture), Cut-out's and Depth map's picture and
Neon's pictures for the new character's picture of the same place (slot → same slot, else same kind face / bust /
body / expressions, sheet → same sheet, extra → same label); no match → taken out, named in the toast. Character
swap's three and Carousel's face are read from her, so they already follow.

**The gap:** Describe & generate's References field (DG2) lives in its engine settings as `{url, label}`, not in the
bar, so switching the character left the old character's references in it.

**Change:** `switchHerRefs` (herSwitch.ts) runs the same matcher over a `{url, label}` list (matched by file);
`followHer` applies it to Describe & generate's References on every switch. Nothing is added when the field is
empty; pictures that are not hers (Library clothing, uploads) stay. The toast speaks of the References when Describe
& generate is the engine on show. Golden: `npm run studio:keep-golden` 39/39 (2 new cases).
