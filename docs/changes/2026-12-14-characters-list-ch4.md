# CH4 · The Characters list's two first reads start together, and with the document (2026-12-14)

**Why.** This is walk 7 plan 4, `b-results/characters-list-plan.md`. The helper measured three cold loads on www
(`b-results/characters-cold.md`). The page makes two rounds, one after the other, both after its code:

- `GET /api/characters` starts 87-119 ms after the last JS and takes 374-588 ms.
- `GET /api/characters/stats?ids=…` waits for the list's ids and takes 542-761 ms.

So the count line ("6 characters · 4493 videos") settles 0.56-0.78 s after the cards. Read-only SQL on production: one
count is about 9 ms of database time (a BitmapOr of the three made-with indexes). Most of the stats route's time is
outside the database, and nothing measured it. The audit gave GO for steps (1) and (2) in one PR, with Server-Timing on
both routes. Retired characters stay in `?all=1`.

**What.**
- **The numbers beside the list.** `Characters.tsx` calls `useCharacterStats(ids, { early: true })`, the form the
  character page has used since SP-W5 2. It asks `?all=1` on arrival, beside the list. A list that this answer covers
  is not read again. The list's ids are always covered, because retired characters are left out of the list but are
  in `ids`. A list it does not cover (more than 200 characters, or one made since) is read by id, as before.
- **Both with the document.** `lib/early/charactersEarly.ts` adds `CHARACTERS_LIST_EARLY_BOOT`, an async inline module
  in the root layout, 621 bytes. It runs only on a document load of `/characters` (the path exact) and starts:
  - the numbers' `?all=1` GET into its own slot (`STATS_EARLY_START`, `STATS_EARLY_KEYS`);
  - the list's GET (`CHARACTERS_EARLY_START`, the statement History, C1 and P1c use).

  Each starts only if its taken mark is not set. A failure gives null, never a rejection or a throw.
- **Taking them.** `takeStatsEarly()` is called once by `useCharacterStats`' `?all=1` read: the mark is set first, the
  keys are cleared, the answer must be under 10 s old, and only a clean answer is used (`isStatsAllAnswer`).
  Otherwise the hook makes its own GET. The list's early read is taken by `fetchCharacters` as before.
  `dropCharacterEarly` (a character write, sign-out) drops the numbers' slot too.
- **Server-Timing (measure only).**
  - `GET /api/characters`: auth, rows, assets, outfits, list, json, bytes. `listCharactersForUser` takes an optional
    timings object.
  - `GET /api/characters/stats`: auth, ids (`?all=1`), counts, slowest (the slowest single count), json, bytes.
    `readCharacterStats` takes an optional timings object; the lanes stay at 4 (`STATS_LANES`).
  - Both bodies are byte for byte what `NextResponse.json` wrote before.

**Checks.**
- `npm run characters-list:golden` 45/45:
  - (1) the boot runs only on `/characters`, makes the two GETs in order, keeps its slots and marks, and turns a
    failure into null;
  - (2) its URLs are the page's;
  - (3) the take;
  - (4) the hook, rendered, StrictMode included: the document's answer means no stats GET; a missing, bad or old answer
    means one `?all=1` GET before the list; a covered list is not read again; an uncovered one is read by id; the plain
    form behaves as before;
  - (5) the drop;
  - (6) both routes over a fake database through `apiRoute.setSessionDeps`: byte-for-byte bodies, the Server-Timing
    parts, 401 and 500 as before, 4 counts at a time;
  - (7) the wiring.
- Plants: `/mnt/project-files/audit-1207/wave4-1212/plants/plants-ch4.py`, 43/43 red.
- Repins, named in the scripts:
  - `characters:reads-golden`: the hook's URL is now `STATS_ALL_PATH`, and the stats route's reads are timed;
  - `character-early:golden`: `characterEarly.ts` also imports `STATS_EARLY_KEYS`.

**Expected.**
- (1) The count line comes about 0.4-0.55 s sooner.
- (2) The cards and the count come about 0.4-0.6 s sooner again. Both reads start right after the first byte instead of
  474-694 ms later. The JS may finish about 0.1 s later (HTTP/1.1, as F2 showed).

**After deploy.**
- The helper runs `cold-reads.cjs /characters` ×3: first byte, first card, count final, the reads and their
  Server-Timing.
- Then the plan for the route's own time: 8 lanes, or one count statement, which would need SQL and his word.
