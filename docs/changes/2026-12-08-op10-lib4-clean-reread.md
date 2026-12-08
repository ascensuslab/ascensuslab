# OP10 · LIB-4 · Clean outfits reads the Library again at most every 15 s (2026-12-08)

Wave 3, slice B, second PR (the audit asked for LIB-4 and LIB-10 as their own pull requests). Bartolic's word: "Start,
merge each as it passes" (12-08 02:07Z).

## Why
While a Clean outfits batch runs, the page polls `/api/wardrobe/clean-batch/active` every 4 s. OP5b already made a quiet
answer keep its object and paused the poll in a hidden tab. What was left of LIB-4: every answer in which a photo settled
read the WHOLE Library again (and dropped the pairs, so All outfits read those too). Measured live 12-08 (admin, team
account, 907 pictures): one `GET /api/wardrobe?library=1` = 753 kB, 600–809 ms (5 reads); the pairs read 2 kB, 279 ms.
A 100-photo batch that settles one photo per poll did 100 of those reads (≈ 75 MB, ≈ 65 s of server reads) in 400 s.

## What changed
- `cleanBatchModel.ts`: `settleReadOf({ owed, settled, busy, lastAt, now })` (pure) and `SETTLE_READ_MS` = 15 s. A photo that
  settles makes a read owed; the read happens at once when the last one is 15 s old (the first since the page opened is
  at once) or when nothing is on its way any more (the batch's end), else it waits for a later poll.
- `CleanPanel.tsx`: the poll's one Library read (+ the pairs' drop) goes through it.
- Unchanged: the badges and the progress line follow every poll (they come from `/active`, not from the Library read);
  OP5b's hidden-tab pause and same-object rule; the failed-read rule (cleanPollWait).

## Numbers
`npm run clean-settle:golden` 12/12 (new), with the batch simulated through the rule: 100 photos one per poll → 26 reads
(was 100), the last on the batch's end; 100 photos in 3 polls → 2 (was 3); one photo → 1, at once. 4 of 4 planted faults
caught. The worst wait for a cleaned outfit to appear in Clean while a batch runs: 15 s (was the next poll, 4 s); at the
batch's end: none. In other words: mid-batch a raw can show its done badge for up to about 16 s before it moves to Done and its outfit
appears (the next poll after 15 s); at the batch's end at once (the audit's read, 12-08). A live batch was not run (it is paid).

## Gates
tsc 0 · lint 0 errors · wan 7/7 · raw-done 161/161 and library-ui 147/162 identical to main · build clean.
