# PC5 · Pose control: "Blurred depth map + skeleton" without the black — 2026-12-14

**Asked (Bartolic, 12-14 14:59Z, on the Isabelle / Katzu / Elena skeleton test):** "why is the image so dark? It's
supposed to be just a depth map and blurred. Why is it black? … we should remove the black thing; we should just use the
skeleton."

## Why it was dark

PC4 drew the skeleton on Room only's map, which takes her out and fills her place from the room around her
(`roomDepth.ts`). Nothing was darkened. In a selfie the room behind her is far, and far is black in a depth map, so her
place (and most of a close-up) came out near-black.

## What changed

- The still op's `base` is now the picture's own depth map.
- `driver.py blur_her` blurs her area of that map: SAM 3's mask grown 2.5 % of the long side, a Gaussian of 3 %, a 1 %
  feathered edge. Her depth stays, only soft. Then her DWPose skeleton is drawn on it.
- The run is depth → mask → skeleton. The room step is skipped. The price is unchanged (depth + SAM 3).
- Opening `skeletonHeader`: "with her body blurred and her pose drawn on it as a skeleton".
- The preview was remade from the 3 benchmark pictures. Project files `pose-control-pc5/` hold the maps and a sheet of
  depth / Room only / blurred.

Gates: tsc 0 · lint 0 errors · character-swap 373/373 (PC5 repins) · build. The driver was run on the 3 benchmark
pictures in the cloud container. No paid run.
