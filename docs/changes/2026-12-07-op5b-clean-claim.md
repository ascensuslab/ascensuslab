# 2026-12-07 · OP5b · Clean outfits cannot start the same photo twice 💰

**Why (the 12-07 audit WS-4, + WS-6, WS-8, LIB-7, LIB-4's panel half; Bartolic's overnight word of 12-07 15:32Z).**
`startCleanBatch` read the account's live clean runs, skipped the busy photos, then inserted the batch: a read, then an
insert. Two launches that overlapped by the POST's own duration (two tabs, two people of the team account, a retried
request) both started — and paid — every shared photo. « Failed · Retry » took its destination from the tab's memory
(sessionStorage) and had no in-flight guard.

**What changed**
- **The claim is the database's** (`supabase/2026-12-07-op5b-clean-claim.sql`): a partial unique index
  `workflow_runs_clean_item_live_uq` on `(user_id, params->'autoClean'->>'item_id')` where `params->'autoClean'` is not
  null and `status in ('queued','running','paused')` — the non-terminal `RUN_STATUSES` (`RUN_STATUSES` minus
  `TERMINAL_RUN`, `src/lib/workflows/types.ts`). The batch's parent and children are ONE insert statement
  (`store.ts createRun`), so a refused insert leaves nothing: never a parent without its children.
- `wardrobeCleanBatch.ts launchWithClaim`: a 409 from the run store (23505 → `WorkflowStoreError` 409, unchanged code) →
  the batch id exists = this very press arrived twice → 409 `clean_started`; else the photos are read again, the taken
  ones skipped « running » and the rest launched ONCE more; nothing left or a second refusal → 409 `clean_taken`
  « These photos are already being cleaned (another tab or a teammate started them). ». Never a 500, never a loop. A
  press whose photos are ALL busy at the read answers the same 409 (was 400 « None of these photos can be cleaned now »).
- The panel sends a **batch id made in the browser** per press (kept after a failed send) as the parent's run id; a
  `clean_started` 409 for that id is read as the launch's answer. 409 → the panel's title « Already being cleaned ».
- **Retry by reference** (LIB-7): « Failed · Retry » posts `{ retry_of: <failed run id>, batch_id }`; the server reads
  that run on the account (`retryPlanOf`: a failed / cancelled / save-exhausted child → its own photo and destination;
  otherwise 409 / 404) and launches it through the same claim. The tab's sessionStorage copy is gone; a second press
  while one is on its way is ignored. (OC1: the engine and template are the recipe's, so the destination is what a
  Retry has to reuse.)
- **WS-6**: the save's claim (tries + 1, lease) is now its FIRST write; the targets are read after it and written under
  the lease; an unreadable stamp has its tries used up once; the catch-up orders by `tries` (nulls first), then
  `finished_at` (PostgREST JSON-path order checked read-only on production).
- **WS-8**: the display variants warmed are the filed Library copies' (what the Library opens), awaited after the save is
  recorded (was: the Studio output's, a floating promise).
- **LIB-4 (panel half)**: the 4 s poll keeps the same `active` object when the answer did not change (no page re-render
  for nothing), does not poll in a hidden tab, and polls once when the tab comes back.

**How long can a stuck live run block its photo?** Until it ends: done, failed or cancelled (History's Cancel). Nothing
fails a run by age — the minute tick's stuck net (`stuck.ts`, 10 min past its wake) wakes it again, it does not end it.
A paused clean run (only `stop_after` pauses a run; Clean never sets it) also holds its photo until continued or cancelled.

**Order of the rollout:** this code first (it answers a 409 whether or not the index exists), then the index
(`create index concurrently`, `lock_timeout 3s`, `indisvalid` checked) — the APPLIED line below once done.

**Read before the index (production, read-only, 12-07 ~16:10Z):** 0 pairs of live runs holding the same photo; 18 clean
runs in all (14 done, 4 failed), 0 live.

**Proof**
- `clean-batch:golden` 59/59 (+10 K checks): the body's `batch_id` / `retry_of`; `launchWithClaim` against a fake store
  that enforces the index and the primary key (two tabs → re-planned, 200, the taken photo skipped; the same press twice
  → 409 `clean_started`, nothing re-launched; all taken → 409 `clean_taken`, one insert; two refusals at most; other
  answers passed through); `retryPlanOf`; the wiring; WS-6 / WS-8 order; the SQL file. G repinned (the release goes
  through `underLease`). `raw-done:golden` 161/161, P 9 / P 11 repinned (the poll's visible-tab wait + same object; the
  launch's batch id; Retry by reference, no sessionStorage).
- **The 23505 path on the real Postgres** (production, a TEMP table in one Management API session — nothing of the
  database touched): the same index on a copy of the columns; a live `p1` + a done `p2` + a parent; then a batch
  `[parent, p3, p1]` → `ERROR 23505 duplicate key value violates unique constraint` and none of the three rows inserted;
  a new live run of `p2` (its earlier run done), `p1` on another account and a second parent → accepted.
- **Not provable without a paid call:** a real double press on a real photo. No Clean press tonight.

**Migration?** `supabase/2026-12-07-op5b-clean-claim.sql` (an index; no row changed).
- **The catch-up's new order on production's REST** (12-07 16:3xZ, read-only, service key, the exact select of
  `catchUpCleanSaves` with `limit 1`): HTTP 200, no error (0 rows due) — PostgREST takes `order=params->autoClean->tries.asc.nullsfirst`.

**Known edge (not reachable today):** the index counts `paused` as live, while the panel shows a paused Clean run as
failed with Retry; that Retry would answer "Already being cleaned" until the run is cancelled. A Clean body never sets
`stopAfter`, so a Clean run is never paused today.
