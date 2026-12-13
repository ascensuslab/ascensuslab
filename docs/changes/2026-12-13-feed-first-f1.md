# F1 · All generations: the first screen in one server read (2026-12-13)

**Why.** In walk 7 (walks/walk7.md, plan 2; b-results/feed-boot-plan.md), cold `/feed` reads everything after the JS.
- The newest 100 come from the generations channel's `afterSubscribe`.
- Only then do the runs (names, Kept tags) and the saved marks start: a second browser round.
- The tile paints at 1.75–2.30 s, and its names and Kept tags come 280–480 ms later.

The audit asked for two PRs, as with P1a and P1b:
1. This one: the read itself, with Server-Timing. The page does not use it yet.
2. **F2**, from its numbers: start it with the document (an early boot) and take it once in the Feed.

**What.** `GET /api/feed/first` (no query; any query key → 400) answers `{ rows, trash, lite, runs, marks }`:
- `rows`: the mount hydrate's own select. It is ONE builder, `components/feed/feedList.ts feedNewestSelect`, which
  useJobsFeed's hydrate now calls too, through the same `feedRead`:
  - lite params, or whole ones when the database has no `params_lite`;
  - `trashed_at is null` when the Trash is there (the Feed page's own `trashReadyServer` probe), asked again without it
    when the column is missing.

  `trash` and `lite` say what the read used.
- `runs`: the rows' runs (`namedRunIdsOf`, a superset of what the Feed groups by), through useFeedRuns' own reader.
  That reader moved unchanged to `lib/feedRunsRead.ts`:
  - the batch embedded, and the Clean outfit facts;
  - a refused embed → the two rounds;
  - no `started_by` → asked again without it.

  The answer holds every part's rows as read, plus the ids asked. It is `null` if any part failed or threw, and the page
  then reads them itself, as today.
- `marks`: which Saved folders hold each row, through useSavedMarks' reader (moved unchanged to
  `lib/saved/marksRead.ts`). Only rows some folder holds are listed. It is `null` when the read fails.
- The client is the server's **session** client, so row security decides (`user_id = acting_account_id()`), as in the
  browser's three reads. The route imports no admin client, and the readers import no client at all.
- The gate is `requireActiveUser`, first, with the clock started before it. Every answer is `private, no-store`.
- A rows failure → `failed(err)` (500).
- Server-Timing: `gate`, `rows` (the Trash probe included), `runs` ∥ `marks`, `json`, `bytes`.
- The browser path is unchanged. useJobsFeed re-exports `feedFilter`, `feedRead` and `isMissingLite` (OriginalBox and the
  goldens import them from there). useFeedRuns keeps what the database told it in one `flags` object, for the page's
  life, as before.

**Real data** (read-only SQL via the Management API, the walk account's acting account):
- The fixtures were the newest 300 rows, their runs and parents, and their saved items, run through the golden's fake.
- The rows equal SQL's own select (ids and order). The answer equals the browser's three reads: rows, trash/lite, the
  runs store, the Kept facts, the marks.
- Size: 100 rows (154 kB), 91 run rows (34 kB), 2 marks; the body is 187 kB raw.

**Pins.**
- `npm run feed-first:golden` is new, 53 checks, over `scripts/feed-first-fake.ts`:
  - (a) one builder, its chain = main's hydrate chain;
  - (b) parity with the browser's three reads (the store a replay of the answer leaves = useFeedRuns' own; only the extra
    runs `namedRunIdsOf` names differ);
  - (c) rows first, then runs ∥ marks; the embed refused; no `started_by`;
  - (d) failing soft;
  - (e) the Trash / lite fallbacks;
  - (f) Server-Timing;
  - (g) the route's source: session client only, the gate first, 400, private no-store;
  - (h) the shared readers.
- 23 plants, all red (/tmp/sp/plants-f1.py).
- REPINS (the reader moved, same rules): feed-ui (wd) + (sp15) wiring, characters:reads D.
