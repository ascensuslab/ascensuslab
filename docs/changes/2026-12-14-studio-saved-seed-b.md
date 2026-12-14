# SV-seed b · The Saved seed in one read by run id, beside the runs read (2026-12-14)

**Why.** SV-seed (`2026-12-14-studio-saved-seed.md`, live 18:04Z) brought the Studio's Saved tags with the engine
tries' views: on Session 7 the tags land 18–20 ms after the views end (they were 713–853 ms after). It added a cost:
the first views read's TTFB rose by about 153 ms. Server-Timing showed why: the seed (`saved` 146–247 ms) started only
after the runs read (it needed the done runs' `outputs`), and it made two session-client rounds (the rows of the
files, then their marks). Plan: `b-results/seed-b-plan.md`. The audit gave GO with conditions (a)–(e).

**What.**
- `lib/saved/rowsOfFiles.ts`
  - `readSeedRows(client, runIds)`: ONE read,
    `generations.select("id, run_id, image_urls, saved_items(folder_id)").in("run_id", ids).is("archived_at", null)`.
    - The ids are trimmed, lower case, run ids only, once each, at most 100 (the views read's own cap).
    - It uses `generations_user_run_id_idx` (OP11) under row security; the embedded marks are the account's own.
    - No id → no read. A failed or refused read throws.
  - `seedOfRows(rows, keep)` builds the seed from those rows:
    - only rows whose run is in `keep` count;
    - each file maps to the first row read that holds it, as `readRowsOfFiles` builds it;
    - a row's folders are listed once each, and only rows in a folder are listed.
  - `seedFilesOf`, `readSavedSeed` and their knobs are gone. `readRowsOfFiles`, `savedSeedOf` and `joinSavedSeeds` are
    unchanged.
- The route (`handlers.ts` views mode, `saved=1` only):
  - The seed read starts at t0 with the asked run ids, beside the runs read and the early steps read, on the SESSION
    client (never the service role). The answer waits for the longest of the three, not their sum.
  - After the runs read, only rows of runs that this account's runs read returned AND that were done then are kept
    (`keep`). A live run's partial rows never seed, even if its tick finishes it. An asked id of another account's run
    never seeds.
  - A failed or refused seed read: `saved` is left out, one line is logged, and the views come back as ever.
  - Without `saved=1` the answer is unchanged, byte for byte. The client, the hooks and useSavedFiles are unchanged.

**Checks.**
- `npm run studio-saved-seed:golden` 76/76.
  - (a) readSeedRows: its query shape, the ids it asks for, row security on both tables, archived rows out, no read
    without ids, a failed read throws. seedOfRows: the keep filter, any case, no run, the first row wins, folders once.
  - (b) The route. Three orders of answering (runs/seed/steps last): all three reads are asked before any answers, and
    there is no answer until the last one does. A foreign id's row, file and folder never leave, even when the fake
    read returns them. A live run's row never seeds. A refused embed gives 200 with no `saved` and one log line. The
    no-saved body is byte for byte.
- Plants: `/mnt/project-files/audit-1207/wave4-1212/plants/plants-svseed-b.py`, 25/25 red. The SV-seed plants for the
  client, the hooks, useSavedFiles and StudioPlay still apply.
- Parity, read only, production: `scripts/studio-saved-seed-parity.mts`. It runs the real readSeedRows + seedOfRows over
  SQL, with the embed as a `json_agg` of the account's marks, against the browser's readers.
  - The account's newest 60 engine runs, in 1 read: 67/68 tiles the same (22 in a folder), 1 miss, 0 different. The
    miss is the carousel's input picture, which its outputs name: its row belongs to the earlier run that made it
    (12b1cfa0), so a read by the carousel's run id does not find it. The browser's own read tags it as before.
  - Session 3's 16 runs: 16/16 the same.
  - SQL on production (plan): 1.3 ms, an Index Scan on `generations_user_run_id_idx` plus `saved_items_generation_idx`
    per row.

**After deploy.** The helper runs the same A/B (`walks/seed-ab.cjs`) on Session 7:
- the Saved tags against the views' end;
- the views TTFB with `saved=1` against without it;
- Server-Timing `saved` against `runs` and `steps`;
- 0 console errors.
