# FG1 · All generations: one steady timeline, final generations only (2026-12-03)

**Asked (Bartolic, dictated):** "the feed has a lag where some generations pop out after or in the middle … it kinda
reorders the whole feed" · "all the depth maps and all the cutouts. I don't wanna see these; I just wanna see the final
generation in the end" · (on the questions) "yes only real gen show".

## Why the feed moved
1. The mount fired five reads side by side: the newest 100 of everything, and the newest 100 of each kind (video, swap,
   upscale, carousel — the "kind backfills" from the days the Feed had kind filters). Each kind's answer landed whenever it
   came and filled rows in BELOW the newest 100, between the other kinds' rows: the lower feed reshuffled up to four times.
2. A batch's children were pulled together at the newest child's place once the runs read (two async rounds) named their
   batch: tiles already on screen jumped.
(The tiles already reserve their space — `aspect-ratio` from the row's own size — so a picture loading late never moved
anything; the moves were the data.)

## What changed
- `useJobsFeed`: the kind backfills are gone (no filter asks for a kind). `floorOf(kind, character)` = the oldest row the
  Feed's reads reached without a gap; `feedJobsOf(jobs, gone, floor)` shows nothing below it — a row read out of order
  (a Realtime update of an old row, another filter's older page) waits until the pages reach it. New rows go on top, the
  next page at the bottom, never in between.
- `feedItemsOf`: rows group by the run their OWN stamp names (known at once); a batch still names the run, the ids and
  the count, but no longer moves tiles.
- Final generations only: every row a step makes carries `params.workflow.final` (`lib/workflows/finalSteps.ts`): a
  recipe names its final steps (`Recipe.finals` — character swap → swaps, video swap → video, reel → video, describe →
  swaps …; SAM cut-out → none); any other run reads its definition (a row-making step whose result reaches the outputs and
  that no other row-making step is made from); the Studio's Cut-out / Depth tool tries are never final. The Feed leaves
  out rows stamped `final: false` (`jobsView isStepRow`). Rows from before FG1 have no stamp (shown) until
  `supabase/feed-2026-12/01-final-stamp.sql` (count first, then the write; Bartolic's "apply") stamps them.

## Checks
`npm run feed:finals-golden` (new: the recipes' lists, the definition rule, the stamp read back, the floor, the backfill
names the same lists) · `feed:ui-golden` (q) updated: the batch's pictures stay at their rows' places, the same order
before and after the runs read.
