# RL1 · The reel recipe in the app, every step on APIs (2026-11-30, Daniel's agent)

**Ask (Bartolic):** *"this process of work needs to be generalized and put into ascensus lab … the goal is to outsource
everything to api"* → Neon through OpenRouter, ffmpeg on Trigger.dev, Apple Vision dropped → *"with just one click i can
get 100 reels"*. Then: *"can we do a test on 2 videos on 720p on the api pipeline nothing on my mac please"*.

**What it is.** The approved Aria reel recipe (the batch `~/Downloads/aria-reels-batch/pipeline.py`, batch b1 "beautiful")
as a recipe that runs on the worker, generic per character:
trim (ffmpeg) → Neon reads the reel (keyframe, usable, people, face, caption boxes, keep / change) → keyframe (ffmpeg) →
Neon describes it with her in it → captions blurred (ffmpeg) → Neon's second-by-second motion script → Depth Anything V2
→ Seedream 5.5 edit, 2 takes → Neon picks the take → Bria RMBG 2.0 → Wan 3.0 Prime (the clip's length, 9:16, audio) →
the 1×4 export (ffmpeg). One click by default: Neon's scene verdict approves the source, Neon's judge picks the take (the
criteria Claude used by eye on b1). `--review` pauses after the motion script and after the judge (a person's `pick`
wins).

**The words stay the approved ones.** `src/lib/reels/prompts.ts`: with Aria's look the swap and Wan prompts are the
batch's byte for byte (reels:golden, on b1's reel DUGb_lpjdil). What was Aria's is a `ReelLook` (hair, figure, tattoos,
age line, how Neon writes her). The Wan request = the batch's: refers [cut-out, face, expressions, clip], duration = the
clip's whole seconds (≤ 14), 9:16, audio. New wording: Neon's caption boxes (Apple Vision did that) and the judge.

