# OL2 · All generations › By original: its reads side by side, and no "Gone from Trending" while they run (2026-12-14)

**Why.** After OL1 (PR 455), the helper's load on www (f1e2605d, 3 loads, `b-results/originals-lookup-after.md`):
- the view made 3 GET /api/originals in a row (200 + 200 + 165 ids), each 0.95–1.25 s; the lookup ended 3.5–4.2 s after
  the press (each GET started 3–5 ms after the one before ended);
- the tiles drew at 0.86–1.36 s, before the first answer, and every one said **Gone from Trending** with no picture until
  the last answer (OriginalTile with no item → COPY.gone);
- each GET was up to 4 database rounds in a row after the gate: the ids as sent (the store's `getMany`, 2 reads of 100
  in a row — none found for a stored id), the not-found ids' candidates (1 round), then their items (2 reads in a row).

**The view** (`components/originals/readItems.ts`, pure; OriginalsView uses it).
- `readItems`: the pages of ITEMS_PAGE (200, the route's MAX_IDS) go out side by side, ITEMS_LANES (4) at a time. The
  answers are merged in PAGE order, each page's items in its answer's order: the same Map, in the same order, as the
  old loop built. A failed page (not ok, no JSON, or a rejected request): its ids are left out, and the first failed
  page's error (by place) is the toast's detail, as the old loop threw it. The other pages' items are kept (the old loop
  threw them away, and every tile then said Gone).
- `originalShownOf(read, id)`: "reading" until an answer that asked for the id is in, then the item, or "gone" for an id
  that answer left out. The view keeps each answer with the ids it asked for, so a use that arrives later reads as
  "reading" too, not "gone".
- A reading tile is a plain tile: `.og-tile`'s own background, no picture, no label, no title. No new words. The open
  original's head shows no name while reading (it said Gone too).

**The route** (`lib/originalsServer.ts originalItems`, GET /api/originals calls it).
- The stored ids' candidates are read BESIDE the read of the ids as sent, not after it. Only ids with no colon, an
  underscore and no `%` (`storedFormOf`): every real id has a colon (all 218,760 on 2026-12-14) and segId writes none,
  so a candidate of an id with a colon could never pass the `segId(candidate) === id` check. Those reads were waste.
- The ids without a colon are still read as they are too, in the same round. The mock source's ids (`m-<hash>`) have no
  colon. A candidate answers only for a stored id that read did not find, as before.
- Then one items read of those real ids. The answer is OL1's: the same items, in the same order (parity below).
- 2 rounds after the gate (1 when nothing needs a candidate), not up to 4 + the store's reads in a row.
- `realIdsOfStored`'s reads run ID_LANES (4) at a time; they all went out at once before. 200 stored ids ≈ 4–6 reads.
- Server-Timing on every 200 (measure only): `gate · direct · cands · more · json · bytes · n · rounds`, the shared
  `lib/serverTiming` helper. The body is the same JSON (`{ items }`).

**The store** (`lib/trending/stored.ts getMany`).
- Its reads of GET_MANY_CHUNK (100) ids run side by side, GET_MANY_LANES (4) at a time; they ran one after the other.
- The answers are then taken in CHUNK order, as the loop took them: the same Map in the same order, `askFor` once per
  chunk in chunk order, and a failed chunk throws the store's error when the loop reaches it (the chunks before it asked
  for, the ones after it not; they were read). The filters are unchanged (ITEM_READ_COLS, `in id`, `deleted_at is null`,
  `media_count > 0`).
- The load it adds, by caller (largest list):
  - GET /api/originals (`originalItems`): ≤ 200 ids sent + ≤ 200 found by candidates → 2 reads side by side, twice;
  - POST /api/trending/copy: ≤ MAX_COPY_ITEMS (50) → 1 read, no change;
  - GET /api/trending/view/items (`itemsOf`): ≤ TRENDING_MAX_LIMIT (100) → 1 read, no change;
  - the Trending view's pages (`pagePartsOf`): ≤ 100 → 1 read, no change.
  - The agency and mock sources keep their own getMany.

**Checks.**
- `npm run originals-lookup:golden`: 77/77, with new sections (e)–(h). (d)'s route pin is repinned: the read moved into
  originalItems, which (g) pins by behaviour.
  - (e) readItems with pages answering out of order, a failed page, the lanes.
  - (f) originalShownOf and the view's wiring.
  - (g) originalItems on every mix against OL1's route, in order: real ids, stored ids, gone, colon + underscore, the
    mock's ids, a hypothetical colon-less real id. Also the candidates going out before the first read answers, the
    rounds, a failed read.
  - (h) the store's getMany with chunks out of order, the filters, the asks, a failed chunk, the lanes.
- Plants: `/mnt/project-files/audit-1207/wave4-1212/plants/plants-ol2.py`, 23/23 red.
- Parity on production, read only (`scripts/originals-lookup-parity.mts`, now with an OL2 section): every id the view
  sends, 628 of them (332 without a colon), in its 4 pages. originalItems and OL1's route ran over the REAL store source
  with its copy asks off. Same items, in the same order: 627 answered, 0 difference. The OL1 parts are unchanged (376
  files, 332 stored ids, 0 difference).
- tsc 0, lint 0 errors, wan 7/7, build clean. The other goldens touching these files: trending store 264/264, view
  2435/2435, profiles 28/28, trending feed and originals all passed, feed-ui 349/349. Red on main too (checked with this
  diff stashed): trending copy 62/65 (the Do manually rows), brand D, saved 383/384 (p).

**After merge.** The same og-load on www: the lookup's end after the press, the GETs and their Server-Timing (rounds),
0 errors.
