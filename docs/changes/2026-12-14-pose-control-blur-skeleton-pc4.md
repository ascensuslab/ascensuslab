# PC4 · Pose control: Skeleton becomes "Blurred depth map + skeleton"; Previs at 1K — 2026-12-14

**Asked (Bartolic, 12-14, project chat):**
- 14:23Z "for images lets add back the blurred depth map where just the model is blurred"
- 14:34Z "instead of skeleton we will use depthmap blurr + skeleton"
- 14:34Z "no lets go with what i wanted blurred depthmap just as before + skeleton", so it is not offered as its own Control
- 14:30Z "previs needs to use lowest possible setting to save on cost right? 1k", then "1k"

## What changed

- **The Skeleton Control is now "Blurred depth map + skeleton"** (match key `skeleton` unchanged).
  - The run makes Depth Anything V2's depth map and SAM 3's mask, then Room only's blurred depth map (the `room` op:
    her place filled from the room around her, `roomDepth.ts`, the map Character swap's Room only used).
  - The `still` op then draws her DWPose skeleton on that map. It takes a new `base` field: `driver.py still … [base]`
    and `driverFile.ts skeletonPicture(…, basePath)`. DWPose still reads the picture, and nothing is darkened.
  - Its opening (`templates.ts skeletonHeader`) says image 1 is the depth map with her place blurred out and her
    skeleton drawn in. It gives her pose, hands, framing, camera and the room, and never her body.
  - Price: depth + SAM 3 ($0.0075), the same as Room only. The drawing is free.
  - The preview `public/previews/character-swap/skeleton.jpg` was remade from the 3 benchmark pictures (project files
    `pose-control-pc4/`).
  - Room only stays not offered (its old tries keep their name).
- **The Previs runs at Seedream 5.5 Edit's 1K preset nearest the swap's shape** (`recipes/characterSwap.ts
  PREVIS_SIZES`, `previsSizeOf`). It ran at the swap's own 2K size before, by reuse, not on purpose.
  - Atlas `/model/calculate` quotes: 1K and 1.5K are $0.028 list ($0.0196 billed), 2K is $0.043 ($0.0301), and 4K is
    $0.087.
  - `SWAP_PRICES.previs` = 0.028.
- **Answered, nothing changed:** the meta prompt Gemini gets is Template A's system prompt (his Grok Krea 2 captioner
  plus the batch20 realism paragraph), the same since 12-01. "For Skeleton" names the Control.

Gates: tsc 0 · lint 0 errors · character-swap 365/365 (repins named in the tests: PC4) · character-swap-video 225/225 ·
describe 82/82 · studio:play 143/143 · studio:source 73/73 · studio:keep 48/48 · live-steps 24/24 · happywan 45/45 ·
wan 7/7 · build. The new driver path was run on the 3 benchmark pictures in the cloud container (the preview). No paid
run.
