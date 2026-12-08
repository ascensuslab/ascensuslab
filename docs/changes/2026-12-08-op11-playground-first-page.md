# OP11 · Playground › Your runs opened empty ("0 runs+"): the read takes only runs it can draw (2026-12-08)

**Found** while walking PR 264: for the team account the page's first screen was empty, live too. `readPage` read the 60
newest top-level runs with `params.source = "playground"` and `playgroundRunOf` dropped every run without
`params.model` (and the media filter every OpenRouter run), so a page could draw nothing and wait for "Show more".

**Which runs.** 237 top-level runs carry `source: "playground"` and no model: 232 started by adam, 5 by admin,
2026-12-02 01:53Z → 12-07 14:26Z, all `recipe: "one"` with notes like "Outfit prompt test v3 · 19 P9" (a GPT Image 2.6
Sunburst edit of a Library outfit picture). They come from `POST /api/workflows/run-definition` with no `stamp`:
`handlers.ts` labels any run-definition run that is neither a Blueprint nor a Studio run "playground", and puts the
model in params only when the caller sends `stamp.model`. Adam's agent calls the route directly. So "playground" there
means "a one-off run of a definition", not "run on the Playground page". That label belongs to the route's owner and
is unchanged here; this PR makes the page draw what it can.

**The change.** `usePlaygroundHistory.ts` `readPage`: `.not("params->>model", "is", null)` and
`.or("params->>provider.is.null,params->>provider.neq.openrouter")` on the runs read. A page of 60 is now 60 drawable
runs (an archived output still drops its run, as before). `playgroundRunOf` and the media filter stay as guards.
Proven against the real REST API (service key, team account): 18 runs, the same 18 the SQL form counts, all atlas.

Before: first screen "0 runs+", 18 runs only after "Show more" ×3 (four reads). After: "18 runs" at once, one read.

Pin: `models-page-golden` gains the read's four filters (293/312; main 292/311, the same 19 failing lines). Walk (dev,
production data, admin) 1440 light + dark, 390: 18 runs with pictures on the first screen, 0 console errors. Gates:
tsc 0 · lint 0 errors · wan:golden 7/7 · build clean.
