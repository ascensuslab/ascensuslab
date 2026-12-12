# Wave 4 · A9 — the models sync commit counts the language models it updated (2026-12-12)

**Found by:** the audit thread's read of e4e56fa..bcf60b2, finding 9 (LIKELY), reproduced here.
**Brief:** `/mnt/project-files/audit-1207/wave4-1212/brief.md` part A.9.

**What was true.** `.github/workflows/models-sync.yml`'s diff step writes `llm_changed` (language models whose record
changed), and a change there alone commits. But the commit step's `env:` never mapped it, and the subject only said
"language models +N new, −N removed". A sync that only updated language models read "+0 new, −0 removed · language
models +0 new, −0 removed".

**Fix.** The step maps `LLM_CHANGED` and adds ", N updated" after the language models' counts when N isn't 0, the same
rule as the media models' `CHANGED`. Nothing else in the workflow changed.

**Pin (red on main: 2).** `models-golden` H: the commit step's own MSG lines run in bash, their env filled from fake diff
outputs through the step's `env:` mapping. Only language models updated → "…, 5 updated"; both kinds → each count after
its own kind; nothing updated → the subject as before.

Also in this PR: `docs/changes/2026-12-11-mu2-special-values.md`, the change note PR 300 (MU2) shipped without
(finding 14).
