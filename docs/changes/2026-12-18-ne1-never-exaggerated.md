# NE1 · No "never exaggerated" line in any prompt — 2026-12-18

**Asked (Bartolic 12-18 09:35Z, on an Elena HappyWan video whose body came out smaller than her body pictures):** "I
think the line where it says don't over exaggerate was the culprit. Yes, that should be removed everywhere, every
fucking where."

## What changed

- **Video · Wan 3.0 Prime — the "Butt natural, never exaggerated" switch is gone** (it was on by default). Its only
  job was the line *"<Subject>'s butt is big and round but natural and in proportion with her figure — never
  exaggerated, never oversized."* in the extra instruction. Removed: the input (`video.ts`), the merge step's port and
  binding, the line (`scripts/video/merge.js`), the recipe's input (`recipes/video.ts`), the switch in her settings
  sheet's Body group (`bodyLook.ts` `BODY_SWITCHES`). Version 5 kept (as WL1); the definition pin repinned.
- **Clingy / stretch outfit** (off by default): "no exaggerated hip shelf" → "no hip shelf" (same meaning, the word gone).
- **Seedance creative** `PhysicsPreset` note: "without exaggeration" dropped (a code comment; the "natural" option's
  prompt words never had it).
- Stored looks (Elena and Valentine carry `naturalButt: true`): read without the key; a writer that still sends it has
  it dropped, not refused (`RETIRED_SWITCHES`).

## Left as they are (for his call)

- The Wan template's body sentence "matched exactly, never smaller, never bigger, never slimmed down, never idealized"
  (`src/lib/wan/**`, his golden-locked wording; "never bigger" is a match-exactly rule, not "never exaggerated").
- Seedance's accent rule "never softened, never exaggerated" (the accent, not the body).
- Character swap's realism list "- exaggerated HDR" (the photo's look, not the body).
- Four old saved copies of the Wan 3.0 workflow (his account, last run 2026-10-15) carry their own copy of the old
  merge code; a run of `builtin:video` uses today's.

## Gates

tsc 0 · lint 0 errors · wan 7/7 · workflows:builtins 328/328 (video pin repinned) · runs:ui 131/131 (C18 25 → 24
inputs) · run-sheet:ui 108/110 (B, F: one input fewer, repinned; A/C carousel fail on main too) · workflows:routes 251/251
· workflows:presets 131/131 · history:ui 159/159 · feed:ui 360/360 · studio:play 149/149 · seedance-creative 39/39 ·
workflows:parity: the same 22 fails as main in this container (no Trigger stub), the recorded runs' retired switch
checked off · build clean. No migration.
