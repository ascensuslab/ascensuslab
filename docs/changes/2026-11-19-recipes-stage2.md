# 2026-11-19 · RC2 — recipes, stage 2: every Studio mode, batches and the Playground

**Why.** Stage 2 of the plan Bartolic approved on 2026-11-19 ("Yes, start stage 1"; `docs/RECIPES.md`): after the Video,
the other modes move to recipes, so one way runs everything before the graph engine goes (stage 4).

**What changed.**
- New recipes in `src/lib/recipes/`: `seedance.ts`, `image.ts`, `imageEdit.ts`, `carousel.ts`, `upscale.ts` (each the
  built-in's steps in order, its `SETTINGS` block on top, the built-in's scripts imported as they are), `one.ts` (an
  unsaved one-step definition: the Playground's model and LLM pages), `fields.ts` (`get`, `on`; `video.ts` uses them).
- `runtime.ts`: `map(key, items, fieldsOf)` (the graph's map step: one child row per item, `concurrency` at a time, a
  failed item fails the parent "Item N: …", `onError: skip` items null); a node that fails with `onError: skip` now
  answers `{}` (it threw before); `code()` keeps a script step's declared ports (only its inputs in, its outputs out, a
  missing required input in the script node's words); a queued batch item waits for its batch; a finished item pokes it;
  the recipe sees `outline` (the run's definition).
- `store.createRun`: in a batch each item is stamped, the batch is not. `recipeForNewRun(workflow)` (no `batch` option)
  also returns `one` for an unsaved one-step definition. `runner.advance`: a queued stamped item still nudges its batch
  (the check moved above the recipe guard); `insertChildren` exported.

**Not changed.** What any mode sends (proved below), the runs' inputs and outlines (History reads them as before),
saved workflows (the graph runner, until stage 4), the minute tick, the connector's tools.

**Proof.** `npm run workflows:parity-golden` 536/536 (was 469): Image a / b / one-click, Upscale 720p / 1080p / a 61 s
clip, Carousel 026-1 (the face shown, hidden, slide 1 declined once and slide 5 twice, a missing pose) also run as the
recipe on the same run id to the end: every upload, LLM request, submit and RunPod body byte for byte, every step row
(map items included), every generations row and the run the same. Section R: Seedance (busstop with her voice, no
voice → refused by the prompt check, a hand-written prompt) and Image · Edit (the writer, a hand-written prompt) with
stand-in providers and real scripts, graph vs recipe to the end; the Playground's Seedance page as `one`; a batch of two
Image · Edit items as recipes, the batch done. A tweak of one setting (carousel top_p) fails 10 of those checks.
`wan:golden` 7/7; workflows, builtins, nodes, runner, retry, worker, routes, script, mcp-workflows, seedance and
models:run goldens green; tsc 0; lint 0 errors; build clean.

**Live check.** One run of each Studio mode after the deploy (Bartolic's; paid). Each shows in History as before.
**Undo.** Revert the commit. Stamped runs carry the built-in's definition, so the graph runner takes them over.
