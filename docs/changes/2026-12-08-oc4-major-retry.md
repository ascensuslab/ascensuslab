# OC4 — Clean outfits: retry only on a major error (2026-12-08, Adam)

## Why
OC2 retried whenever the check (Qwen, CHECK v2) listed ANY issue or answered `ok: false`. The check gives about one
false alarm in four, so many photos paid a second generation for nothing. Adam (08/12): the results are good, keep it
simple and avoid repeats; relaunch only on a MAJOR error — a small flaw he redoes by hand.

## The rule
- **MAJOR** = `body_or_mannequin`, `garment_changed`; **MINOR** = `shoes_changed`, `invented_item`, `accessory_kept`
  (`src/lib/outfitClean/words.ts` `MAJOR_ISSUES` / `MINOR_ISSUES`; the golden checks they split `ISSUES` exactly).
- **Plan** (`decide.ts retryEngineOf`): one retry on the SAME engine only when the first try made no picture or its check
  lists a major issue. Minor issues only, or `ok: false` with no issue named → no retry (the plan's `why` says
  « No retry: small flaws: … »). A check that could not answer → no retry (as before).
- **Verdict** (`decide.ts verdictOf`): of the tries that made a picture, one with no major issue wins, then fewer issues
  in all, a tie → the first. Kept with no major issue → passing (`review: false`); minor flaws, or a "not ok" with none
  named, are said in `clean.reason` (« Kept; small flaws: shoes changed. <the check's words> »). Kept with a major issue
  still → `review: true` + why (« To check »), as OC2. `outputs.clean.kept` is unchanged, so OC3's Kept / Not kept tag
  works as before.
- The prompts are unchanged (the CHECK / CHOOSE pins hold). The price's « up to » still includes a possible retry.

## Words
The panel's engine hover (`cleanBatchModel.ts engineTip`), the « Retry · … » badge's hover (`retryingTip`), the
workflow's description (`definition.ts`), the clean-batch route's header, `docs/LIBRARY.md` « Clean outfits ».

## Goldens
`scripts/outfit-clean-golden.mts` 164/164: the plan's tests now use major issues for a retry; new minor-only (no retry,
passing, flaws in the reason), `ok: false` with none named (no retry), retry selection by major first, then fewer issues,
a tie → first; R11 drives the recipe through those branches. Repins: R3 (GPT retry: `shoes_changed` → `body_or_mannequin`),
R7 (`invented_item` → `garment_changed`), R8, R9, R10 (`shoes_changed` → a major issue), K2 (the retry's
`shoes_changed` → `body_or_mannequin`, so both still fail and the tie keeps the first).
