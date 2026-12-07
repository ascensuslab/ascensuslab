# OP4b · Optimization wave 2, section C (second half): model specs, Trending counts, All content (2026-12-07)

Follows OP4 (PR 219). The live walk's follow-up (`audit-1207/walk-additions.md` "C · OP4") found these.

1. **Studio model specs (C1)**: `/api/models/specs` measured 6.1 s cold, 6.3 s after ten idle minutes, 0.19 s warm. The
   cause: the answer is built from two provider fetches per listed model and kept only in the instance's memory, so
   every new instance and every deploy built it again. Now the built answer goes through `unstable_cache` (6 h, the
   same for everyone: `pickerSpecs(kind)` takes no user), keyed by kind AND a fingerprint of the listed ids (a catalog
   change is a new key at once; a change to `specOf` / `normalizeSchema` needs the `picker-specs-v1` bump). Only a
   COMPLETE build is shared: more than 5 models unread (production misses 2 of 277 video, 1 of 184 image) → kept 5 min
   in that instance only, so a provider hiccup never becomes everyone's answer. Inside `unstable_cache` Next forces
   no-store on fetches (patch-fetch.js), so a shared miss costs the whole build; `catalog.ts` `fetchText` through the
   shared fetch cache (a day) helps only the model card and the readme. Local: cold 12.6 s → after a server restart
   20–30 ms.
2. **Trending list (C2)**: the Newest path counted the whole filtered `trending_items` exactly on EVERY page. The count
   now rides in the keyset cursor (`k1.[at, id, total]`, older cursors still read), so it is read once per list. The
   `media` column (≈ 370 B a row, never read by `itemOut`) left `ITEM_READ_COLS`. NOT done: page 1 of a sorted list
   from the 30 s order cache: a row removed in that window would come back on a refetch.
3. **All content (C3)**: the CRM's first page (5–10 s cold) kept 60 s per filter set and instance (only the CRM's order
   and stats; the store rows, marks and copies are read on every answer; a failed read is not kept).
4. **History**: a Realtime row's `trashed_at` moves its "in Trash" chip (another tab's Trash or restore) — audit nit.

Not changed: C5 (the 404 of `/api/trending/voices` for an account off the voice list is deliberate: "as if the route did
not exist"). Goldens: `history-ui` 103/103 (+1), `trending-store` 237/237 (+1); the rest as on main.
