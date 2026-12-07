# RD2a — Clean outfits, the server (2026-12-07, Adam)

**Ask.** In the Library, select Raw outfit photos → « Clean outfits (N) » runs the account's OUTFIT EXTRACT template on
each photo on the server, like Studio Generate; each result is saved to the Library by the server itself (outfit into
Clean, raw to `raw/done`, the link recorded). Nothing lost, nothing run twice, closing the browser changes nothing.
The UI is RD2b (`2026-12-07-rd2b-clean-outfits-ui.md`).

**Decision.**
- `POST /api/wardrobe/clean-batch` (`wardrobeCleanBatchServer.ts startCleanBatch`): the template = `readOutfitTemplate`
  (the same pick as the Studio's), the engine = given ?? the template's ?? the Studio's default image model; per photo the
  very Studio draft (`buildStudioInputs`, the prompt's tags, the picture's size). ONE `startRun` with items (concurrency
  8) through `runDefinitionFor` (the run-definition route's own path: keys 428, credits 402, price). Each child =
  the Studio stamp (`stampOf`) + `characterId` + `params.autoClean { item_id, destination }` (`itemParams`); the parent =
  `source: "studio"` + `cleanBatch { v, template, model, destination, count }`. Skips: `running` (a live Clean of it),
  `not_raw` (not in a Raw / not an outfit), `not_found`. Dry run = the price, nothing written.
- **Auto-save** (`saveCleanRun`): runs on **Vercel**, not in the worker — Save to Library needs `saved/store` (next/server)
  and the per-instance outfit index cache. Two callers: `GET …/active` files the finished ones after its answer
  (`after()`), and the minute tick catches up runs finished > 60 s ago (`saveDueCleanRuns`). Once only: a conditional
  jsonb update claims the run (status done, not saved, lease free or expired — 3 min); the targets are fixed at the first
  claim; then `saveOutputsToLibrary` (the from-outputs route's code, moved unchanged to `wardrobeFromOutputsServer.ts`) per
  model, the release writes `saved_at` + `clean_item_ids` or `save_error`; retried up to 5 tries. A second save finds the
  copy already filed ("already", nothing copied twice).
- Destination: given → her Clean (`clean_path` or "clean"); the raw moves to Done for every model holding it in Raw (Save
  to Library's rule), and follows to HER `raw/done` when she did not hold it. null → each model holding the raw in Raw
  (else any model linked to it) at her Clean; an unassigned raw → filed unlinked (All outfits › Unassigned).

**Limits.** Two presses at the very same instant could both launch (the "running" skip reads before the run exists). A
paused run shows as failed (« The run is paused. »). A run that never finishes is not saved (nothing to save).

**Files.** New: `src/lib/wardrobeCleanBatch.ts` (pure), `src/lib/wardrobeCleanBatchServer.ts`,
`src/lib/wardrobeFromOutputsServer.ts`, `src/lib/studio/outfitTemplateServer.ts`, `src/lib/studio/studioInputs.ts`,
`src/app/api/wardrobe/clean-batch/route.ts`, `…/clean-batch/active/route.ts`, `scripts/clean-batch-golden.mts`.
Changed: `wardrobeFromOutputs.ts` (characterId null = filed unlinked, server callers only), `from-outputs/route.ts` and
`studio/templates/outfit/route.ts` (slimmed, same answers), `workflows/_lib/handlers.ts` (`runDefinitionFor`,
`extraParams` / `itemParams`), `lib/workflows/store.ts` (child `itemParams`), `workflows/tick/route.ts` (the catch-up),
`studio/play/shared.tsx` (re-exports `buildStudioInputs`), `activityWords.ts`, `package.json` (`clean-batch:golden`).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · clean-batch 31/31 (real read-only checks on the account: the dry run
for 2 Valentine raws = OUTFIT EXTRACT on seedream-v5.5/edit, $0.0696 each, nothing written; an already-filed extraction →
"saved", 0 writes; the catch-up's filters parse on the real table) · raw-done 147/147 · handoff 29/29 · wardrobe-links
55/55 · outfit 60/60. Repins: raw-done G/I/J/L/N and outfit-extraction read the route + `wardrobeFromOutputsServer.ts`
(the deps moved). Not verified: a real paid run and a real claim/save write.

**Migration?** None (`params` jsonb).
