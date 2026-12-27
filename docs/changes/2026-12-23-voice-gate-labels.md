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
