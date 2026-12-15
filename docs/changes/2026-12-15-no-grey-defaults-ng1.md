# NG1 · No engine starts with her grey bikini pictures (2026-12-15)

**Ask (Bartolic, 12-15 03:04Z):** "can you check the describe and generate and like other defaults that they dont show
the grey bikinis".

**What was checked (production DB, read only).** Every live character (Aria, Elena, Katzu, Valentine, Isa, Anna Lush)
has her bust-up in slot 06 and her body front in slot 08 (white bikini on a plain background), plus the grey swap pair
("Bust, clothes grey", "Body, no face, clothes grey": grey bikini, a white circle over the body's face).
- Describe & generate (DG11) and Motion control (OF9) started with 01 · 06 · 08 and fell back to the grey pair when 06 /
  08 were empty. No Describe & generate run ever sent the grey pair (all 76 runs since 12-11 checked).
- **Pose control** started with her grey pair (`herThree` → `swapBodyRefs`): 25 runs since 12-10 sent it.
- **Carousel's Grid** (on by default) took her "Bust, clothes grey" extra by its label.
- Krea 2 (body ★), Seedance creative (Bodies sheet / body ★) and Qwen 2.1 never used the grey pair.
- Outputs: no grey-bikini leak found in the 157 Describe & generate / Pose control / Carousel outputs since 12-11.

**What changed.**
- `lib/characterSwap/herBody.ts`: `herBustBody` = her bust-up 06 and her body front 08 (else her body ★, else her first
  body picture), never the grey pair; `herBustUp`; `hasCircle` (her body picture is her grey one with the white circle).
  `swapBodyRefs` is gone.
- Pose control (`herThree`), Motion control and Describe & generate (`hwHerDefaults`) and the Carousel's Grid (`bustOf`)
  start with those. An empty 06 stays empty (the place says to pick one); an empty 08 takes her body ★.
- Pose control's prompt names the white circle only when her body picture has one (`circle` run input, sent as `false`
  for her body front; absent = true, so every run before NG1 and its Swap again keep their words). The clothes line stays:
  "the clothes in them are never worn and never appear".
- Carousel's Grid: the gridReading script takes the bust extra it is given (no label match), the grid prompt says "its
  clothes" instead of "its grey clothes" (`GRID_BASE`, `grid-prompt.js`, `docs/carousel/C-grid-2x2.md`), the bar's
  words say "Bust-up (06)".
- The grey pair still works when picked by hand from Her photos: Pose control then names the circle, Motion control its
  grey clothes (`hwGreyOf`).

**Gates.** tsc 0 · eslint 0 errors on the changed files · build clean · goldens: character-swap 416/416 (her three, the
circle words, the run's prompt), happywan 45/45, carousel:grid 49/49 (wording pin repinned), workflows:builtins 328/328
(carousel pin repinned), character-swap-video 225/225, describe 82/82, studio:play 143/143, wan 7/7, the rest
unchanged. workflows:parity 527/549 = main's own 22 environment failures, the same set. No paid run.
