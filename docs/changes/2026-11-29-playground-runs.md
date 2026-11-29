# PR1 · Playground: a tap restores a run, every run on one page, Playground pictures in the Feed (2026-11-29)

**Claim:** `src/components/playground/RunsPage.tsx`, `usePlaygroundHistory.ts`, `app/(app)/playground/runs/page.tsx`
(new); `ModelPage.tsx` (the strip's tap, "All runs"), `modelPageView.ts` (`RUNS_HREF`, `allRuns`), `Catalog.tsx` +
`catalogView.ts` ("Your runs"), `playground.css`; `lib/jobs.ts isFeedRun`, `feed/useJobsFeed.ts FEED_BACKFILL`,
`feed/feedItems.ts studioOf`, `feed/jobsView.ts` (comments), `api/video/clear-failed`; goldens repinned:
`models-run` (W isFeedRun ×2), `feed-ui` (PV1), `cache` (RB1 backfill), `models-page` (PG1/K4 title rows).

**Ask (Bartolic):** "when I click on recent ones, it should input those exact inputs … reference images, prompt, and all
the parameters"; "no easier way to see all generations"; "playground images don't come into the feed … why?"

**Decision.**
- Model page, the Runs strip: a tap now selects the try AND fills the form from the inputs it was sent with
  (`valuesFrom(model.fields, try.inputs)` — pictures, prompt, every setting; a field the run did not send goes back to its
  default). Before, a tap only showed the output; only History's Reuse (`?run=`) filled the form. A try with no recorded
  inputs (an output a bar made with this model) is only shown.
- `/playground/runs` ("Your runs" in the catalogue's title row, "All runs" on the model page's strip): every Playground
  run of the account, all models, newest first, 60 a page + Show more; All · Pictures · Videos. The list is
  `workflow_runs` with `params.source = "playground"` (top-level; chat models left out — their answers stay on their
  page), each joined to the row its step made (`generations.params.workflow.runId`). A tile keeps its shape, the model
  and age on it; a tap → `/playground?run=<run id>` → the model page with that run picked and its inputs in the form.
  Runs from before the one-step workflow (PV1, Oct 30) are not listed (they have no Playground stamp).
- Why the Feed left them out: on purpose since RB1 (Oct 7) — the Feed was "a video / image run about a character", and
  PV1 (Oct 30) pinned "a Playground run is never a Feed tile". Studio and Edit tries were let in later by their note.
  Now `isFeedRun` = any model run whose kind is image or video (output 0 a picture or a video), character or not; the
  Video / Image backfill and "Clear failed" follow the same rule. So rows a saved workflow or the agent made without a
  character show too. The lightbox's open button falls back to **Open in Playground** (`modelsView.runHref`) for a model
  run no other page opens.
