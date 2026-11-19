# 2026-11-19 · RC4b — recipes, stage 4 (part b): the graph runner, the script sandbox and the tick's advance removed

**Why.** Stage 4 of the recipes plan (`docs/RECIPES.md`), approved by the owner. Since stage 2 every Studio mode, batch
and Playground run is a recipe's run, and stage 4a stopped saved workflows from running. The graph runner and tick mode
had nothing left to run but kept a second path alive. This slice leaves one path: a run is a recipe run on Trigger.dev.

**What went.**
- `src/lib/workflows/runner.ts`'s graph walk (`advanceRun`, `advanceDueRuns`, the lease loop, the paid-start floors).
  What the recipe runtime still needs is in `src/lib/workflows/rows.ts`: reading and writing rows, settling, costs,
  `pokeRun` (= `next_wake_at` now + `wakeRun`), `settleLinkedSteps` and `expireClaims`.
- Tick mode: `workerMode`, `WORKFLOWS_WORKER`, the inline advances in the run route, the settle hook and the MCP.
  `worker.ts` keeps `wakeRun`, `wakeTaken`, `claimRun`, `ownerOf`, `runAsWorker`, `workerRunId` and `workerReady`.
- `POST /api/workflows/advance` and the client's `nudgeRun`.
- `RECIPES_OFF` / `recipesOff`. Going back is now a `git revert` of this commit.
- `src/lib/workflows/sandbox.ts`. A script step runs inside its recipe only; the scripts' text is still bundled for
  `get_workflow`, and `workflows:builtins-golden` runs it in its own node:vm runner.
- Dead store functions: `saveWorkflow`, `listWorkflows`, `archiveWorkflow`, the system-library marker helpers,
  `slugify` / `freeSlug`. `graph.ts`: `readySteps`, `blockedSteps`.
- `components/run/`: `RunHandoff`, `RunPopover`, `RunPresetDialog`, `useRunSheet`, `run-sheet.css`, `ClipPicker`,
  `people.ts`. `popoverView`, `clipSources` and `runSheetView` stay because they are used and tested. The unused History
  strings went too.
- The goldens `workflows:runner-golden`, `workflows:retry-golden` and `workflows:script-golden` (with their fixtures and
  package.json scripts).

**What changed.**
- `store.createRun` stamps `params.recipe` on every run, the parent of a batch included. A workflow no recipe runs is
  refused with 400 "This workflow has no recipe." (`WORKFLOW_WORDS.noRecipe`).
- The run route checks for the worker before it writes anything. Without `TRIGGER_SECRET_KEY` it answers 503
  `WORKER_NOT_READY`, and the MCP answers `NO_WORKER`. Otherwise it creates the run, wakes it, and answers
  `{…, woken}`.
- `src/trigger/workflowRun.ts` calls `runTask`, which handles a batch (`runBatch`) or a recipe (`runRecipe`). A run with
  no recipe is ended: cancelled with "This run used the old engine, which is gone." (`WORKFLOW_WORDS.oldEngine`), and
  its steps that never sent anything are cancelled with it (`cancel.ts endOldEngineRun`). `continueRun` refuses a paused
  one in the same words.
- The minute tick is now `tickRuns` (`{runs, woken, ended}`). It runs the trending copy jobs' sweep, ends the live runs
  of the old engine, and wakes stuck runs. It starts no step. The poll's in-flight net is `tick.serviceRun`.
- MCP: `wait_for_run` takes one look and then re-reads; it never starts a step. `continue_run` wakes the task.
  `SCRIPT_RULES` drops the sandbox's globals and limits. `list_recipes` loses `off`.

**Migration (not applied).** `supabase/2026-11-19-end-old-engine-runs.sql` (FOR DANIEL TO REVIEW AND RUN). It cancels
every queued, running or paused run that has no `params.recipe`; a batch is touched only when none of its items has a
recipe. The run gets the old-engine words, `finished_at` and `next_wake_at` null. Its pending, ready and running steps
with no linked generation are cancelled. The tick already ends queued and running ones; the file is for the paused ones,
which nothing wakes.

**Production risks.**
- Any live run with no recipe (a pre-recipe run, a saved-workflow run still going) is cancelled by the first tick after
  the deploy. Its steps with a linked generation are left alone, so their generations still settle and their media is
  kept.
- If `TRIGGER_SECRET_KEY` is missing on Vercel, every run is refused (503). Production has the key; the check is there
  so the failure is clear.
- A missed wake now waits for the stuck net (> 10 min behind `next_wake_at`). There is no inline advance to cover it.
- `run_workflow {definition}` with more than one step is refused. The Playground sends one step.
- `WORKFLOWS_WORKER` can be removed from Vercel; nothing reads it.

**Proof.** The goldens: workflows:worker 79 (rewritten), workflows 288, workflows:routes 237, mcp:workflows 142,
workflows:parity 536/536 (the graph runner's side read from its recorded fixture), workflows:builtins 318, and the
rest as at baseline. tsc 0 · lint 0 errors · wan 7/7 · build clean. The counts are in the commit's report.
**Undo.** Revert the commit. The SQL file has no undo; it only ends runs that nothing can run.
