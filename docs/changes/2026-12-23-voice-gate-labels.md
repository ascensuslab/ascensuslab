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
