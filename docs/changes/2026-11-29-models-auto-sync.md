# MS1 · The models catalog syncs itself (2026-11-29, Adam's agent)

**Why.** Adam: a model Atlas Cloud adds must show up in the Playground and in Image / Video Studio on its own. The catalog
is the committed snapshot `src/lib/models/catalog.snapshot.json`, bundled at build and refreshed only when someone ran
`npm run models:sync` (last: 2026-11-27).

**Today's sync** (free, read-only — the provider's two public lists + its static schema files): 507 → 513 models.
+6 video: `bytedance/seedance-2.0-us/{image,reference,text}-to-video`, `bytedance/seedance-2.5-us/{image,reference,text}-to-video`.
Nothing removed, no price change; 3 records updated (the MAGI-2 models now carry their family `magi-2`). Curated 100/100
live, curated inputs unchanged. The GPT Image models Adam missed were already in the snapshot (2, 2.5 Flare / Sunburst and
their developer variants, 2.6 Flare / Sunburst, 1.5, 1 Mini) — see "What still keeps a model out" below.

**What changed.**
- `.github/workflows/models-sync.yml` (new): daily 05:23 UTC + `workflow_dispatch`; concurrency group `models-sync` (never two
  at once, no cancel). `npm ci` → `npm run models:sync` → "did it change": a model's record added / removed / different
  (`syncedAt` alone does not count) or a curated schema / example fixture changed. Nothing → green, nothing committed.
  Changed → the gates: `tsc --noEmit` + models, models:page, models:run, mcp:models, quote, search, brand, blueprints,
  workflows:catalog, workflows:nodes goldens + `wan:golden` (the curated drift gate = the sync's exit code + models:golden's
  D). Green → bot commit on `main` (snapshot + `scripts/fixtures/models/{schemas,examples}` only), message
  `models · catalog sync <date>: +N new, −M removed[, K updated]` with the drift report's added / removed lines in the body,
  `git pull --rebase origin main`, plain push. Red → nothing committed, the run fails (GitHub mails the owners), the drift
  report is printed.
- **How it deploys.** A push made with a run's `GITHUB_TOKEN` starts no other workflow (GitHub's rule), so the job then runs
  `gh workflow run deploy.yml --ref main` (`workflow_dispatch` is the one event `GITHUB_TOKEN` may start). **`deploy.yml`
  (Daniel's) is untouched**: it already has `workflow_dispatch`. A manual deploy run always redeploys the worker too — the
  snapshot lives in `src/lib/`, which redeploys it anyway. No new secret, no token created.
- `scripts/models-page-golden.mts`: pins its counts (507 · 883 · the filter counts · the families' sizes) on a FROZEN catalog,
  `scripts/fixtures/models/page-golden.snapshot.json` (the 2026-11-27 snapshot): a `node:module` `registerHooks` resolve hook
  points every import of the live snapshot (catalog.ts's included) at that copy. Otherwise every sync that adds a model would
  turn 32 of its 320 checks red and the Action could never commit. Refresh it on purpose (copy the live snapshot + repin).
- `scripts/models-golden.mts`: E's `listUnified({ all })` count reads the live snapshot's size (was the literal 507).

**What still keeps a new model out of a list** (reported, not changed — the picker files are another agent's):
- Playground: nothing; it lists the whole catalog (`listUnified({ all })`).
- Video Studio (`videoPicker.ts` `takesPictures`): reference-to-video only, and a Featured family (Seedance, Wan) lists ONLY
  its named ids. So today's `seedance-2.0-us` / `seedance-2.5-us` reference-to-video never show, not even in search; any
  future Seedance or Wan version neither. A new reference model of any other family does land (its family, or the fallback).
- Image Studio (`imagePicker.ts`, in progress): image-to-image models only (no text-to-image), and a family of the daily
  models (GPT Image: only 2.6 Sunburst / Flare edit) shows only those versions in its row; the other GPT Image edit versions
  are found by Search only.
- A new developer × family pair has no card picture until `npm run models:pictures` runs: the card falls back to its family
  picture (the frozen page golden no longer flags it).

**Not verified.** That GitHub's runners are not refused by the provider's Cloudflare (the dispatch run below says).
