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

## RD2c — the batch's quality: 2K, not the max (2026-12-07, Adam)

**Ask.** The panel read « 2 × $0.070 = $0.14 » for Seedream 5.5: the batch ran at the engine's top resolution; 2K is plenty
for an outfit extraction. **Found.** Each child got the Studio's starting values with nothing set by hand, so a shape
setting started on the LARGEST option of 3:4 (`startShapeOf`): Seedream 5.5 Edit ran at 2448×3264 (4K). Quoted on the
account's key (dry runs, free): Seedream 5.5 1K (864×1152) $0.0224 · **2K (1776×2368) $0.0344** · 4K (2448×3264) $0.0696 —
the old $0.0696 → $0.0344 per photo. The others at 3:4: Nano Banana 2 1K $0.028 · 2K $0.042 · 4K $0.056 (its own default
was 1K, so 2K costs more); Nano Banana Pro 1K = 2K $0.049 · 4K $0.084; Grok Image 2.0 1K $0.0245 · 2K $0.0315 (default was
1K); GPT Image 2.6 Sunburst has no 3:4 2K → 1K (768×1024) $0.129 instead of 4K $0.354 (its quality ladder stays at the
Studio's top); Seedream 5.0 Pro has one 3:4 option (2K, $0.072) → no choice. GPT Image 2.6 Flare's dry run answers 400
(its schema's size default is not one of its options) — before RD2c too.

**Decision.** POST takes an optional `settings` (the engine's own setting names and values; checked against its schema —
an unknown / hidden / prompt / media key, a value off its options, a wrong type or range → 400). Absent resolution →
`cleanSettingsOf`: the resolution setting (`cleanResolutionOf`: the first size / resolution setting whose Studio options
read as picture classes; a shape setting → only the 3:4 options) at 2K, else the highest under 2K, else the lowest — never
the max. The settings go into each try's draft, so each child's Studio stamp carries them (History / Open in Studio show
the real ones) and its inputs are built with them; the parent's `cleanBatch` records them. A dry run answers `settings`
and `resolution { field, value, options[{ value, label, title, unit_usd }] }` — each other choice priced by a one-photo dry
run of the same order, in parallel. The panel: a « Quality » row under Engine (1K · 2K · 4K with each price; tipped;
hidden with no choice), 2K unless picked, the last pick kept per engine (`localStorage lib:clean-batch-res:<engine>`; a
kept pick the engine refuses is forgotten), a pick asks the price again (the stale-answer guard kept); the launch and a
Retry send the settings the price was for.

**Gates.** tsc 0 · lint 0 errors · clean-batch 40/40 (new I: choices, 2K default, the check, the stamp, the wiring; H 1b:
real read-only dry runs on 2 Valentine raws — 2K $0.0688 vs the old 4K $0.1392, 0 writes) · raw-done 149/149 (P 10–11; section O before the rebase on RI1) ·
handoff 29/29 · outfit 60/60 · wan 7/7. Repin: clean-batch G (the press's build moved into `buildOne`). Not verified: a
logged-in walk of the panel, a real launch.
