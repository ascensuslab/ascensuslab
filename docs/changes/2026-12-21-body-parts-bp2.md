# BP2 — Arms, Waist and Thighs follow her real outline (2026-12-21)

Bartolic, 15:15Z: "everything needs to be super precise, breast detection, neck detection, head detection, thighs"; 15:22Z
"we need detctors like this on everything"; 16:11Z "dont we have like segmentation models on hugging face that are like
super accurate??". The pose points alone could only guess these zones: the Arms capsule was ~4× too wide (Arms −60 also
squeezed her chest, breasts and face), and the Waist read the outline at one row, so a hanging arm widened it and pulled it
sideways (#17: centre 0.43 instead of 0.49).

- **The map.** SCHP (Self-Correction for Human Parsing, ResNet-101, MIT), the Pascal-Person-Part model: head, torso, upper
  arms, forearms, thighs, lower legs — her body through her clothes. INT8 ONNX from huggingface.co/pirocheto/schp-pascal-7
  (69,148,800 B, sha256 `66b12766…`, = HF's LFS oid), uploaded to our storage at `vendor/edit-v2/schp-pascal-7-int8.onnx`.
  `retouch/v2/partMap.ts` runs it in its own worker (onnxruntime-web WASM from jsDelivr, ≈ 4 s on one CPU thread in a
  headless Chromium, + the 66 MB download once) so the sliders stay smooth, once per picture, the first time Arms, Waist
  or Thighs moves (the loading card's "Finding her arms, waist and thighs"). The whole picture fitted in 512 × 512, padded
  with the normalisation mean (the original repo's transform; squashed or two tiles read worse). Any failure → null and
  the pose zones.
- **The zones** (`retouch/v2/partZones.ts`, pure; the map trimmed to the editor's own cut-out, alpha ≥ 0.5): Arms = the
  capsule moved onto her arm's middle, radius = her upper arm's half thickness (never wider than the pose zone), `fit: true`
  → `warpEngine` moves the whole arm evenly (0.9 at its edge, as the wide capsule did) and nothing past 1.8 r. Waist = her
  torso's middle and half width (median of the rows round the pose waist line) × 1.15, the multiplier the pose zone used
  on her outline, so a clean front picture keeps its strength (#02: rx 0.213 → 0.204). Thighs = each thigh's middle and
  half width × 1.15 below the hip (touching thighs split halfway between the pose thighs), height = the pose's hip → knee.
  A part read under 40–50 % of the pose width (hidden by a hand or a dog) keeps the pose zone. Kept apart from `analysis`
  (`partFit` in `usePhotoRetouch`) so a running AI fill is not restarted; hand-dragged masks still win.
- **Compared** on Elena's pictures (project files `edit-tool-ed1/body-parsers-compared.jpg`): BodyPix 2 (coarser, patchy
  legs; first built, dropped), the FASHN parser (sharpest, but it outlines clothes, so a dress hides her waist, and its
  licence is NVIDIA's non-commercial SegFormer one), Sapiens (licence bars adult content). Results:
  `edit-tool-ed1/bp2-what-moves.jpg` (which pixels each slider moves, today vs now, 5 pictures) and
  `bp2-before-after.jpg`.
- Golden: `edit-tool:golden` + 7 checks (BP2), 30/30.
