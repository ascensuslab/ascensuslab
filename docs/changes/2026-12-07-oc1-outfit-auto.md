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

# OC2 — GPT Image first for micro bottoms, no length check, nothing lost (2026-12-07, Adam)

## Why
A real run on 10 photos: 6 saved, 4 refused — and 3 of those 4 had a good first try that the check refused wrongly.
The length judge (GPT-6.1 Sol) called "longer" 6 micro bottoms out of 7, so almost every micro went to GPT Image anyway,
after a wasted Seedream try (the tests of 07/12 had already shown Seedream lengthening micro bottoms 16 times out of 16).
Adam: select raws → the best result directly, no wasted generations, nothing lost.

## The new rules (`outfit-clean` v2)
1. `read` unchanged (Qwen, CHOOSE): the view → the template, the bottom → micro (micro shorts, micro skirt, mini dress).
2. `first`: a micro bottom → GPT Image 2.6 Sunburst Edit (medium, 1024x1536, moderation low, png); anything else,
   swimwear included → Seedream 5.5 Edit (1776*2368, png). The same template text for both.
3. `check1` unchanged (Qwen, CHECK v2). **No length check**: the `length1` / `length2` steps, the LENGTH prompt and schema
   and `MODELS.outfitLengthReader` are gone.
4. `plan`: the check lists an issue, or the first try made no picture → ONE retry on the SAME engine; else none.
5. `verdict`: a passing try (the retry if it ran and passed, else the first if it passed). Both tries made a picture and
   both failed the check → the one with FEWER listed issues (a tie → the first), `clean.review: true` +
   `clean.review_reason`, saved to Clean like a passing one (raw → Done). One picture only, failing → kept the same way.
   No picture at all → the run fails (the raw stays in Raw, « Failed · Retry »). A check call that errors → accepted,
   `checked: false`. The outputs carry exactly ONE picture url. `clean` also gains `kept` (1 | 2).
6. Compatibility: a v1 run still reads in `/active` and the save (same step keys; no `review` in its verdict). A v1 run
   resumed by the new recipe (its snapshot has the length steps and v1's plan ports) makes its tries on Seedream, as v1
   did; the length steps it never calls end skipped. `/active` reads each `first` row's sent model (`inputs->>model`), so
   the badge names the engine really running, v1 or v2.
7. `/active` adds `review` / `review_reason`; the badge « To check » (the « Not checked » badge's look) shows on the raw
   (Done) and on its Clean outfit, the reason on hover.
8. The panel: « Seedream 5.5 Edit · GPT Image 2.6 for micro shorts, micro skirts and mini dresses »; « ≈ $u per photo, up
   to $max with a retry ». The outline still prices `first` on Seedream and `retry` on GPT Image (both engines in the
   estimate); `cleanPriceOf` counts a try at the DEARER of the two: ≈ = reader + one try + check; up to = reader + two
   tries + two checks. On the price list: reader $0.000655, check $0.000841, Seedream $0.0344, GPT medium 1024×1536
   $0.122528 → ≈ $0.124, up to $0.247 per photo. On a key's quote the dearer engine is whichever quotes higher.
   OC2b: GPT Image 2.6 is billed by tokens; its price-list rows (« Medium · 1024×1536 » $0.122528) are the provider's
   pre-run RESERVATION CEILINGS (the catalog's own explanation), and the bill settles down to the tokens used: $0.0244
   and $0.0376 on real runs (Seedream $0.0301). The step was already priced with quality medium and 1024x1536 (not the
   cause). The quote on the key is the real price, but it was asked on `{ size, quality, moderation, output_format }`
   only — no input photo, no prompt (≈ $0.012, under the bill). Now each maker's `budget` = makerFields of the recipe
   (the photo `$inputs.photo` as its one picture, the « Front + back » prompt, the size, the fixed settings), so the
   quote is asked on the body actually sent. The price list (no key, or no quote) still shows the ceiling.
9. The member cap (402) counts each photo's worst case = the panel's « up to » × photos (OC2b: `cleanCapOf`, through
   `RunStartMeta.capUsdOf` — server callers only; every other run still counts the estimate's usd). Before, it counted
   the estimate = reader + one Seedream try + one GPT try + two checks.

## Files
`src/lib/outfitClean/{definition,decide,words}.ts`, `src/lib/recipes/outfitClean.ts`, `src/lib/llm-models.ts`,
`src/lib/wardrobeCleanBatch.ts`, `src/lib/wardrobeCleanBatchServer.ts`, `src/components/library/{cleanBatch.tsx,
cleanBatchModel.ts,CleanPanel.tsx}`; goldens `outfit-clean` (rewritten for every branch), `clean-batch` (J repins; H can
be skipped with `CLEAN_GOLDEN_OFFLINE=1`), `raw-done` (P 11, P 12).

## Not verified
No real run (no paid generation): GPT Image as a first try, the review keep and « To check » on real rows are checked by
the goldens' fakes only. No logged-in walk of the panel and the badge.
