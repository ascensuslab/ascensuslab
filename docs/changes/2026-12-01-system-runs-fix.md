# 2026-12-01 · System runs: Blueprints and Character swap presses were refused as "not valid"

**Ask.** The owner, on Blueprints (Character swap, Aria, 2 reels): "why am i getting the red thing down there?" — the toast
"Not done. The workflow is not valid — 5 problems; nothing was run." Then in the Image Studio's Character swap (Isa, a
carousel slide, 2 tries): tries 42 and 43 waiting as "generating" with an empty frame, and "Its inputs were not read. No
run with that id." on a tap. The coordinator's brief: find the problems, fix them, and make the message say what the
problems are instead of a count.

**Cause.** A system workflow's outline (`src/lib/workflows/system.ts`: the reel, Character swap, Character swap of a reel)
names each model step's model and nothing else — its recipe fills prompt, pictures and the rest when the run reaches the
step. The run route (`handlers.ts` startRun → checkDefinition) checked every definition against the models' exact
ports (`resolveShapes`, slice AD), so each outline failed on its "required" fields: Seedream 5.5 Edit's prompt and
reference_images, Wan's prompt, the depth / SAM 3 / Bria pictures. Every press through Blueprints' batch route and the
Studio's two swap routes was refused before any run was made. It never showed earlier: the 11-30 reel runs were made by
`scripts/reels-run.mts` (store.createRun), not the route, and the walks never press Generate. Nothing was charged: a
refusal comes before the run's row and before any provider call.

**Decision.**
- `Found.system` (runSystemRoute, startBatchRoute): a system outline is checked as written (the static validator, the
  same check `systemWorkflow()` already passed); everything else keeps the exact-ports check.
- The refusal says the problems: `WORKFLOW_WORDS.notValidSaid` — the first three as "<step title> (<field>): <message>"
  (`problemWhere`), then "and N more"; `errors` keeps the paths. The MCP's refusal (count + a line per problem) is unchanged.
- The Studio: a refused Character swap press (a 4xx answer) drops its try instead of leaving it "generating" with an id
  no run has (`useStudioRuns.drop`); a refused video press stops after the first try.

**Files.** `src/app/api/workflows/_lib/handlers.ts`, `src/lib/workflows/types.ts`, `src/components/studio/play/{useStudioRuns.ts,
StudioPlay.tsx, swap/useSwapViews.ts, swap/useSwapPress.ts, swapVideo/useSwapVideo.ts}`; new `scripts/system-runs-golden.mts`
(`npm run system-runs:golden`: the three outlines through the real route check + the real validator, the words, the drop);
`scripts/workflows-routes-golden.mts` F′ repinned to the new words.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · system-runs 25/25 · workflows:routes 237 · mcp-workflows 142 ·
character-swap 177 · character-swap-video 122 · studio:play 91 · blueprints 34 · reels 91 · build clean. No migration.
