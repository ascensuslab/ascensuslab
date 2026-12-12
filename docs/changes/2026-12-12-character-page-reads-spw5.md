# SP-W5 2 · A character's page asks its reads on arrival (2026-12-12)

Wave 4 part B 2 (`/mnt/project-files/audit-1207/wave4-1212/brief.md`). Walk 5 found Characters › Aria slower than walk 4
(3.17 → 3.6 s, `/api/characters/made-with` 0.83–0.94 s). The database is not it: the made-with read is 5–8 ms and the
runs reads a few ms (EXPLAIN ANALYZE through the Management API, 12-12). The page's reads ran **four deep**, one after the
other (www, 12-12, three cold loads):

1. `GET /api/characters` (the list; 13 kB) — ends 1.4–2.1 s
2. then `GET /api/characters/stats?ids=…` and `GET /api/characters/made-with?id=…` (63 kB) — the page waited for the list
   to say she is the account's — ends 1.8–2.8 s
3. then the grid's runs from the browser (`workflow_runs?select=…&id=in.(…)`, useFeedRuns) — once the rows were in
4. then their batches' runs (the same read, second round) — ends 2.6–3.4 s

## What changed
- **Made with and the counts start on arrival.** `useMadeWith(cid)` (was `load === "ok" ? cid : null`): the route answers
  only the account's rows, so a character that is not the account's has none and the page shows "not found" as before.
  `useCharacterStats(ids, { early: true })` asks `GET /api/characters/stats?all=1` at once (every character of the
  account, newest first, ≤ 200) and keeps that answer for the list that follows; a list it does not cover is read by id as
  before. The Characters list page is unchanged.
- **The runs come with the rows.** A made-with page (the newest, or older than a row) also answers `runs` + `runsAsked`:
  the runs its rows name and their batches, read on the server, both rounds, the account's own (`readRowRuns`,
  `lib/characterRowsServer.ts`). The page lays them into the Feed's runs store (`noteRuns`, `useFeedRuns.ts`) before the
  rows are shown, so Made with reads none from the browser and the grid draws grouped the first time. A failed runs read →
  no `runs`: the page reads them itself, as before. The in-flight re-read (`&ids=`) carries none.
- The runs' columns and the row → info rule moved to `lib/feedRunRows.ts` (pure; the server and the store share it);
  `feedItems.ts` re-exports `runFromOf` and the types.

Nothing on screen changes. Reads only.

## Pins
`npm run characters:reads-golden` (new, 13/13; red on main: the module is not there) · `feed:ui-golden` 330/330 with two
pins REPINNED to `lib/feedRunRows.ts` (the run columns and `runFromOf` moved there).
