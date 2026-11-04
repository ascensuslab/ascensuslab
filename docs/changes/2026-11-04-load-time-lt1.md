# 2026-11-04 · LT1 — Saved and History open fast; "Trending" reads "Trending Hub" (Fable — BACKEND; one Opus agent)

**Claim (2026-11-04 11:05Z, in flight).** `src/lib/saved/{store,model}.ts`, `src/app/api/saved/items/route.ts`, `src/components/saved/{useSaved.ts,
SavedPage.tsx,saved.css}`, `src/components/history/{useHistoryRuns.ts,historyModel.ts}`, `src/lib/search/server.ts`, `supabase/phase-bx-load-time.sql`
(new), the shell / palette / trending copy that names the Trending page, `scripts/saved-golden.mts` + the history / search / shell / trending UI goldens,
`docs/SAVED.md`. Untouched: `src/lib/trending/stored.ts itemOut`, the Studio files, the MCP (92 tools), the mirror.

**Ask.** Daniel, 2026-11-04: "when I go to saved, and when I go to history, it takes a lot of time to load … it should be instant" → "go"; "rename the
trending to 'Trending Hub'".

**Measured (production, the walk account: 1 605 saved items, 3 717 generations, 206 runs).** `GET /api/saved/items` 1.9–4.1 s / 2 395 KB for 1 000
entries (`item.media` 1 621 KB; 16 sequential chunk reads; the limit applied after loading all). History's runs list 1.0 s / 1 002 KB (`items` 961 KB,
only its count is read); the WF gens lookup 3.2 s cold — under RLS the planner walked all the user's rows through `generations_live_idx` and filtered
the JSON path row by row (the partial expression index's statistics did not apply to the whole-table estimate: 1 115 rows guessed, 35 real).

**Decision.** (1) Database, done by Fable 2026-11-04 ≈ 10:55Z: `analyze` + a FULL expression index `generations_wf_run_id_full_idx` on
`params->'workflow'->>'runId'` (concurrently, 1.4 s) → the planner estimates 66 and uses the expression index: 28–44 ms cold. No hook change.
(2) Saved: lean media entries (`kind, url, poster_url, w, h`), parallel chunk reads, pages of 120 with `offset` / `has_more`, the page loads more on
scroll. (3) History: `items` → the PostgREST computed field `item_count(workflow_runs)` (phase-bx). (4) "Trending Hub" as the page's name everywhere a
user reads it; routes, ids and docs unchanged.

**Migration.** `supabase/phase-bx-load-time.sql` — records the index, adds `item_count(workflow_runs)`; applied by Fable before the deploy.

**Files (the Opus agent's diff — `opus5-changes/2026-11-04-load-time/patch.diff`, reasons in its NOTES.md).**
- Saved: `src/lib/saved/model.ts` (`LIST_PAGE` 120, `readListQuery` `offset`; `windowedList` · `savedOrder` · `savedOutputOrder`
  — the "saved" order from the pointers, before any item is read; `leanMedia`; `appendSavedPage`; the "saved" sort's one
  comparison shared), `src/lib/saved/store.ts` (`listSaved` = a page: the cheap read takes the window from the pointers and
  reads only its items / rows, every other sort / filter loads all as before then cuts; the answer gains `offset · limit ·
  has_more · entry_total · output_total`; `items` / `ownRows` read their chunks at once, ≤ 10 in flight),
  `src/app/api/saved/items/route.ts` (passes `offset`), `src/components/saved/useSaved.ts` (`readSavedList` takes a page),
  `src/components/saved/SavedPage.tsx` (pages of 120; the sentinel + IntersectionObserver in the scroller, 800 px ahead; a
  filter / a sort / Select all load the rest first; a write's re-read keeps the loaded window ≤ 1 000; the count reads the
  whole set's while pages are missing), `src/components/saved/saved.css` (`.svd-more`), `docs/SAVED.md`.
- History: `supabase/phase-bx-load-time.sql` (NEW — records `generations_wf_run_id_full_idx` + `analyze`; adds the computed
  field `item_count(workflow_runs)`), `src/components/history/useHistoryRuns.ts` (`items` → `item_count`),
  `src/components/history/historyModel.ts` (`WfRunLite.itemCount`), `src/lib/search/server.ts` (the same swap — its runs no
  longer pull the arrays either).
- "Trending Hub": `src/components/shell/dest.ts` (the strip's tab), `src/components/shell/PhoneStrip.tsx` (the phone's Feed ·
  Trending Hub · Saved switch + its accessible name), `src/components/trending/trendingModel.ts` (the header's first segment
  + its group's name; the lightbox's "On Trending Hub" line), `src/components/lightbox/lightboxModel.ts` (the lightbox's
  "Trending Hub · 9:16 · 3 / 40" meta + its fallback line), `src/lib/search/model.ts` (the ⌘K group), `src/lib/saved/model.ts`
  (the empty words, Delete's words). Left as they are (NOTES lists each): the Studio files (forbidden here), the Run
  popover's source tab, the Costs page's Trend Hub box, the stored run notes ("Copied from Trending" / "Recreated from
  Trending" — data the code matches), `SAVED_ERR` (the MCP reads it), routes / ids / CSS / docs / the MCP's texts.
- Goldens: `scripts/saved-golden.mts` (section (n) LT1 +14; repins (h) `offset`, (i) + (l) the words),
  `scripts/history-ui-golden.mts` (fixtures `itemCount`; LT +2), `scripts/search-golden.mts` (the fake answers the computed
  field as PostgREST would; LT1 +2), `scripts/shell-ui-golden.mts` (4 repins: the word), `scripts/trending-ui-golden.mts`
  (2 repins + LT1 +1), `scripts/media-ui-golden.mts` (2 repins: the lightbox's two words).

**Gates (the agent, 2026-11-04).** tsc 0 · lint 0 errors (27 warnings, all pre-existing, none in a touched file) ·
saved:golden 203/203 · history:ui-golden 92/92 · search:golden 69/69 · shell:golden 114/114 · trending:ui-golden 276/276 ·
trending:copy-golden 94/94 · mcp:golden 127 (unchanged) · mcp:saved-golden 74/74 (list_saved takes the cheap read now — same
answers) · media:ui-golden 73/73 · studio:ui 343 · feed:ui 286 · brand 52 · wan:golden 7/7. hub:golden 103/104 — the one
miss is pre-existing at HEAD (it pins phase-bw's first two header lines; the file gained its APPLIED line since).

_Fable: the migration on production, `npm run build`, the walk (Saved 1440 light + dark + 390 with the scroll-load, History
1440 + 390, the strip word) and the re-measurement (`/api/saved/items` ≤ 150 KB / ≤ 400 ms; the runs list ≤ 60 KB) — to fill._

**Fable's review, gates and the landing (2026-11-04 12:01Z).** The agent's six "code won" points accepted (lean media keeps `width`/`height`/
`duration_seconds`/`bytes` — the page reads them; `readSavedList`; filters and sorts stay client-side, the rest loads first). Decisions on its
questions: **the page is 60, not 120** (Fable's glue edit: `LIST_PAGE = 60` + the saved golden's (n) pins — a first page ≈ 145 KB raw); the
Studio's source tabs keep the word "Trending" (a tuple of keys the Studio's logic matches — the features session can relabel with a display
map; the Costs box's "Trend Hub" is the agency product's name, kept); the desktop header "Trending Hub · Profiles · Account types" kept;
`withCopies`'s sequential chunks = a follow-up (`docs/TO_IMPLEMENT.md`). The stale `hub:golden` pin on phase-bw's header (the APPLIED lines)
repinned (Fable's glue edit). **phase-bx APPLIED ≈ 11:40Z** (the 01:18Z backup confirmed; the index a no-op — created ≈ 10:55Z; `item_count`
present and granted; verified through PostgREST as a user: the runs list **22 KB, was 1 002 KB**). tsc 0 · lint 0 · saved 203/203 · history
92/92 · search 69/69 · shell 114/114 · trending:ui 276/276 · trending:copy 94/94 · media:ui 73/73 · hub 104/104 · mcp 127 · wan 7/7 · `npm run
build` clean · walk 12/12 (`design/showcase/lt1-walk.mjs`, untracked — Saved 1440 light + dark + 390: 60 tiles, then 180 / 120 after a scroll;
History renders; the strip says "Trending Hub" and does not overflow at 390; 0 console errors; shots in `design/showcase/out/lt1/`).
**LIVE = ad58e9b** (run 41825709691 green 12:03Z, etag flipped, check 7/7). **Re-measured on production (the walk account):** `/api/saved/items` 1.0 s first / 0.4 s warm, 116 KB (was 1.9–4.1 s / 2 395 KB); `?offset=60` 0.5 s / 145 KB; History's runs list 0.24 s / 22 KB (was 1.0 s / 1 002 KB); the run lookup ~30 ms (was 3.2 s cold).
