# BG1 · Models sync green again: the voices import host on the brand gate's allowlist (2026-12-21, agency agent)

**Ask (Adam):** the daily "Models catalog sync" mails a failure again.
**Cause:** ours. CV1 (#532, 12-20) added `IMPORT_AUDIO_BASE` (the old storage host) in `src/lib/crmVoices/importPlan.ts`;
`brand:golden` allows that name only in `brand.ts`, comments and its allowlist. The run of 12-20 found new models, ran the
gates, and stopped there: nothing committed. MS2 (withdrawn models) works and is not involved.
**Decision:** allowlist that exact line, as MU1 did for the originals' hosts. The app's code does not change.
**Files:** `scripts/brand-golden.mts`.
**Gates:** `brand:golden` 39/39 (38/39 before).
**Migration?** No.
