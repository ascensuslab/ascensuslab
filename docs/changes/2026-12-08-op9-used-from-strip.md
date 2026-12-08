# 2026-12-08 · OP9 · The try on show needs no run-view request

**Why (walk after PR 263, `audit-1207/wave3/walks/results-263.md`).** On the chain to data-in, the Studio still asked
`/api/workflows/runs/<shown>` (7.8 kB, ~335 ms in the page) to fill the try's "Used" panel and the Lightbox's Made
from / Info. StudioPlay reads only the view's `studio` (= `params.studio`, already in every strip row) and `inputs`
(80 bytes in all for the open session's 40 runs).

**Now.** The strip read (`lib/studio/stripRead.ts selectTries`, the browser's and `/api/studio/open`'s) also selects
`inputs`; each try keeps `used` = its stamp (less the prompt when the try's `prompt` holds it: the prompts are most of
the strip's bytes) + its inputs. `usedViewOf(t)` gives back the run view's `{ studio, inputs }` exactly. StudioPlay
fills the panel from it (`stripUsed`; for the try on show only once it has ended, as before) and asks `getRun` only
for a try the strip did not read (opened by its link outside the window, a try in an out list, a row of an older read).
**A run's stamp and inputs never change after it is made, so nothing needs a reread.**

- Only the Studio reads the strip (`useStudioRuns` + the open route; the Blueprints page has its own reader): nothing
  else changes size.
- Bytes: the open session's 40 tries as JSON 82,986 → 97,817 (+14.8 kB before compression) in `/api/studio/open`,
  for one request fewer. On production rows, `usedViewOf` equals `{ params.studio, inputs }` for 40 of 40.
- Side effect: the Lightbox's walk over the strip now has Made from for every plain try the strip read (before, only
  for the ones it had fetched as it went).

**Files:** `src/lib/studio/stripRead.ts`, `src/components/studio/play/StudioPlay.tsx`; `scripts/studio-open-golden.mts`
(+9: four stamp shapes round-trip exactly, the prompt not kept twice, an older row read as before, no stamp, the select,
the panel's three lines and the two getRun fallbacks).

**Gates:** tsc 0 · lint 0 errors · wan 7/7 · studio-open 41/41; studio-open-session, tries-view, unified-studio,
outfit-extraction, template-prompts, describe-generate, raw-done, draw green; character-swap the same lines as main ·
build clean.
