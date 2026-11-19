# Recipes — a content strategy as code

Decided 2026-11-19 (plan: the "Replacing Workflows: the plan" doc in the project): the Workflows graph engine and its
visual editor are replaced by **recipes**. A recipe is one file in `src/lib/recipes/` that calls its steps in order:
a `SETTINGS` block at the top (the models, the defaults you change most), then plain `await` calls. It runs in the
Trigger.dev task `workflow-run`, and writes the same tables as before (`workflow_runs` + one `workflow_steps` row per
step), so the Feed, History, the run view, cancel, costs and the connector read a recipe's run like any other.

## The pieces
| File | What it is |
| --- | --- |
| `src/lib/recipes/runtime.ts` | `runRecipe(recipe, runId, deps)` and the step calls a recipe gets: `node(key, fields)` (a provider adapter from `src/lib/workflows/nodes`: model · llm · gpu · measure · character), `code(key, fn, fields)` (plain logic, in-process), `skip(key)`, `input(key)` |
| `src/lib/recipes/video.ts` | Video · Wan 3.0 Prime (the first recipe) |
| `src/lib/recipes/index.ts` | `RECIPES`, `recipeForNewRun` (which new runs take a recipe), `recipeOfRun` |

## How a run becomes a recipe's run
`store.createRun` stamps `params.recipe = <slug>` when the run is a built-in (`builtin:<slug>`, no saved id) whose
definition version is the one the recipe was written against, it is not a batch, and the app is on the Trigger.dev
worker. The task (`src/trigger/workflowRun.ts`) runs a stamped run with `runRecipe`; anything else stays on the graph
runner until it moves. `advanceRun` never advances a stamped run: it wakes its task instead.

## Durability
Each step is keyed. When a task stops (a deploy, a crash, a newer task taking the run: the newest task owns it), the
next task calls the recipe again from the top; finished steps answer from their rows, the first unfinished one carries
on. A paid step links its generations row and waits for its settle: the webhook's settle hook settles the step and
wakes a task at once; meanwhile the task polls the provider every 60 s (a missed webhook) and keeps `next_wake_at` a
few minutes ahead, so the minute tick wakes a new task if this one dies. Retries, timeouts and the "made a row = never
sent twice" rule are the graph runner's own functions (`failRunningStep`, `expireClaims`, `rowsOfAttempt`).

## Proof
`npm run workflows:parity-golden` runs every Video case three ways: today's core, the graph runner, the recipe. The
recipe's uploads, LLM requests and generateVideo body are the graph runner's byte for byte, and its steps (status,
attempt, inputs, outputs, refusal words) and run are the same. It also pauses at `stop_after` and resumes from the top
in a new task with every finished step answered from its row.

## Stages (the plan)
1. **Done 2026-11-19:** the runtime + Video (single runs).
2. Seedance, Image, Carousel, Upscale, Image edit, the Playground's one-model runs; batches.
3. The connector (`run_recipe`, `list_recipes`; `run_workflow builtin:*` stays an alias), Reviews, Trending.
4. Remove the graph engine, the editor, the script sandbox and the minute tick's advance; the outline moves into each
   recipe; the scripts in `src/lib/workflows/builtins/scripts/` move next to their recipe as TypeScript.
5. The H3 character swap as a recipe (needs a GPU the app can call).
