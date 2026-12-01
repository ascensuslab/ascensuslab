# CSW5 · Blueprints: the video recipe on many reels (2026-12-01)

Slice 5 of the character-swap handoff (`/mnt/project-files/character-swap-handoff/`, README 13, screens 10–14). This
morning's Blueprint mode (CS4, rolled back in #85, kept at `8fbb355`) brought back and laid out as its own page in the
old Studio's look. No migration: the same `workflow_runs` / `workflow_steps` rows (`params.source "batch"`); batches
CS4 wrote read fine (a reel it left at its Frame or Swap check runs on to the cut-out from the Cut-out band).

**The page** (`/blueprints`, Create · Blueprints; `components/blueprints/BlueprintsPage.tsx` + `useBlueprints.ts` +
`KeyframeTool.tsx` + `bpage.css`; the logic pure in `lib/blueprintMode/`):
- Title row: "Blueprints" over the bar's column; Run · Trending · Saved; the batch menu (the app's mark, "Character swap
  · Aria v2 · 10 reels · 30 Nov", newest first, where its reels wait), New batch, the tile size − +.
- The bar (480) is out only for a new batch or a magnifying glass. **New batch**: Engine (Character swap, the only
  recipe for now) · Character (the Studio's `CharacterMenu`) · the reels' place (5 across, length, Remove, the dashed
  "Drop reels here, or add", the count, Clear) · her three (face + the first two body pictures, ★ first) · Quality
  480p | 720p · black **Generate N ≈ $X** (N × the price list's estimate up to the cut-out). The right side is Trending
  (or Saved): tick boxes, drag a tile (every ticked one comes along), + on a tile, a reel already in is veiled and
  ticked. Each reel is copied to our storage on the way in (`/api/studio/clip`, free). Trending's / Saved's "Open in
  Blueprints" (`?reels=`) lands as a new batch, as before.
- **The run**: bands Keyframe ("picked by Neon") · Swap (Seedream 5.5 Edit) · Cut-out (Bria RMBG 2.0, the check) ·
  Video (Wan 3.0 Prime), a column per reel; chips Neon's paragraph · Depth map between Keyframe and Swap (the other
  automatic steps — reading the reel, the clean clip, the motion script, the export — draw nothing). The check: tick
  boxes, OK all, "7 of 8 OK · 2 running". Running tiles: the share of the press's steps done + a 2 px bar. Failed: red
  dot + reason on the first band it did not reach ("1 failed"). Video is a slot until it runs: "Wan 3.0 Prime · 720p ·
  Neon writes the motion prompt first" and **Make N videos ≈ $X** for the ticked, up-to-date reels (price list ×
  reels). A click on a tile opens the Feed's Lightbox on that band.
- **One check instead of two** (README 13): a new batch stops at the cut-outs (`stop_after: "cutout"`), not at
  Frame and Swap as CS4 did. `spec.ts` now has bands (`check` on Cut-out and Video) and chips (`hidden`).
- **The magnifying glass** (on a tile, on a band header, on a chip): the bar comes out with its top row (step · Reel n |
  All N · ‹ › · Close); the tile looked into is ringed, the run's button turns quiet. Swap: Seedream 5.5 Edit's card,
  img1 = this reel's depth map (All: stacked with the count), her three, the prompt with Neon's paragraph marked (All:
  the chip "Neon's paragraph, each reel's own"), **Swap again $0.054** / **Swap all N again**. Cut-out: img1 = the
  swap, **Cut out again**. Keyframe for one reel: the player, the time, "Neon picked 0:00.50", frame steps, the
  filmstrip with the blue mark at Neon's pick, **Take this frame for Reel n · Free**; for All, **Pick all N again**.
- **Again is real, per reel**: `POST /api/blueprints/batches/<id>/again { band, reels }` → `runAgain` → `rerunItems`
  (`lib/workflows/cancel.ts`, beside `continueItems`): the band's steps back to pending (map children removed; the
  generations they made stay), the reel running again with `stop_after` = the band's stop — the recipe answers every
  step still done from its row and makes the pending ones anew. Swap again = `swaps, judge, picked` (Seedream only);
  out of date (a new keyframe) = also Neon's paragraph, the depth map and the swap prompt. Ticks on what it makes anew
  go. `POST …/keyframe { reel, at }` → `takeFrame`: ffmpeg cuts the frame (`grabFrame`, free) and it becomes the reel's
  keyframe. **Out of date** is read from the steps' `finished_at`: a band made before a band above it was made again
  dims to 45 % and its header offers "Cut out again for 1 $0.02" (nothing runs by itself). Only a reel waiting at a
  stop can run again (a running, failed or finished reel is named and left).

**Not in this slice.** Editing the prompt (or the template, Quality, Tries) in the magnifier's Swap bar: it shows what
the batch sent; a changed prompt would need the swapPrompt step's output written by hand. The Video band's again,
a failed reel brought back (a failed child run is terminal), the chips' own again (Depth map / Neon's paragraph are
looked into, read-only), several takes per cell, the phone layout, the Engine menu (one recipe: a static card). An old
Blueprints try in History (`/blueprints?open=`) opens the page, not the try.

**Old test page gone**: `BlueprintPage`, `ReelPanel`, `StepPanel`, `ReelStrip`, `ModelMenu`. Kept (the Studio uses
them): `bits.tsx`, `FramePicker`, `PromptBox`, `useTries`, `blueprints.css`, `lib/blueprints/**`, `/api/blueprints/frame`.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · blueprint-mode:golden 38/38 (repinned for the bands, the one check,
out of date, again, the batch menu's character) · blueprints:golden 34/34 · shell-ui golden green · build clean. Walk
on sample data (a stand-in Supabase for the session, the page's routes answered by the walk, pictures cut from the
handoff's screens; nothing that runs pressed): 1440 light + dark — a new batch, the run at the cut-outs, the magnifier
on one reel and on all; 0 console errors. Screenshots: `/mnt/project-files/character-swap-build/slice5/`.
