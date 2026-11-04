# 2026-11-04 · LT1 — Saved and History open fast; "Trending" reads "Trending Hub" (Fable — BACKEND; one Opus agent)

**Claim (2026-11-04 ~13:50Z, in flight).** `src/lib/saved/{store,model}.ts`, `src/app/api/saved/items/route.ts`, `src/components/saved/{useSaved.ts,
SavedPage.tsx,saved.css}`, `src/components/history/{useHistoryRuns.ts,historyModel.ts}`, `src/lib/search/server.ts`, `supabase/phase-bx-load-time.sql`
(new), the shell / palette / trending copy that names the Trending page, `scripts/saved-golden.mts` + the history / search / shell / trending UI goldens,
`docs/SAVED.md`. Untouched: `src/lib/trending/stored.ts itemOut`, the Studio files, the MCP (92 tools), the mirror.

**Ask.** Daniel, 2026-11-04: "when I go to saved, and when I go to history, it takes a lot of time to load … it should be instant" → "go"; "rename the
trending to 'Trending Hub'".

**Measured (production, the walk account: 1 605 saved items, 3 717 generations, 206 runs).** `GET /api/saved/items` 1.9–4.1 s / 2 395 KB for 1 000
entries (`item.media` 1 621 KB; 16 sequential chunk reads; the limit applied after loading all). History's runs list 1.0 s / 1 002 KB (`items` 961 KB,
only its count is read); the WF gens lookup 3.2 s cold — under RLS the planner walked all the user's rows through `generations_live_idx` and filtered
the JSON path row by row (the partial expression index's statistics did not apply to the whole-table estimate: 1 115 rows guessed, 35 real).

**Decision.** (1) Database, done by Fable 2026-11-04 ~13:40Z: `analyze` + a FULL expression index `generations_wf_run_id_full_idx` on
`params->'workflow'->>'runId'` (concurrently, 1.4 s) → the planner estimates 66 and uses the expression index: 28–44 ms cold. No hook change.
(2) Saved: lean media entries (`kind, url, poster_url, w, h`), parallel chunk reads, pages of 120 with `offset` / `has_more`, the page loads more on
scroll. (3) History: `items` → the PostgREST computed field `item_count(workflow_runs)` (phase-bx). (4) "Trending Hub" as the page's name everywhere a
user reads it; routes, ids and docs unchanged.

**Migration.** `supabase/phase-bx-load-time.sql` — records the index, adds `item_count(workflow_runs)`; applied by Fable before the deploy.

_Files, gates, the walk and the re-measurement: filled when the slice lands._
