# SF1 · Studio settings fold (2026-12-07)

**Ask (Bartolic, 22:03Z):** "settings and the prompt box take up a lot of space … I can't see the images, the references."

**What changed**
- The plain model's foot (`StudioPlay.tsx`, the pinned `.st-s3`): the model's settings rows now sit behind the same
  `Settings · <values>` fold row the Character swap / Describe / Krea 2 bars already used (`.st-setsbtn`). Folded, the
  row shows up to five current values on one line. Opened, the rows scroll inside (max ≈ 32 vh; 34 vh on the phone) so
  the pictures above keep room.
- `play/useFold.ts`: the fold is remembered per browser (localStorage `studio-play:v1:fold:settings`), one choice shared
  by every engine's Settings (plain model, Character swap, Describe & generate, Krea 2). Folded is the default.
- No change to what Generate sends: folded settings keep their values.

## SF1b (same night, the audit thread's read of PR 255)
The folded line read the form's values, so it named the model's own default shape ("2K · 1:1" on Seedream 5.5) while
Generate sends the Studio's start shape (3:4 for pictures, 9:16 for videos), and showed raw tokens ("match",
"like-video", "On · Off"). Now `lib/studio/settingsLine.ts` `settingsLineOf(rows, shown, sent)`: the shape as sent (its
option's label, else its ratio; "Picture 1" while it follows the picture), a range Duration on Auto = "Auto · 9 s", a
switch = its name when on, otherwise the chosen option's label. `npm run settings-line:golden` checks every catalog model. Typed rows (text, json, a line) are left out; a range Duration set by hand reads "7 s". Twelve exact lines from the audit thread are pinned in the golden.