**Files.** `src/lib/workflows/nodes/media.ts` (new node `media`: trim + optional box blur, frame, export; our storage
only) + `nodes/index.ts`; `src/lib/wan/media.ts` (exports for it); `src/lib/reels/{prompts,definition,workflow}.ts`
(the words, the outline, the validated outline); `src/lib/recipes/reel.ts` + `recipes/index.ts`; `llm.snapshot.json`
(+ `google/gemini-4-neon`); `src/lib/mcp/tools/workflows.ts` (list_recipes lists the built-ins' recipes only);
`scripts/reels-run.mts` (the launcher: one run per reel, all woken at once; dry run without `--go`);
`scripts/reels-golden.mts` + fixtures `scripts/fixtures/reels/`; goldens nodes (+ `media` beside `script`) and parity
(the reel recipe has no built-in). Not a built-in: not in the library, no Run popover; the Reels page comes next.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · reels:golden 83/83 · workflows nodes 287 · builtins 320 · parity 536
· catalog 55 · presets 131 · worker 79 · routes 237 · mcp:workflows 142 · blueprints 34 · seedance 138 · build clean.
`workflows:golden` stops at C6 deletePreset (`admin.rpc is not a function`) — the same on a clean checkout of main.

**Migration?** None.

## RL1b · the launcher, and the worker's memory (2026-11-30)

**The launcher** (`scripts/reels-run.mts`): `.env.local`'s inline ` # comments` are no longer read as part of a value
(`envValue`, dotenv's rule; the service key arrived garbled), and a dry run with local pictures checks the URL they will
get instead of failing the storage check.

**The first 720p test stopped at step 1** (both reels, 2026-11-30 07:21Z): the trim's task was `TASK_PROCESS_OOM_KILLED`
four times, before anything paid ran ($0). ffmpeg's default threads per core (decoder, filters, x264's 40-frame
lookahead) took a 1080×1920 trim to ≈ 630 MB on the task's default small-1x (0.5 GB). Three fixes:
- `nodes/media.ts`: one decoder thread before each `-i`, one filter thread, x264 on 2 threads with a 20-frame lookahead
  (≈ 330 MB for that trim, the same file size at the same crf; the 1×4 export ≈ 240 MB, a frame ≈ 100 MB).
- `Recipe.machine` (the reel recipe: `small-2x`, 1 GB) → `params.machine` at createRun → every wake asks for it
  (`wakeRun(…, machine)`, `runMachine(run.params)` at each caller: the run route, MCP run_workflow, the settle hook,
  pokeRun, continue, the tick, a batch's admits, the launcher). Other runs keep the default.
- `src/trigger/workflowRun.ts`: the config's default retries spelled out, plus `outOfMemory: { machine: "medium-1x" }`
  (a run that still runs out of memory tries again on 2 GB).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · reels:golden 86/86 · worker 82 (+3: the machine asked for, none by
default, runMachine) · nodes 287 · parity 536 · builtins 320 · routes 237 · presets 131 · catalog 55 · mcp:workflows 142.

## RL1c · the launcher runs 100 reels as one batch, swaps only (2026-11-30)

Bartolic, after the 2-reel test: *"looks good for aria i think we can go with 100 reels tbh, go ahead and make them
just the swaps now please"*. `scripts/reels-run.mts` gains `--stop-after <step>` (each run pauses after that step;
`cutout` = everything up to Bria's cut-out, nothing of Wan; the estimate counts only those steps), `--batch
[--concurrency 8]` (ONE batch run, a child per reel, ≤ 100, ≤ 8 at a time: queued children wait for the batch to admit
them, so the minute tick never re-wakes 90 waiting runs) and `--reels-file` (one URL per line). Each child is labelled
`<post id> · @<account>`. The approved test's per-reel cost before Wan: ≈ $0.23 (Neon ≈ $0.12, Seedream 2 takes
$0.083, Bria $0.02, depth $0.002). Continuing the paused batch (or one child) renders Wan for what was approved.
Gates: tsc 0 · lint 0 errors · reels:golden 90/90. Scripts only: the app and the worker are unchanged.

## RL1d · one take, three Neon calls (2026-11-30)
Bartolic stopped the 100-reel batch at 09:28Z on seeing 4 Neon calls a reel ("I was thinking we have 1 neon call"),
then 09:31–09:32Z: "3 neon calls per reel is okay, but where is the fourth one?" … "we won't need the fourth one … we're
just gonna make one image, not two … Three calls and one [Seedream] swap." The fourth was RL1's judge (Neon picking
between 2 takes; on the Mac, Claude picked by eye, so the approved recipe never had it).
- `takes` defaults to **1** (outline input, the recipe's fallback, the launcher's `--takes`). With one take the recipe
  already skips the judge, so a reel is the approved recipe's three Neon calls (scene, describe, motion), the depth map,
  one Seedream swap and one cut-out. A run may still ask for 2+ takes (then Neon picks one, as before).
- Measured on the stopped batch (medians over the 22 reels that reached the cut-out, no retries): Neon scene 20.5 s
  $0.020 · describe 37.6 s $0.059 · motion 21.8 s $0.028 · judge 15.7 s $0.026 · trim 21 s · depth 48 s · swaps 110 s
  (2 takes in parallel) · cut-out 40 s (Bria RMBG 2.0 on Atlas). A reel up to the cut-out ≈ $0.24 with 2 takes → ≈ $0.18
  with 1 (no judge, one Seedream take).
- The batch e81d07c0: 22 paused at the cut-out, 77 queued children cancelled before they started ($0), 1 left out
  (DdrSHBihIOY, 2 people); $5.27 in all ($2.96 Neon, $2.31 image models). The "24 at a time" change (maxConcurrency, worker perKey, the column's check) was
  written but parked unpushed when he stopped the batch.
Gates: tsc 0 · lint 0 errors · reels:golden 91/91 · wan:golden 7/7 · build clean.
