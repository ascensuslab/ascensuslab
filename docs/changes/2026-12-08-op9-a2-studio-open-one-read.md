# 2026-12-08 · OP9 A2 · The Studio's open in one read

**Why (walk 3, `audit-1207/walk-results-3.md`; `studio-history-chain-1207`).** After the page's script, the Studio waited
for three reads one after the other: `/api/studio/sessions` → the open session's strip page (browser → Supabase,
`workflow_runs`) → its tries' states (browser → Supabase, three reads). Each browser read paid its own CORS preflight
(50–100 ms in the test, more from Bali), the outputs read was ~460–640 ms of waiting for its first byte, and the run-id
read walked the whole account under row security (74–76 ms in the database, `rls-runid-scan-1207`). Strip and Output on
screen ~2.3–2.4 s after a click, data in ~3.0 s.

**Now (the brief's candidate (c)).** `GET /api/studio/open?studio=all&kept=<session>` answers the sessions, the open
session's first strip page and its model tries' states together, read on the server with the service role. The page
keeps the two extra pieces (`components/studio/play/openPrimed.ts`) for `useStudioRuns`' first page (by its key) and
`useTries`' first round (each id once, the rest read as before); anything later (a session switch, Show older, the
5 s poll, a try sent) reads exactly as before. A strip or states read that fails on the server leaves them out of the
answer and the page reads them itself.

**Account check (service role = no row security):** the route takes the acting account from `requireActiveUser()`
(team mode: the data owner, as `/api/studio/sessions`), and every read is scoped to it in code: `selectTries(…, account)`
and `readTryViews(…, account)` add `user_id = account` to each query. Pinned: another account's run id and row id read
nothing, and another account's generations row that carries MY run id is never read for me. `Cache-Control: no-store`.

**One query, two callers.** The strip's query and mapping moved from `useStudioRuns.ts` to `lib/studio/stripRead.ts`
(re-exported where they were); the three states reads from `useTries.ts` to `blueprints/triesView.ts readTryViews`; the
open session and its filter are `openOf` / `filterOfSession` in `lib/studio/session.ts` (useSessions' rule, used by both);
`plainTryIds` = the ids StudioPlay hands useTries (the same inline filter, moved).

**Numbers.** Database, production, the team account, warm (Management API, EXPLAIN ANALYZE): the server's run-id read
2.1 ms (index `generations_wf_run_id_idx`, scoped by `user_id`) vs 74–76 ms for the browser's under row security; the
strip read 6 ms (`workflow_runs_studio_session_idx`). Requests on the open: 1 same-origin GET in place of 1 GET + 4
browser → Supabase GETs, each with its preflight. **The click → on screen / data in walk (before 2.3–2.4 s / ~3.0 s)
is measured live after the merge** (this thread could not sign in for a walk: the admin link's key read was refused by
its guard).

**Files:** `src/app/api/studio/open/route.ts` (new), `src/lib/studio/openRead.ts` (new), `src/lib/studio/stripRead.ts`
(new, moved), `src/components/studio/play/openPrimed.ts` (new), `useSessions.ts`, `useStudioRuns.ts`,
`blueprints/useTries.ts`, `blueprints/triesView.ts`, `lib/studio/session.ts`, `StudioPlay.tsx` (one line). Golden
`npm run studio-open:golden` (30: + firstRead reads the rest at once; a failed strip read is logged; no account refused). Repins (moved source, same meaning): `tries-view-golden` (the select now in
triesView.ts), `character-swap-golden` K "Show older" (stripRead.ts, `STRIP_LIMIT`), `outfit-extraction-golden` F (stripRead.ts).

**Gates:** tsc 0 · lint 0 errors · wan:golden 7/7 · studio-open 22/22, studio-open-session 30/30, tries-view 11/11,
outfit-extraction 60/60, template-prompts, describe-generate, raw-done, draw, unified-studio green; character-swap and
character-swap-video fail the same lines as main · build clean. A fault planted (the strip's `user_id` scope removed)
fails 3 checks.

**Migration?** None (indexes used are there).
