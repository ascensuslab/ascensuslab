# CP1 · Carousel: every slide at once (2026-11-29)

**Why.** Bartolic, running a set live: "ok the carousel is running them one by one or what???" then "its horrible it needs
to run all of them at once".

**What it was.** The built-in Carousel's `edit` step (a `map` over the planned slides) had `concurrency: 4`. The recipe
runtime starts at most that many Nano Banana 2 edits, then waits for one to land before it sends the next. So 8 slides went
out in two waves, and 20 slides in five.

**What changed.**
- `src/lib/workflows/builtins/carousel.ts`: `edit.concurrency` = `MAX_CAROUSEL_SLIDES` (38), so all of a set's slides are
  sent together right after the plan. The description now says "all at once".
- `src/lib/workflows/types.ts`: a map step's `concurrency` may go up to `WORKFLOW_LIMITS.maxMapItems` (50) instead of
  `maxConcurrency` (8). A map's children run inside the run's one task and don't each take a Trigger.dev slot, so the 8 cap
  isn't needed there. A batch's run-level `concurrency` keeps its cap of 8, because each batch item is its own task.
- `src/lib/workflows/builtins.ts`: the parity check pins `edit.concurrency` to `MAX_CAROUSEL_SLIDES`. It used to pin the old
  path's `CAROUSEL_SUBMIT_PARALLEL`, which only covers how many submits are in flight; that path is unchanged.
- `src/lib/recipes/carousel.ts`: comments only.

**Not changed.** Prompts, models, settings, the retry (a declined slide is sent again once), the price. Runs already in
flight keep their stored definition (4 at a time).

**Checked.** tsc 0 · lint 0 errors · build clean · workflows-builtins-golden 320/320 (carousel pin → 8513e4cd…) ·
workflows-parity-golden 536/536 · workflows-routes 237/237 · workflows-worker 79/79 · mcp-workflows 142/142 ·
workflows-golden: passes up to its known `admin.rpc` stop, which also happens on main.
