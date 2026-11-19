# Recipes — a content strategy as code

Decided 2026-11-19 (plan: the "Replacing Workflows: the plan" doc in the project): the Workflows graph engine and its
visual editor are replaced by **recipes**. A recipe is one file in `src/lib/recipes/` that calls its steps in order:
a `SETTINGS` block at the top (the models, the defaults you change most), then plain `await` calls. It runs in the
Trigger.dev task `workflow-run`, and writes the same tables as before (`workflow_runs` + one `workflow_steps` row per
step), so the Feed, History, the run view, cancel, costs and the connector read a recipe's run like any other.

## The pieces
| File | What it is |
| --- | --- |
| `src/lib/recipes/runtime.ts` | `runRecipe(recipe, runId, deps)` and the step calls a recipe gets: `node(key, fields)` (a provider adapter from `src/lib/workflows/nodes`: model · llm · gpu · measure · character), `map(key, items, fieldsOf)` (one node per item, `concurrency` at a time), `code(key, fn, fields)` (plain logic, in-process; a script step's declared ports in and out), `skip(key)`, `input(key)`, `outline` |
| `src/lib/recipes/video.ts` | Video · Wan 3.0 Prime |
| `src/lib/recipes/seedance.ts` | Video · Seedance 2.5 (the reel read, transcribed and described; the brief; the prompt; her voice) |
| `src/lib/recipes/image.ts` | Image · Qwen 2.1 (the swap on our GPU) |
| `src/lib/recipes/imageEdit.ts` | Image · Edit (Nano Banana 2 / Grok / GPT Image on the user's key) |
| `src/lib/recipes/carousel.ts` | Carousel · Nano Banana (one edit per slide, 4 at a time) |
| `src/lib/recipes/upscale.ts` | Upscale · BytePlus |
| `src/lib/recipes/one.ts` | One step: the Playground's model and LLM pages (an unsaved one-step definition) |
| `src/lib/recipes/fields.ts` | `get` (a value deep in a step's outputs) and `on` (a switch, as `when` read it) |
| `src/lib/recipes/index.ts` | `RECIPES`, `recipeForNewRun` (which new runs take a recipe), `recipeOfRun` |

## How a run becomes a recipe's run
Every run is a recipe's run. `store.createRun` stamps `params.recipe = <slug>` on every run it writes: a built-in
(`builtin:<slug>`, no saved id) whose definition version is the one the recipe was written against, or an unsaved
one-step definition (the Playground: `one`). Anything else is refused with 400 "This workflow has no recipe."
(`WORKFLOW_WORDS.noRecipe`). The run route (and the MCP's run tools) then wake the run's Trigger.dev task (`wakeRun`);
without `TRIGGER_SECRET_KEY` on the server the route answers 503 with `WORKER_NOT_READY` and writes nothing. The task
(`src/trigger/workflowRun.ts`) calls `runTask` (`src/lib/recipes/runtime.ts`): a batch is run by `runBatch`
(`src/lib/recipes/batch.ts`: the parent's task admits the items `concurrency` at a time, flipping an item to running
and waking its task, and derives the parent's status from its children; each item pokes its batch when it ends), a
recipe's run by `runRecipe`.

**Runs of the old engine** (no `params.recipe`; a batch only if none of its items has one) have nothing left to run
them. The task, and the minute tick, end a live one: cancelled with "This run used the old engine, which is gone."
(`WORKFLOW_WORDS.oldEngine`), its steps that never sent anything cancelled with it (`cancel.ts endOldEngineRun`).
`continueRun` refuses a paused one in the same words; `supabase/2026-11-19-end-old-engine-runs.sql` ends the paused
ones at once.

## The switch back
There is none in configuration: the graph runner is gone. Going back is a `git revert` of the stage-4b commit (RC4b),
deployed by the Action; a run made after it keeps its `params.recipe`, which the old runner also ran as a recipe.

## Steps that fail
A step whose outline says `onError: "skip"` (a Seedance transcript, a carousel slide) answers `{}` when it fails, so
what reads it gets nulls; a step with `retry` goes back to pending and waits its backoff; any other failure ends the
run with the step's words and cancels what never started.

## Durability
Each step is keyed. When a task stops (a deploy, a crash, a newer task taking the run: the newest task owns it), the
next task calls the recipe again from the top; finished steps answer from their rows, the first unfinished one carries
on. A paid step links its generations row and waits for its settle: the webhook's settle hook settles the step and
wakes a task at once; meanwhile the task polls the provider every 60 s (a missed webhook) and keeps `next_wake_at` a
few minutes ahead, so the minute tick wakes a new task if this one dies (a run past its wake by more than 10 minutes).
Retries, timeouts and the "made a row = never sent twice" rule are in `src/lib/workflows/rows.ts` (`failRunningStep`,
`expireClaims`, `rowsOfAttempt`); the poll's in-flight net is `tick.ts serviceRun`.

## Proof
`npm run workflows:parity-golden` runs every case three ways: today's core, the graph runner's record (captured before
the runner was removed: `scripts/fixtures/workflows/parity/graph-runner.json.gz`), the recipe. Video,
Image, Upscale and Carousel (a declined slide sent again, one declined twice skipped, a slide with no pose) on the real
providers' stubs: the uploads, LLM requests, submits and RunPod bodies are the graph runner's byte for byte, and every
step row (map items too), generations row and the run are the same. Seedance and Image · Edit have no "today" path, so
section R runs them with stand-in providers (Seedance on seedance-golden's recorded busstop answers) and every script
real: the same steps and the same run, to the end, including a refused prompt and a hand-written one. It also checks a
pause at `stop_after` and a resume by a new task, the Playground's one-step run, and a batch whose items are recipes.

## Stages (the plan)
1. **Done 2026-11-19:** the runtime + Video (single runs).
2. **Done 2026-11-19:** Seedance, Image, Carousel, Upscale, Image edit, the Playground's one-step runs; batches.
3. **Done 2026-11-19:** the connector (`list_recipes`, `run_recipe`; `run_workflow builtin:*` stays and is the same run);
   Trending's copies already go through the run route, so they are recipes since stage 2; Reviews was removed (another
   thread); the switch back `RECIPES_OFF`; a note for Adam's agent in `docs/WORKING_TOGETHER.md`.
4. Remove the graph engine, the editor, the script sandbox and the minute tick's advance; the outline moves into each
   recipe; the scripts in `src/lib/workflows/builtins/scripts/` move next to their recipe as TypeScript.
   **4a done 2026-11-19:** the editor and workflow authoring (pages, routes, six MCP tools); saved workflows no longer
   run (`docs/changes/2026-11-19-recipes-stage4a.md`).
   **4b done 2026-11-19:** the graph runner, the script sandbox, tick mode and the tick's advance; every run a recipe
   on Trigger.dev (`docs/changes/2026-11-19-recipes-stage4b.md`). Left of stage 4: the outline into each recipe, the
   scripts next to their recipe as TypeScript.
5. The H3 character swap as a recipe (needs a GPU the app can call).
