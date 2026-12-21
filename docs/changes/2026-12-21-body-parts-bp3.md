# BP3 — Butt / Hips and the breast circles follow her outline too (2026-12-21)

Bartolic, 17:13Z (after BP2's FASHN + SCHP map): "okay biut will we be able to get accurate breasts and hips and waist from
this?" — waist yes (BP2); neither parser has a breast or a hip label, so:

- **Butt / Hips** (`partZones.ts hipsFromMap`): the outline of her torso + thighs on the rows round the pose's hip line,
  her arms and hands left out (a hand resting on her hip, or arms hanging beside her, widened and shifted the old zone,
  which read her whole outline at one row); its middle and half width × 1.18, the multiplier the pose zone used. On a
  turned or back view the detector's butt box (BP1's `parts`) sets which side sticks out (`backBias`). A hip read under
  half the pose width (hidden by a dog, #05) keeps the pose zone. Height and strength as before on a clean picture
  (#17: rx 0.258 → 0.259; #02 with her arms down: 0.466 → 0.360).
- **Breasts** (`chestFromMap`): BP1's breast boxes cut to her body on the map (a box reaches past her outline into the
  background), the circles on the cut boxes' middles; BP1's size kept so the slider moves as much as before. The circles
  moved in by up to 0.02 of the width on Elena's pictures.
- The map is made the first time Breasts, Arms, Waist, Butt / Hips or Thighs moves; the loading card reads "Finding her
  outline, part by part".
- Tested with the local editor (Butt / Hips +40, Breasts +40, lock off, which pixels move) on 5 of Elena's pictures.
- Golden: `edit-tool:golden` + 3 checks, 36/36.
