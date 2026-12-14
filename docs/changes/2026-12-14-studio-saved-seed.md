# SV-seed · The Studio's Saved tags come with the engine tries (2026-12-14)

**Why.** Walk 7 plan 7 measured the Studio's first visit. After `/api/studio/open`, the engine tries' views
(`GET /api/workflows/runs?views=1&ids=…`) take 1.09–1.57 s in the page. The Saved tags on those tries waited for two
more browser reads after that (`generations` for the tiles' files, then `saved_items` for their rows): 734–817 ms more.
Step 0 (one context, 16 done runs, 5 runs each) found that most of the views read happens before the first byte (TTFB
580 ms vs download 292 ms; a 1-run control is 338 / 4). Plan: `b-results/studio-chain-plan2.md`. The audit gave GO
with conditions (a)–(f).

**What.**
- **Server.** A Studio views hook's FIRST read asks `…?views=1&saved=1&ids=…`. On that read only:
  - The steps read starts beside the runs read. It asks for the run ids as asked, but only the steps of runs that the
    runs read returned for this account are kept. A live run's steps are read again after its tick, as before.
  - Beside the steps read, the route reads the Saved seed of the files in the DONE runs' `outputs`:
    `lib/saved/rowsOfFiles.ts` `readSavedSeed` reads the rows (the browser's own query, 50 files per read, up to 4
    reads side by side, at most 200 files), then `readSavedMarks` on those rows. Both use the server's SESSION client,
    so row security decides as in the browser; the service role is never used.
  - The answer adds `saved: { rows: {file → row}, marks: {row → folders} }`. If the seed read fails, `saved` is left
    out and the views come back as ever.
  - Without `saved=1`, the reads and the body are byte for byte today's: polls, and every later read.
  - Server-Timing on the views answer: gate, runs, steps, saved, tick, view, json, bytes.
- **Browser.**
  - `getRunViewsFirst` asks with `&saved=1`; `getRunViews` keeps today's URL.
  - `useSwapViews` (swap + carousel) and `useSwapVideoViews` read through `readViews`. Only the hook's first read asks
    for the seed. The hook keeps the seed even if the round that asked has ended (StrictMode).
  - StudioPlay joins the three seeds into `useSavedFiles(stripFiles, savedSeed)`. This is a FIRST PAINT only:
    - a file's seeded row is shown until the hook's own rows read answers that file (found or not);
    - the seed's marks go to `useSavedMarks` as its F2 `first` (withFirstMarks), so an own answer of no folder removes
      the seed's tag.
    - The own reads run as before. The marks read for seeded rows now starts right away instead of after the rows read.
- `readRowsOfFiles` moved unchanged from `components/feed/useSavedMarks.ts` to `lib/saved/rowsOfFiles.ts` and takes a
  client parameter, as `marksRead.ts` did for F1.

**Checks.**
- `npm run studio-saved-seed:golden` 69/69: (a) the lib, (b) the route by behaviour, (c) the client, (d) the hooks
  rendered, StrictMode included, (e) the wiring.
- Plants: `/mnt/project-files/audit-1207/wave4-1212/plants/plants-svseed.py`, 39/39 red. Two mutations were left out
  as equivalent; the file names them.
- The owed OL2 pins ride along: originals-lookup 79/79.
- Parity, read only, production: `scripts/studio-saved-seed-parity.mts` (the real readers over SQL, with the account's
  rows only).
  - Session 3's 16 runs: 16/16 tiles the same.
  - The account's newest 60 engine runs: 68/68 tiles the same, 22 of them in a folder; 0 missing, 0 different.
- Coverage of the tiles' files in the run rows (14 days, done runs; generations rows reachable from the run outputs vs
  from any step):

  | engine | reachable from run outputs / any step |
  |---|---|
  | character-swap | 223/224 |
  | krea2 | 111/112 |
  | describe | 126/126 |
  | carousel | 122/122 |
  | video swap | the tile's video 23/23 |

**After deploy.** The helper's A/B on Session 3 measures:
- the Saved tags on the engine tries against the views' end;
- the views TTFB;
- Server-Timing `saved` against `steps`;
- the reads per load;
- 0 console errors.
