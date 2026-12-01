# TU1 · Tutorials: the Aria video reel, step by step, on one real run (2026-11-30, Daniel's agent)

**Ask (Bartolic, 12:10Z–12:13Z):** keep the Reels page, *"we will add a manual tutorials tab too"*, and *"in tutorials
tab for now just showcase the full aria video pipeline with full example exact input/outputs prompts and references and
every step and every model every parameter"*.

**The page** `/tutorials` (Create › Video: Video Studio · Reels · **Tutorials** · Blueprints). Read-only: nothing on it
runs or spends. The title row (Tutorials · the example), the steps' index on the left, then one column of glass panels:
- **The result** — the source reel → her video (both play), her four pictures as the run sent them (Face 01b,
  Expressions 2×2, Bust grey, Body circle grey), the totals ($1.62, 12 min, 18 steps).
- **A panel a step** (all 18 of the run, in order: trim, scene, sceneCheck, keyframe, describe, descCheck, clip,
  motion, motionCheck, depth, swapPrompt, swaps, judge, picked, cutout, videoPrompt, video, export) — In → Out (the
  pictures and videos in the order they were sent, "Image 1 · Depth map", "@Video1 · The clip", each with its pixel
  size and, for a video, its length and fps; a click opens the original), the model (name, id, through Atlas or
  OpenRouter) or the tool (ffmpeg, the recipe's code) with every setting as it was sent, the prompt word for word with
  Copy, Neon's answer word for word, what it cost and how long it took, **By hand** (where in the app a person does the
  step) and **Check** (what to look at before going on).
- The phone: the strip names the page; the index is left out; everything stacks.

**The example** is the approved 720p test reel DUGb_lpjdil (@hyerks), run `6d5019ed` (08:43–08:55Z). Every value is
the run's own: a read-only pull of its `workflow_runs` row, its `workflow_steps` rows and its `generations` rows (the
Atlas bodies as sent; the Neon requests and answers), plus an ffprobe of each file on our storage — done on the Mac
(the cloud has no production access), turned into `src/lib/tutorials/ariaReel.ts` by a script. The words around the
values (why, By hand, Check, the notes) are written by hand. Two things the page says plainly: this run made **two**
swap takes and Neon picked take 1 (the recipe now makes one, and a person checks it by eye); Neon's scene "changes" are
kept on the run but not applied.

**Files.** New: `src/app/(app)/tutorials/page.tsx`, `src/components/tutorials/{TutorialsPage.tsx,tutorials.css}`,
`src/lib/tutorials/{types,index,ariaReel}.ts`. Changed: `components/shell/dest.ts` (the tab, after Reels),
`scripts/{shell-ui,models-page}-golden.mts` (repinned: the Tutorials tab). Also in this push (RP1): Change outfit taken
out of the Reels page (`lib/reels/outfit.ts`, `lib/recipes/reelOutfit.ts`, `api/reels/outfit` deleted; the card, the
check route and the prices without it). No migration; no wording in `src/lib/wan/**` or `src/lib/reels/prompts.ts`.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · reels:golden 103/103 · shell-ui 147/147 · history:ui 99/99 ·
parity 536/536 · builtins · blueprints 34/34 · build clean. Still red, not from this slice: models-page's catalog
counts (884 vs 883) and ratio order, team's E "Saved by" and M EM4. The walk: both pages rendered with the run's data at
1440 light + dark and 390 (stand-in pictures for the originals: the cloud can't reach our storage), 0 console errors,
no page wider than the screen.

**TU1b · every tutorial on one page (12:39Z, Bartolic: *"this needs to all be displayed on one page no switchign
tabs"*).** The page shows the tutorials one after the other (no switch between them): per tutorial its result panel,
then its steps; the index on the left has a group per tutorial. Second tutorial: **Carousel picture swap**
(`lib/tutorials/carouselSwap.ts`, written by the carousel thread from its real test-2 run, source 2 = Trending
DgVo0cCiHSY @sonostormy): Neon describes the picture (OpenRouter) → Depth Anything V2 → Seedream 5.5 edit with the
depth map, face 01b, bust grey and body circle grey, one take ($0.118); then Carousel on the swap. Its depth map and swap
are new objects under `uploads/<user>/carousel-tutorial/`; the three pictures of hers are the reel's. A step column
that holds a long text (a prompt, her look) now takes its share of the width instead of shrinking to a sliver.

**TU1c · Tutorials alone, on the new Studio (2026-12-01, Bartolic picked "Tutorials only" after the new Studio went
live).** The Studio rebuild (Create · Studio, PR #81: one Studio, the helper box, Blueprint mode) replaced what this PR
also carried, so the PR now brings **only the Tutorials page**: the Reels page (RP1) and Character swap in the old Image
Studio (CS1/CS1b) are dropped (Blueprint mode does the reels; the Studio's helper box does the meta prompt). Tutorials
sits in Create, after Blueprints (`dest.ts`; shell-ui golden repinned; models-page's strip check repinned to the new
list, the rest of its red was already on main). The By-hand lines now name the new Studio's tools: helper box › Prompt
(its built-ins "Describe the frame, with her look" and "Motion script" are the recipe's prompts word for word with no
note), › Keyframe, › Depth, › Cut-out; Studio › Image for the swap and Studio › Video for Wan. No values changed.
