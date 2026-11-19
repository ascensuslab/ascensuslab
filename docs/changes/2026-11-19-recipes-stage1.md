# 2026-11-19 · RC1 — recipes, stage 1: the runtime and the Video recipe

**Why.** Bartolic, 2026-11-19, on Workflows: "it's not useful … it just becomes very complicated … what we need is a
working strategy and implement it in the lab … and then we iterate on this working strategy", then, after the plan
(the doc "Replacing Workflows: the plan"): "Yes, start stage 1". The engine is replaced by recipes, code that calls its
steps in order (`docs/RECIPES.md`).

**What changed.**
- New `src/lib/recipes/` — `runtime.ts` (`runRecipe` + the step calls `node` · `code` · `skip` · `input`), `video.ts`
  (Video · Wan 3.0 Prime, the same 9 steps as the built-in), `index.ts` (which runs take a recipe).
- `store.createRun` stamps `params.recipe` on a new single run of `builtin:video` (version 5) on the Trigger.dev worker.
- `src/trigger/workflowRun.ts` runs a stamped run with the recipe; `runner.advance` wakes a stamped run's task and
  never advances it itself. `RunParamsMeta.recipe` added; `writeStep`, `specOf`, `claimRun`, `ownerOf` exported.
- The recipe runs `settings` before `prompt` (the graph ran them side by side): on a refused prompt the settings step
  is done, as before.

**Not changed.** The request on the wire (proved below), the run's inputs (Studio, the Run sheet and the connector send
what they sent), History and the run view (the run still snapshots the built-in definition as its outline), batches
(`Run all` in Studio, Reviews) and every other built-in: they stay on the graph runner until stage 2 and 3.

**Proof.** `npm run workflows:parity-golden` 469/469: each of the 18 Video cases also runs as the recipe on the same
run id — uploads, the "Who is who" request and the generateVideo body byte for byte, the same steps and run; a pause at
`stop_after: "prompt"` and a resume by a new task (one LLM call in all, every step attempt 1). `wan:golden` 7/7;
workflows, builtins, nodes, runner, retry, worker, routes, mcp-workflows and reviews goldens green; tsc 0; lint 0
errors; build clean. Not run here: `studio:ui-golden` (it reads `design/`, Mac only).

**Live check.** One Studio Video run (single ▶) after the deploy: it finishes in History as before.
**Undo.** Revert the commit. A run stamped before the revert carries the built-in's definition, so the graph runner
simply takes it over (it ignores `params.recipe`).
