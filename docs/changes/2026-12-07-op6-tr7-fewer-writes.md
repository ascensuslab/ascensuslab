# OP6 · TR-7: the Trending walks write less (2026-12-07)

Overnight brief (audit thread, 12-07), item TR-7 for the Trending thread. Nothing about WHAT is stored changes.

## Why
`trending_items` (≈ 201 k rows, 577 MB) on the 1 GB Micro database: in the 24 h before this change **151,119 rows had
their `seen_at` re-stamped** (pg_stat: 6.36 M updates since the stats reset). The daily walk reads ≥ 1 page of each
of ≈ 490 profiles × 2 libraries and rewrote every unchanged row it read just to stamp `seen_at` — a whole heap tuple,
dead rows and WAL for a value read only by two log counts (`unseen_kept`). Changed rows were written one UPDATE per row
(TO1b: 136,972 updates = 135 min).

## What changed (`src/lib/trending/store.ts`, `reconcile.ts`)
- `upsertItems(…, { seen: "stale" })`: an unchanged row is re-stamped only when its `seen_at` is ≥ 7 days old
  (`SEEN_RESTAMP_MS`), or it is hidden (`deleted_at` — the read clears it), or it takes a `profile_handle`. The walk's
  incremental library reads and incremental trends read pass "stale". The default stays "always": a read to the end
  (a full walk, the mirror's library refresh) and the webhook stamp as before, so a full walk's "no longer seen" count
  against its start is exact. `ITEM_STATE_COLS` now reads `seen_at`.
- A forced update (the mirror's refetch; a library read's new etag = the agency's current version, `libraryCurrent`)
  is written 100 rows a call as `upsert(rows, { onConflict: "id" })`, grouped by column set (a KP1 row without `raw`
  goes in its own call: supabase-js writes a missing key as null). The rows were just read, so each conflicts and
  updates exactly the columns the per-row UPDATE set. Checked on the live schema: the NOT NULL columns without a
  default (id, type, network, source, agency_created_at, agency_updated_at) are in every row; no trigger on the table.
  A webhook's (unforced) newer version stays one conditional UPDATE (`agency_updated_at <= mine`).
- Not done: step 5's two exact counts per profile as one grouped query (needs an RPC = SQL; small next to the above).

## Proof
`trending-store-golden` 237 → 251: seenWrites cases; the walk's re-read of a row stamped 2 days ago writes nothing;
always mode stamps; 8 days → re-stamped; a hidden row is cleared; 105 forced rows → 2 calls, and the table equals the
one-at-a-time result row for row; an unforced update stays conditional. `trending-mirror-golden` 102/102 unchanged.
Expected: the daily walk's seen-only rewrites ≈ 150 k → ≈ 1/7 of them; measure `seen_at > now() - 1 day` after the
next 05:00Z walk.
