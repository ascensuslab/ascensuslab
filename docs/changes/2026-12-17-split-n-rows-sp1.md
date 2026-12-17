# SP1 · A try made with N: every picture is its own generation — 2026-12-17

**Asked (Adam's report, relayed by Bartolic 17:00Z with "fix"):** ticking one picture of a GPT Image try made with N = 2
also ticked the one beside it ("same thing is happening for others pics"), and saving the right one saved both.
Bartolic's card choice 17:06Z: **"Split new and existing tries"**.

## Cause

A model run that made N pictures was ONE `generations` row holding N files. Everything that acts on a generation works
by row: All generations' Select ("a click on an output selects its ROW", `feedItems.ts`), a save
(`saved_items.generation_id`, `media_index -1` = every picture of the row; `saved_shown_targets` forces -1 for
generations), the Saved tags (keyed by row), Trash (`generations.trashed_at`). So one picture's tick, save or trash took
the whole row.

## What changed

- `src/lib/models/splitRun.ts` (new, pure): `splitRowsOf` — the lead row (the run's own, the one its step links to)
  keeps `output_0` (its `params.run.outputs` keeps all N: the step's outputs read it), picture k becomes a sibling row
  with a fixed id (`splitIdOf(lead, k)`, sha-256 → uuid shape), the lead's columns, `image_urls = [output_k]`, completed,
  no prediction id (the webhook and reconcile only ever find the lead), `created_at` = lead + k ms, `params.split =
  {of, k, n}`, and no money (atlasUsd / analysisUsd / gpuSeconds dropped, promptMeta.usd and run.estimate.usd 0: the
  lead holds the run's cost once — costLedger and the spend guards add up rows).
- `src/lib/wanSettle.ts` settleRun: right after the terminal write of a run with N > 1 outputs, `splitSettled` re-reads
  the row (still completed with exactly these files, not split yet), writes the siblings (insert, a row already there
  left as it is), then the lead. It never throws: a failed write leaves the lead holding every picture, as before.
- `src/components/blueprints/triesView.ts`: the Studio reads a run's split rows back as ONE try with every picture in
  `output_<k>` order (`splitViewOf`: two or more result rows whose files are `output_<k>` of one folder; each file
  once), so PS1's tiles and PS2's marker are unchanged.
- `scripts/ops/split-n-rows.mts`: the backfill for the 35 runs made before (145 pictures → 110 new rows; their 17 saves
  copied onto every new row, same folder, so each picture stays saved). Dry-run by default; `--apply` writes siblings
  and saves before the lead; re-runnable. No file is copied, moved or deleted.
- Unchanged on purpose: the Feed already groups a run's rows (`groupRuns`, by the run each row names), so the display
  ids (`run/p-001…`) and the order stay; the connector's `get_run` flattens a run's rows in `created_at` order; History
  and the Playground list each picture as its own generation.

## Gates

tsc 0 · lint 0 · build clean · split-run 38/38 (new) · tries-view 24/24 (+3) · studio:play 149/149 · models:run
133/133 · video-mirror 28 · upscale 111/111 · poster 113/113 · feed:ui 356/356 · display-ids 13/13 · history:ui
160/160 · saved 420/420 · studio-saved-seed 76/76 · already-made 82/82 · studio-open 81/81 · guard 37/37 · wan 7/7.
feed:finals 70/71 is red on main too (voice-engine's finals, not this change).
