# OP4 · Optimization wave 2, section C: the database and what pages read (2026-12-07)

Wave 2 of the 12-07 audit (report https://claude.ai/artifact/TC5ZmmfLjd9ULuJPDTFWWe; brief `audit-1207/wave2-brief.md`).
Daniel's word on the wave-2 card, 13:25Z: "Start, merge each as it passes" — code goes live once the checks and a
logged-in walk pass; SQL waits for his "apply".

## The finding that decided the shape

On production (Management API EXPLAIN, 12-07), a browser read under row security cannot use the JSON indexes of
`generations`: the policy (`user_id = auth.uid()`) runs first and the or()'s JSON tests (`params->'characterIds' @>`,
`params->'run'->>'characterId'`) are not leakproof, so Postgres walks every row of the account and opens each row's
`params`. Same filter, same account, biggest character (1 417 rows):

| read | browser (authenticated) | server (service role + `user_id`) |
| --- | --- | --- |
| one card's count | 181–201 ms, 48 k buffers | 36 ms (BitmapOr of the three indexes) |
| its newest row | (same scan) | 0.3 ms |

These were the database's 4th and 6th heaviest statements since 10-29: the card counts (5 647 calls × 1 174 ms) and the
character page's grid pages (939 × 1 381 ms).

## What changed

1. **Characters cards: one request for every character** — `GET /api/characters/stats?ids=…` (60 a request) →
   `src/lib/characterRowsServer.ts` `readCharacterStats`: per character the same match (`characterRowsFilter` +
   `NOT_AUDIO`, now exported from `src/lib/characterRows.ts`), scoped to the account, 4 at a time on the server.
   `useCharacterStats` asks it. Search's character counts (`src/lib/search/server.ts`) use the same function; its
   private copies of the filter and of the count are gone.
2. **The character page's grid reads on the server** — `GET /api/characters/made-with?id=` (first page, 200),
   `&at=&atId=` (the next older page, the Feed's `olderThanFilter` cursor, validated), `&ids=` (the 15 s in-flight
   re-read, ≤ 40). Same columns (`ROW_COLUMNS`), same order (created_at, then id), same paging rules;
   `useMadeWith` keeps its merge and cadence.
3. **History: live updates without re-reading everything** (finding PF-5, `historyLive.ts`). Before: every
   generations or workflow_runs change of the account, and the 10 s poll during a run, re-read all five sources
   (≥ 7 requests: 60 runs + children + outputs, 120 bar rows, 40 old batches + their rows, the characters, the Trash
   ids). Now: a generations row History already holds is laid over its copy (no read; an archived one leaves); anything
   else starts a LIVE re-read — the runs + the bar rows only (the old batches too while one runs), and only the runs
   still moving or changed since the last read get their children and outputs read again. The full read stays on the
   mount and on « Show older ».

## Measured (logged-in walk, local dev on the production database, 1440 light)

| page | before | after |
| --- | --- | --- |
| /characters | 6 browser count reads, 0.90–1.05 s each (4 in parallel) | 1 request, 433 ms (incl. dev-server auth) |
| /characters/[id] | grid page 1 483 ms + 6 count reads 0.68–0.80 s | grid page 1 047 ms (uncompressed in dev) + 1 stats request |
| /history (mount) | 11 requests | 11 requests (unchanged on purpose); during a run: patches instead of 7+ requests a burst |

0 console errors at 1440 light, 1440 dark and 390 on all three pages, before and after.

## Measured and NOT changed

- **WS-3** (`/clean-batch/active` reads 7 days of runs): 720 runs in 7 days on the busiest account, 14 of them clean;
  the read is 4 ms on production (index `workflow_runs_user_idx`). Nothing to do at this size.
- `select("*")` on workflow_runs in `lib/workflows/rows.ts` / `tick.ts`: the engine's own reads (they need the
  definition); left for a later, engine-side slice.

## SQL for Daniel (NOT applied): `supabase/perf-op4-2026-12-07.sql`

Written from production's own catalog: 13 `auth_rls_initplan` policies → `(select auth.uid())`; EXECUTE revoked from
the API roles on the three SECURITY DEFINER trigger functions; Realtime stops publishing `workflows` and `reviews`
(no listener anywhere in src/); the two duplicate `params->workflow->>runId` indexes on generations dropped
(`generations_wf_run_id_idx`, the one used 7 625 times, stays). Applied only on his "apply", after a backup check.
