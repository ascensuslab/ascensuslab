# F2b · All generations: the Saved folder tree starts with the document too (2026-12-14)

**Why.** F2's A/B on www (b-results/feed-boot-after.md, cold, 1440 / 390) moved the first tile 270 / 464 ms sooner and
put the Kept tags in its frame (4/4 loads, 0/4 without). The Saved tags stayed late (0/2 in both arms). A Saved tag is
the PATH of the folders that hold a row (`useSavedMarks savedInOf(marks, tree.folders)`). The marks already come with
the first screen, but the tree did not: `/api/saved/folders` started only after the page's code, 1.2–1.6 s after the
first byte, and took 420–620 ms. The tags landed 4–32 ms after it. The owner's own account has many saved rows, so the
tags matter more than the walk account shows. On HTTP/2 the second early GET costs nothing extra.

**The boot.** `FEED_EARLY_BOOT` (lib/early/feedEarly.ts) now also runs Saved's own tree statement.
- `SAVED_TREE_EARLY_START` (with its helper `SAVED_EARLY_GET`) lives in lib/early/savedEarly.ts. Both boots run that one
  statement. It is not copied: feedEarly.ts never writes the folders URL itself.
- `SAVED_EARLY_BOOT` (/saved) is byte for byte what it was. The golden pins its whole text: main's as of SV3, 49a4b054.
- On /feed the tree starts only behind F2's checks: the path, an EMPTY query, fetch present. `/feed?character=…` starts
  no tree.
- Each read starts unless ITS OWN taken mark is set. The first screen's mark no longer stops the tree, and the tree's
  mark does not stop the first screen.

**The take — no new code.** The Feed's tree read already takes the slot. On a cold load, FeedNext's and useSavedMarks'
`useSavedTree({ fresh: true })` mount with no tree, so they call `refreshSavedTree()`. With a tree already read, they
call `freshSavedTree()`. Both paths reach `readTree()`, which calls
`savedEarlyOr(takeSavedTreeEarly(), isSavedTreeAnswer, () => call(SAVED_FOLDERS_URL))`. The rules are Saved's own:
- the slot is taken once (the mark first, the keys cleared), under 10 s old, with a clean shape only;
- anything else → the page's own GET, which says its error as before;
- every write through the Saved routes (useSaved `call`, at its start and its answer) drops it, and so does sign-out
  (AccountMenu `dropSavedEarly`).

A later read is the page's own: a fresh look after FRESH_MS (2 s), a reload, or the re-read after a save.

**Pins** (scripts/feed-early-golden.mts, 118 checks).
- (a) The boot as the browser runs it:
  - /feed with no query starts exactly the first screen + the tree;
  - every other path or query starts nothing;
  - each mark stops only its own read;
  - a failure is null;
  - the /saved boot's text is frozen, and it still starts its two reads;
  - the statement appears once in each boot.
- (d) A real React 19 render of FeedNext's hooks, with `useSavedTree({ fresh: true })` and the tags as `savedInOf`
  draws them:
  - (d1/d4) ONE folders GET per cold load, the boot's (StrictMode too), and the Saved tags in the first render with
    rows;
  - (d5) /feed?character=… → 0 boot GETs, the page's own;
  - (d10) the tree held: the first tree read takes it with no GET of its own. Then:
    - a fresh look under 2 s reads nothing;
    - after 2 s it is the page's own GET, and so is a reload;
    - a save drops both slots (its start and its answer) and re-reads with the page's own GET, and the saved row's tag
      follows;
    - a save or a sign-out before the take → the boot's answer is never shown;
    - `freshSavedTree()` as the document's first tree read takes it too;
    - a 401 → the page's own read;
    - the tree's mark set before the document → no boot GET, and the tags wait on the page's read.
- (e) Source pins: readTree is the one taker, both refresh paths reach it, the mount's branch, and sign-out drops the
  tree.
- (f) The runs replay also leaves FL1's `runUnread` as the store's own read does.
- The 3 pins the audit owed F2 (ca1bf365) ride here too:
  - the own marks read answering none removes the first-paint tag;
  - the gap check's drop hides the snapshot's copies until the page is live;
  - a pass cancelled while it waits lays nothing.

A planted-bug run made the golden go red on all 47 plants (the 10 for F2b among them).

**Test seam.** useSaved.ts `savedTreeTest.reset()` empties the tree store, as a new document finds it. It is for the
golden only; the app never calls it.

**After merge.** The same A/B as F2: Saved tags in the first tile frame, Saved final, last JS, and GETs per load (one
folders GET). Add one read-only load on an account with more saved rows.
