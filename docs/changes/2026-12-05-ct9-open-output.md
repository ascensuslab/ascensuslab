# CT9 · `/o/<labId>` opens one output from its Content Tracker card (2026-12-05)

The agency's Content Tracker shows, on each card that came from the Lab, « Open in Ascensus Lab — see how it was
generated », a link to `https://www.ascensuslab.com/o/<labId>` (`labId` = `<generation uuid>:<0-based index in the
row's image_urls>`, `model.ts` `labIdOf` / `readLabId`). Until now no address opened one output from that id.

**The route** `src/app/(app)/o/[labId]/page.tsx` — a server component with no page of its own: it reads the row and
`redirect()`s to the page that already shows the output and how it was made. The colon may come raw or as `%3A`. Every
read is the cookie-bound client (RLS: the account's own rows, the same rows History reads), so an unknown id, a bad id,
a file past the row's end, an archived row or another account's id all answer the app's standard not-found. Signed out:
the middleware sends it to `/login` like every (app) page.

**Where it lands** (`src/lib/ctExport/open.ts`, pure, History's own rules):
- a workflow's row (`params.workflow.runId`): a batch item → `resolveRunPath` → `/history/<parent>/c-NNN`; a single run →
  `/history/<run>/<p|c-NNN>`, the run view's own page of that file (`pagesOf` + `outputsOf` over `buildModel`, the reads
  `useRunData` makes); one file, or a file not among the item's outputs → `/history/<run>`;
- an old Bulk batch's row (`batch_id`) → `/history?run=<batch>` (History's list, the batch opened);
- a Studio carousel's slide → `/history?run=<first slide>&item=p-NNN` (the list with the lightbox on that slide —
  `runFromBar`'s entry and tile ids); any other old bar row → the same, or `/history?run=<row>` for a single output
  (the row opened in the list: History's `?item=` cannot name a single-output tile, so no lightbox).

No new viewer, no schema change, no env. Golden: `npm run ct:golden` section (r) — 165 → 177 checks.

Not verified in a browser or against production rows. Known limits: History's list reads its newest page only, so an old
bar row / carousel / batch is opened only once it is on the loaded page; `/login` does not bring the person back to
`/o/…` after signing in (the middleware's rule for every page).
