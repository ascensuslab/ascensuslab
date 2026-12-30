# VG1 · Models sync green again: the voice check no longer names a voice (2026-12-23, agency agent)

**Trigger (failure mail, no request from Adam):** the daily "Models catalog sync" failed again (run 51331562795).
**Cause:** the provider replaced the ElevenLabs v3 voices (21 → 19, the first is now Alicia). `models:golden` expected the
first one to be called Bella. The app reads the new list correctly; only the check was tied to the old one.
**Decision:** the check compares with the saved schema: a select, the same voices in the same order, and every label (not
only the first) the schema's name for that voice, never its raw id. The app's code does not change.
**Files:** `scripts/models-golden.mts`.
**Gates:** `models:golden` 189/189 on the committed fixtures and on the live lists of 12-23 (188/189 before); the sync's
other gates and tsc green on the live lists. With the label lookup broken on purpose, the check goes red.
**Migration?** No.

## 2026-12-27 · The pricing list is slow: 90 s to read it

**Trigger (failure mail, no request from Adam):** the sync failed on 12-25, 12-26 and 12-27, before any gate ran.
**Cause:** the provider's public pricing list now takes about 26 s to answer (HTTP 200, 1.5 MB); the sync gave up at 20 s.
The daily price task reads the same list and gave up at 30 s: almost no margin.
**Decision:** both wait up to 90 s for that list. Every other call keeps its timeout.
**Files:** `scripts/models-catalog-sync.mts`, `src/trigger/modelPrices.ts`.
**Gates:** `models:sync` and `llm:sync` run for real on 12-27 (exit 0); on those fresh lists, tsc and the sync's ten gates
green (`models:golden` 189/189). `models:golden` green again on the committed fixtures. The price task itself was not run.
**Migration?** No.

## 2026-12-30 · The pricing list changed shape: a base price + one row per option

**Trigger (failure mail, no request from Adam):** the sync failed again on 12-29 and 12-30, now on three price gates.
**Cause:** the provider's list used to give one row per combination of options ("2K + Web Search enabled"). For most models it
now gives the default settings' row, then one row per single changed option, with new names ("720p", "resolution 2k"), a fixed
fee and add-ons on rows of their own. A run that changes two options matched no row: the app's list estimate fell to the
cheapest one (Nano Banana 2, 2K + web search: $0.028 instead of $0.0469). The exact quote on the key was never affected.
**Decision:**
- Several options changed: their rows are put together, always marked estimated. A price per second is scaled by each
  option; any other price is added up. Replayed on the 299 old combination rows that allow it (56 models): 213 within
  1 %, 265 within 10 %, 3.8 % off on average. Worst: a video clip on Nano Banana 3 at high resolution (71 % low).
- The fixed fee (66 models) is added once a run. Fee and add-on rows are no longer tiers (a "from" price could read them);
  the add-ons are listed in the explanation.
- A size grouped under another ("(+1 more)") reads that row when the list names it.
- Rows that match exactly, and records in the old shape, are priced as before.
- The gates find a tier by its settings, never by its name; `models:golden` pins both shapes in a fixture and checks that
  every tier of the day's list answers its own settings.
**Left as is (the list's own limits; the exact quote covers them):** the edit versions of GPT Image 2, 2.5 and 2.6 now have a
single sample price (medium, 1024×1024), so another quality or size shows that figure as an estimate. The BytePlus upscaler
now has a price per resolution and frame rate: 1080p at 31–60 fps is $0.01377/s, up to 30 fps $0.00689/s; with no frame rate
asked, the estimate reads the first (31–60 fps).
**Files:** `src/lib/models/{types,pricingList,validate,quote}.ts`, `scripts/{models,quote,workflows-nodes,workflows-builtins}-golden.mts`,
`scripts/fixtures/models/price-shapes.json`.
**Gates:** tsc and the sync's ten gates green on the committed lists and on the lists synced on 12-30.
**Migration?** No.
