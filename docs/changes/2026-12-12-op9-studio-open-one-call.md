# 2026-12-12 · OP9 (i) · The Studio's open in one database call (studio_open)

**What.** GET /api/studio/open (src/lib/studio/openRead.ts) reads three times, one step after the other:
1. the Studio's sessions (workflow_presets);
2. the open session's first strip page (workflow_runs, 40 newest);
3. the states of its model tries (workflow_runs + generations, two reads side by side since OP9 iii).

On www the three steps took 39–76, 42–74 and 89–182 ms of server time, at under 5 ms of database time each. The time is
the round trips.

A new read-only SQL function, `public.studio_open(p_account, p_scope, p_kept)` (supabase/2026-12-12-op9-studio-open.sql),
answers the ROWS of all three in one call, with the same columns, filters, order and limits as the REST reads:
- `sessions`: the Studio's sessions, oldest first;
- `open`: the session the function read the strip for (the kept one when listed, else the newest), as {id, earlier, cleared};
- `strip`: that session's first strip page;
- `runs` and `gens`: the rows the states read for every strip id.

The shaping stays in TypeScript, in pure functions that both ways now share:
- `sessionsOfRows` (sessions.ts; it folds the first sessions as US1 does);
- `stripPageOfRows` (stripRead.ts; `selectTries` uses it too);
- `tryViewsOfRows` (triesView.ts; the rows narrowed to the ids, then `tryViewsOf`);
- `openRestOfRows` (openRead.ts: the strip, `out` applied, `plainTryIds`, the views).

**Who chooses the open session.** The TypeScript side, by its own rules (`openOf` over the folded sessions), as before.
The function's rows are used only when its open session has the same filter as ours (`sameOpen`): the same id, the same
`earlier` and `cleared`, and no merged ids. Otherwise the strip and the states are read as before, and only the sessions
come from the call. That happens for a folded first session in the "all" scope: merged ids, or a kept id that was
folded in. With no session yet, `listSessions` runs as before, because it makes the first one (a write the function does
not do).

**The fallback** (pinned; the same rules as shell_seed's after #365 and #368). `readOpenOne` gives null, and the open
reads as before, when:
- the function is missing (PGRST202 or 42883: before the apply). It is then not asked again for 60 s per server instance;
- there is no answer in 1.5 s (OPEN_FN_MS). It is then not asked again for 60 s either, so a slow database costs the
  deadline at most once a minute per instance;
- the call errors (asked again on the next open);
- the answer has another shape.

Each kind is logged once per process. A call that fails after the deadline is caught where it is made.

**Server-Timing** gains `one` (the call), timed only when the function is asked: `gate, one, sessions, strip, states`.
After the apply a walk sees `gate` and `one` only.

**The SQL** (the shape the audit asked for):
- the FOR DANIEL TO REVIEW AND RUN header;
- CREATE OR REPLACE, LANGUAGE sql, STABLE, SECURITY INVOKER, `SET search_path = public, pg_temp`;
- EXECUTE revoked from public, anon and authenticated, and granted to service_role only;
- no write of any kind.

EXPLAIN ANALYZE on prod, read only (the biggest account, the "all" scope, no kept id): 7.3 ms planning, 6.7 ms execution.
The uuid and text arrays are cast (`::uuid[]`, `::text[]`), so `= any(...)` uses the indexes and never casts a column.

**Pins.**
- `studio-open-one` (new, 73): `scripts/lib/fakePostgrest.mts` (new, shared) answers both ways from the same tables. The
  REST reads are answered by their real filters, and rpc/studio_open by a JS copy of the SQL, whose clauses are pinned
  against the file. The cases:
  - 3 scopes × 8 kept values (none, every session, an unknown id). The views are equal both ways, with one request instead
    of three or more, on the fast path in every case but the two folded ones;
  - the answers themselves (39 tries from a 40-row page, the swap first);
  - no session → the insert, both ways;
  - every fallback kind, the back-off after a hang, a late error with no unhandled rejection, and the timings.

  24 planted faults: 23 red. The green one removes the "no ids → {}" shortcut in `tryViewsOfRows`, which gives the same
  answer.
- `studio-open` 80: its fake answers rpc with PGRST202, so it still pins the reads.

**Prod parity, read only** (`npx tsx scripts/studio-open-parity.mts`, Management API, read_only). The script loads every
account with Studio sessions from prod. Today's way runs the real `readStudioOpen` over the fake PostgREST, on those rows.
The one-call way runs `readStudioOpen` with rpc answered by the function's BODY run inline on prod. The two are compared
for every scope and every kept id. Result: 1 account, 15 sessions, 1,389 Studio runs, 51/51 cases equal, all on the
one-call path, 32 of them with states.

The read-only role cannot EXECUTE these functions (EXECUTE is service_role's only, on purpose: 42501), so both parity
scripts now always run the body inline. When the function is applied, they check that its stored body (`prosrc`) equals
the file's, and fail if not. That was found on shell_seed's apply.

**Also in this PR:** shell_seed's APPLIED line (2026-12-12 17:05:50Z, on Bartolic's card tap 17:05:29Z; the checks after
it are in the line).

**Order after the clear** (as for shell_seed): merge, so the code runs on the fallback; a card to Bartolic for the apply;
confirm the daily backup; apply; the privileges check; the parity script on prod; the APPLIED line; the www
Server-Timing of /api/studio/open, before and after.
