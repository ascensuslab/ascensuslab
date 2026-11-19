# 2026-11-19 — Comment cleanup: history out of the code

**Ask.** Bartolic (2026-11-19): fix what slows fast agent work, including "too many history notes in code".

**Decision.** Comments describe the code as it is now. Slice codes, dates, quotes, plan/brief references and
"was / before / moved from" narration are removed; git history and `docs/changes/` keep the past. Comments that explain
WHY (security rules, invariants, provider quirks, ordering, units) stay, shortened. Comments that stated something false
were corrected (the Studio is not retired; storage hosts come from `brand.ts`; boxes live on Settings, not Costs; …).
Facts corrected in CLAUDE.md and REPORT.md (the switch's Phases 2 and 3 are done, PK1 is live).

**Scope.** 453 .ts/.tsx files under `src/`. Skipped on purpose (the workflow engine is being replaced):
`src/lib/workflows/`, `src/components/workflows/`, `src/app/api/workflows/`, `src/app/(app)/workflows/`,
`src/lib/mcp/tools/workflows.ts`, `src/components/run/`, `src/components/runs/`, `src/trigger/`. CSS files not touched.

**Proof it is comment-only.** Every changed file was parsed with the TypeScript compiler before and after and printed
without comments; the outputs are identical for all 453 files. tsc 0 · lint 0 errors · wan:golden 7/7 · build clean.

**Migration?** None.
