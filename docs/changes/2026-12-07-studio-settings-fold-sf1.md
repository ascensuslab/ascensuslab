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
