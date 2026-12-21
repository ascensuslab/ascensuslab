# BP2 — Arms, Waist and Thighs follow her real outline (2026-12-21)

Bartolic, 15:15Z: "everything needs to be super precise, breast detection, neck detection, head detection, thighs"; 15:22Z
"we need detctors like this on everything"; 16:11Z "dont we have like segmentation models on hugging face that are like
super accurate??". The pose points alone could only guess these zones: the Arms capsule was ~4× too wide (Arms −60 also
squeezed her chest, breasts and face), and the Waist read the outline at one row, so a hanging arm widened it and pulled it
sideways (#17: centre 0.43 instead of 0.49).

- **The map** (`retouch/v2/partMap.ts`): two human parsers, each in its own worker (onnxruntime-web WASM from jsDelivr,
  one thread), at the same time, once per picture, the first time Arms, Waist or Thighs moves (the loading card's
  "Finding her arms, waist and thighs"); ≈ 5 s together in a headless Chromium (first time + the two 66 MB downloads),
  the sliders stay smooth meanwhile. Merged (`mergePartMaps`) into SCHP's ids:
  - **FASHN Human Parser** (SegFormer-B4; INT8 ONNX from huggingface.co/faisal-shohag/fashn-human-parser-onnx, 66,817,583 B,
    sha256 `83838094…` = HF's LFS oid) on our storage at `vendor/edit-v2/fashn-human-parser-int8.onnx`: the sharpest
    outline of her face, hair, arms, hands, legs, feet and bare torso, but it labels clothes, not the body under them.
    **Licence: NVIDIA's SegFormer licence, "non-commercially … for research or evaluation purposes only".** Told so (16:17Z,
    with a card recommending SCHP alone), Bartolic chose it: 16:35Z "no i want fashn i just dont know the speed per image".
  - **SCHP** (Self-Correction for Human Parsing, ResNet-101, MIT), the Pascal-Person-Part model: head, torso, upper arms,
    forearms, thighs, lower legs, through her clothes. INT8 ONNX from huggingface.co/pirocheto/schp-pascal-7 (69,148,800 B,
    sha256 `66b12766…`) at `vendor/edit-v2/schp-pascal-7-int8.onnx`. The whole picture fitted in 512 × 512, padded with
    the normalisation mean (the original repo's transform; squashed or two tiles read worse).
  - FASHN decides where she is and, on skin, which part; SCHP gives the part under clothes (a sleeve = her arm) and the
    upper / lower split of arms and legs. Either model alone still works; both failing → null and the pose zones.
- **The zones** (`retouch/v2/partZones.ts`, pure; the map trimmed to the editor's own cut-out, alpha ≥ 0.5): Arms = the
  capsule moved onto her arm's middle, radius = her upper arm's half thickness (never wider than the pose zone), `fit: true`
  → `warpEngine` moves the whole arm evenly (0.9 at its edge, as the wide capsule did) and nothing past 1.8 r. Waist = her
  torso's middle and half width (median of the rows round the pose waist line) × 1.15, the multiplier the pose zone used
  on her outline, so a clean front picture keeps its strength (#02: rx 0.213 → 0.204). Thighs = each thigh's middle and
  half width × 1.15 below the hip (touching thighs split halfway between the pose thighs; thigh or lower-leg pixels both
  count inside the pose's hip → knee rows), height = the pose's hip → knee.
  A part read under 40–50 % of the pose width (hidden by a hand or a dog) keeps the pose zone. Kept apart from `analysis`
  (`partFit` in `usePhotoRetouch`) so a running AI fill is not restarted; hand-dragged masks still win.
- **Compared** on Elena's pictures (project files `edit-tool-ed1/body-parsers-compared.jpg`, merged:
  `fashn-schp-merged.jpg`): BodyPix 2 (coarser, patchy legs; first built, dropped), Sapiens (licence bars adult content),
  YOLO per-part sets (MnLgt/yolo-human-parse = a 431 MB training checkpoint HF flags unsafe, not loaded; Bingsu/adetailer
  face / hand boxes; Anzhc's anime-trained AGPL segmenters — none for arms, waist or thighs). Results:
  `edit-tool-ed1/bp2-what-moves-fashn.jpg` (which pixels each slider moves, today vs now, 5 pictures) and
  `bp2-before-after.jpg` (SCHP alone; FASHN moves the zones by ≤ 2 % of the width).
- Golden: `edit-tool:golden` + 10 checks (BP2), 33/33.
