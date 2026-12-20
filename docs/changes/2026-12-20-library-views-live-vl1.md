# VL1 · A profile's Reels and posts show the CRM's views, live (2026-12-20)

**Report (Adam):** the CRM's Trend Hub re-read the views / likes of the followed profiles' Reels and posts (505 of 589
profiles changed in 24 h) and imports new ones all day. The Lab's **All content** already showed them (order + stats from
the CRM's `/api/v1/profiles/feed`, `stored.ts feed`), but a **profile's own page** (its Reels, its posts) showed stale
views, and a new Reel could take ~24 h to appear.

**Cause (audited):** a profile's page read its order and views from the store's copy (`raw->stats`, `stored.ts library()` /
`libraryIndex` / `libraryItems`). That copy was refreshed only by the hourly mirror (≤ 10 dirty libraries a run, each
walked page by page) and the 05:00 UTC walk (which stops at the first unchanged page). With ~500 libraries marked dirty a
day, the mirror's queue never caught up.

## 1 · The page reads the CRM live (`src/lib/trending/libraryLive.ts`, `stored.ts`)
- **One call per profile:** `GET /api/v1/sync/profiles/{id}?full=1` (id = `<network>:<handle>`, the CRM's; the `/profiles`
  row's `id` when stored) answers the profile's whole library — every Reel and post as the very object of
  `/api/v1/profiles/{handle}/reels | posts` (stats and etag included). `/reels` would take one call per 100 items.
- **Kept** `LIVE_MS` = 60 s per profile and server instance (the Reels and Posts tabs share it; ≤ 100 profiles kept; a
  failed read is never kept). A page waits for it at most `LIVE_WAIT_MS` = 8 s, side by side with the store's read; past
  that, or on any failure / a 404 / an unreadable answer, the page answers **from the store alone, as before**; a late
  answer is kept for the next view.
- **The merge** (`stored.ts liveMerge` / `libraryOut`): every stored row the CRM lists takes the CRM's raw `stats` (the
  order — every Sort —, the ↗ multipliers and the tiles read them, so they are the CRM's numbers); an item the CRM lists
  that the store **does not hold at all** (the mirror's lag) is answered from the CRM's card (`crmLibraryItem`: source
  profile, the profile, its current models, the agency's URLs — copied on demand once the mirror stores it); a row the
  store holds but hides (deleted, files gone for good, another profile's collab) stays hidden; a row the CRM no longer
  lists keeps its stored stats (KP1). Media, copies, To do / Done marks: the store's, as before.
- Applies to the three reads of a profile's page: `profileReels` / `profilePosts` (the routes), `libraryIndex` (OP6 —
  the view's order and counts) and `libraryItems` (its next tiles, same kept order).
- **CRM load:** one `GET /api/v1/sync/profiles/{id}?full=1` per profile opened, at most once a minute per server instance.

**Proof:** `npm run trending:store-golden` (q) — the CRM's views order the page (R1 10 → 500 views moves up), a Reel only
the CRM holds is listed from its card, a hidden row stays hidden, an unlisted row keeps its views, the CRM down / throwing
/ slow → the store's order; the fake admin now answers `alias:raw->key` selects (additive).

## 2 · The mirror catches up (`mirror.ts` step d, `reconcile.ts readSyncLibrary` / `storeSyncLibrary`)
- **One answer per dirty library:** the hourly mirror reads `GET /api/v1/sync/profiles/{id}?full=1` first (the id from
  `/sync`'s own profile entry). Its reels get the profile's stored `models` as `profile_models` (the sync answer carries
  none; `/reels` did). `store.upsertItems` compares every item's etag with ours: an unchanged item is not written (only
  stamped when stale, as the walk does), a changed one is overwritten, a new one inserted (lazy). Highlights come from the
  same answer (Instagram; none in it → `/highlights`). A failed or unreadable answer → the page walk, exactly as before.
- **Budget:** `LIBRARIES_PER_RUN` 10 → 60, `LIBRARY_LANES` = 3 in flight; the 10-minute budget, the oldest mark first, a
  failure left dirty, the cleaning only when no writer re-marked it during the refresh — unchanged (idempotent: a second
  run on the same answer writes nothing). The run's log line says how many came from one answer and how many by pages
  (`from_sync`, `walked` in the cursor).
- Dirty marks: unchanged — `/sync`'s `library_etag` decides (`libraryDirty`).
- **CRM load:** ≤ 60 sync answers an hour instead of ≤ 10 libraries walked page by page (≥ 3 calls each).

**Proof:** `npm run trending:mirror-golden` (l) — only the sync answer asked (no `/reels` `/posts` `/highlights`), 2 new + 1
changed written, the unchanged one not, the unlisted one kept and counted, models carried, highlight stored, a second run
writes nothing; (c) and (f) repinned (the sync answer asked first; 60 a run, 3 lanes; the "no longer seen" count fixed
for parallel lanes — it was added after an await).
