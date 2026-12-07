# OC1 — Clean outfits picks the template and the engine per photo, checks, retries once (2026-12-07, Adam)

## Why
Adam: Clean outfits should decide by itself, per photo, which template and which engine to use, check the result and
retry once when it is not right — nobody picks an engine or a quality. A photo seen from behind needs « Outfit · Front +
back », one seen from the front « Outfit · Front ». Seedream 5.5 Edit is the first engine; the test of 07/12 showed it
can make a micro bottom longer than in the photo, which GPT Image 2.6 is the retry for.

## What changed
- **Each photo = one run of the system workflow `outfit-clean` v1** (`src/lib/recipes/outfitClean.ts`, in the Trigger
  worker; steps keyed, so a re-entered run never pays twice; the minute tick wakes a stuck one):
  1. `read` — the reader (`MODELS.outfitReader`, Qwen3.8 Flash) picks the view: back → « Outfit · Front + back », front →
     « Outfit · Front »; and the bottom (micro = micro shorts, micro skirt, mini dress). A failed read → Front + back.
  2. `first` — Seedream 5.5 Edit with that template's text.
  3. `check1` — the Qwen check; `length1` — for a micro bottom only, GPT-6.1 Sol (`MODELS.outfitLengthReader`) judges the
     length.
  4. `plan` — micro + longer → retry on GPT Image 2.6 (Medium); an issue (or no picture) → retry on Seedream; else none.
  5. `retry`, `check2`, `length2` — run or skipped.
  6. `verdict` — the passing picture in `outputs.image`, the trace in `outputs.clean`. Both tries failing → the run fails
     with the reason and the photo stays in Raw. A check call that errors → the picture is kept, `checked: false`.
- **The press** (`/api/wardrobe/clean-batch`): the account's pair (`readOutfitPair`; one extraction template serves both
  when the pair is incomplete) → one `outfit-clean` child per photo through `runSystemFor`. It needs the OpenRouter key
  (428 with words). `model`, `settings` and `template_id` are accepted and ignored. The dry run adds `templates` and
  `unit_max_usd`; the cap counts a GPT retry at GPT's price.
- **The save** patches each child's Studio stamp to the template and engine actually used.
- **`/active`** adds each item's trace: `view`, `engine`, `attempt`, `checked`; a failed run's error is its verdict's words.
- **The panel**: no engine picker, no Quality row. It shows the pair, « Seedream 5.5 Edit · GPT Image 2.6 if a micro bottom
  comes out longer », and « ≈ $u per photo, up to $max with a retry »; the main button keeps « Clean N outfits · $total ».
  The launch and a Retry send the photos and the destination only.
- **The badge**: « Cleaning · Front + back · Seedream » (or Front) while it runs, « Retry · GPT Image » / « Retry ·
  Seedream » during a retry, « Failed · Retry » with the reason on hover, « Not checked » (blue, on the raw and on its
  outfit) when a saved outfit's check could not answer.

The readers were chosen on 07/12 on 23 outfits: Qwen 23/23 on the template choice, 4/7 bad extractions caught with 5/22
false alarms; GPT-6.1 Sol 4/4 on length. No migration: the state lives in the step rows and in `workflow_runs.params` /
`outputs`. Studio's Extract outfit is unchanged.

## Files
- `src/lib/llm-models.ts` (the two readers) · new `src/lib/outfitClean/{definition,words,decide}.ts` · new
  `src/lib/recipes/outfitClean.ts` + `src/lib/recipes/index.ts`.
- `src/app/api/workflows/_lib/handlers.ts` (`runSystemFor`) · `src/lib/studio/outfitTemplateServer.ts` (`readOutfitPair`)
  · `src/lib/wardrobeCleanBatch.ts` · `src/lib/wardrobeCleanBatchServer.ts` · `src/app/api/wardrobe/clean-batch/route.ts`
  · `.../active/route.ts`.
- `src/components/library/CleanPanel.tsx`, `cleanBatch.tsx`, `cleanBatchModel.ts`, `library.css`.
- Goldens: new `scripts/outfit-clean-golden.mts` (`npm run outfit-clean:golden`); `scripts/clean-batch-golden.mts`
  (repins + section J); `scripts/raw-done-golden.mts` (P 9 repin, P 11 replaced by the OC1 panel, new P 12 the badge);
  `scripts/feed-finals-golden.mts` (`outfit-clean` in `own`).
- Docs: `docs/LIBRARY.md` (Clean outfits), `docs/CODE_MAP.md`, this page, `docs/CHANGELOG.md`, `REPORT.md`.

## Gates
`npx tsc --noEmit` 0 · `npm run lint` 0 errors · `outfit-clean:golden` 107/107 · `clean-batch:golden` 52/52 ·
`raw-done:golden` 159/159 · `handoff:golden`, `outfit:golden`, `system-runs:golden`, `describe:golden`,
`workflows:builtins-golden`, `wan:golden` green · `feed-finals-golden` 56/58 (the 2 krea2-i2i failures were there before) ·
`npm run build` clean.

## Not verified
- No real run: no paid generation was made. A real child run (the readers' answers, a retry on GPT Image), the save's
  patch on a real row and `/active` on real `outfit-clean` steps are checked only by the goldens' fakes.
- The dry run on the real account (read only): ≈ $0.0316, up to $0.0738 per photo for 2 photos of Valentine.
- The panel and the badges were not seen in a logged-in browser walk here: to check in production.
