# F2 · All generations: the first screen starts with the document (2026-12-13)

**Why.** Walk 7 (cold, 1440): the Feed's list read left 50 ms after the last JS file, in the generations channel's
`afterSubscribe`. The first tile came at 1.75–2.30 s. Its run names, Kept tags and Saved tags came 280–480 ms after it,
because the runs and the marks waited for the rows in the browser (a second round). F1 (PR 409) put all three reads in
one server read, `GET /api/feed/first`: ~181 ms on the server, 188 kB raw / 17.8 kB br (b-results/feed-first-split-after.md).
F2 starts that read with the document and lets the page take it.

**The boot.** `FEED_EARLY_BOOT` (lib/early/feedEarly.ts) is an async inline module in the root layout, beside the others.
- It runs on `/feed` with an EMPTY query only. `?character=…` and every other query read as before.
- It starts `GET /api/feed/first` (FEED_FIRST_URL; lib/feedFirst re-exports it, so there is one builder) and keeps the
  promise, its start time and its key on window, unless its taken mark is set. A failure answers null; the boot never
  throws.
- Not in the boot:
  - the character list (the audit, 13:24Z). The Feed's tiles draw no character name: FeedGrid draws the picture, who
    made it, and the Kept and Saved tags, and the section heads are the runs'. The list serves the Filter, the quick
    Save's start folder, the Lightbox and a queued card's face, so it stays the page's own read, after its code.
  - the open runs (`/api/workflows/runs?open=1` must stay after the workflow_runs join);
  - the folder tree (decide from the A/B; F2b, 2026-12-14, added it: docs/changes/2026-12-14-feed-early-tree-f2b.md).

**The take.** useJobsFeed's FIRST mount pass takes it once, through `takeFeedFirst(trashReady)`.
- The taken mark is set first, every key is cleared, the key must match exactly, and the read must be under 10 s old.
- The answer must pass the shape check (`isFeedFirstAnswer`), and `answer.trash` must equal the page's `trashReady`.
- No Feed write may come between the take and the answer: each drop moves a counter, and the take compares it.
- Anything else → the page's own reads, which say their errors as before.
- A later pass (the page opened again in the same document) reads itself.
- A re-run of the first pass before it finished (StrictMode) waits on the same answer.

**The pass** (components/feed/feedFirstPass.ts). A usable answer is laid as the hydrate's rows (`noteRows`,
`readMark.note(…, true)`, `mergeRows`). Its parts go to the stores before the rows land:
- the runs → `noteRunsRead` (useFeedRuns), which replays them exactly as the store's own read would leave it: known,
  asked, the embedded batch, and the Clean outfit facts for the Kept tags;
- the marks → `firstMarks`, which useSavedMarks shows as a FIRST PAINT only (`withFirstMarks`). Its own read of every
  row, `refresh`, and every save still run, and their answer replaces the first paint.

Then, right after the subscribe, two reads side by side:
- **newer**: the focus read (`reread({ newer: true })`, the rows created after the answer's newest, 5 s under it). A row
  made between the document's read and the join shows.
- **the gap check**: which of the answer's rows the Feed still shows (feedList `feedStillShownSelect`, ids only, the
  hydrate's filters, through feedRead's Trash fallback). A row moved to Trash, archived or cleared in the gap leaves.
  This is **stricter than before F2**: the hydrate's own gap (its read, then the join, ~0.1–0.5 s) had no such check.
  A failed check keeps the rows, as before.

A row still in flight is not read again. It stays on the active poll by id: every FALLBACK_MS = 12 s while a card is
active, with POST /api/reconcile riding it every RECONCILE_MS = 60 s. The sweep and its second hydrate (only when it
moved something) stay as they are.

**Drops.** A drop happens at sign-out (AccountMenu) and at every Feed write, at its start AND its answer:
- the Saved routes, through useSaved `call`: Move to Trash, Save, Restore;
- Clear failed (`postClearFailed`);
- the shell's Undo (UndoHost restore).

**Pins.**
- `npm run feed-early:golden` (90 checks).
  - (a) The boot: one read, on `/feed` with an empty query only, and 0 early /api/characters reads there; nothing on any
    other path or query; no other boot starts anything on /feed.
  - (b) The take and the drops.
  - (c) The route's own answer passes the shape check; 16 broken shapes fail it.
  - (d) By behaviour: FeedNext's hooks under a real React 19 render. The browser client and the rows channel are
    redirected to the F1 fake world (scripts/fixtures/feed-early). Per cold load:
    - exactly ONE /api/feed/first GET, and ONE /api/characters GET (the page's own);
    - no newest-100 read in the browser, one newer read, one gap check;
    - no runs read, and the marks' own read still made;
    - the rows, the run names and the marks in the SAME render.
    - The gap: the new row shows; the trashed, archived and cleared rows leave; the in-flight row waits for the poll.
    - The marks' own read replaces the first paint.
    - A 401, a bad shape, another Trash rule or an answer too old → the page's own reads, and the same page.
    - Runs or marks null → the browser reads them. StrictMode → the same reads. No boot. A write between the take and
      the answer. The sweep moved something. A Realtime row before the answer.
  - (e) The wiring.
  - (f) The replay equals the store's own read with the embed, with the embed refused, and with no started_by.
- REPINS:
  - feed-first (h): the import line gains `feedStillShownSelect`;
  - cache (6): the focus read through feedNewestSelect's `after`, and the read mark's 3rd writer (the lay);
  - saved-early wiring: `dropEarly` = dropSavedEarly + dropFeedEarly;
  - characters:reads D: the runInfoOf count minus noteRunsRead's.
- Plants: 33 of 33 red (/tmp/sp/plants-f2.py).
