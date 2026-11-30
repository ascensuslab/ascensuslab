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
