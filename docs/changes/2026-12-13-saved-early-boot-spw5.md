# SP-W5 16 · Saved: the first list page and the folder tree start with the document (2026-12-13)

**Why.** Measured on www (96d2324's parent 158a36af, 8 cold loads at 1440 and 8 at 390, `b-results/svtl.mjs`,
`b-results/sv-before-*.out`; medians in ms after the document's end): GET /api/saved/items?limit=60 and GET
/api/saved/folders both left only after the page's code (+547 / +523, the last JS file ending at +489 / +471), the list
waited 421 / 492 ms on the server and ended at +1206 / +1282; the first tile came ~100 ms after it (+1308 / +1385), the
first picture at +1413 / +1470. Plan: `b-results/feed-saved-plan.md` (S2; the audit's shape: the Library's boot).

**What.**
- `lib/early/savedEarly.ts` (no imports; the root layout imports it): `SAVED_EARLY_BOOT`, an async inline module in the
  body beside the Studio's, History's, Trending's and the Library's. On `/saved` with no `folder` in the query (a folder,
  Trash included, is the page's own read; a filter, a sort or a search reads the same list) it starts the same two GETs
  the page's first pass makes: `SAVED_EARLY_LIST_URL` (`/api/saved/items?limit=60`, built by `savedListUrl`, the page's
  one builder now) with its key, and `SAVED_FOLDERS_URL`. Each has its own start time and taken mark; never throws or
  rejects (a non-2xx answer, bad JSON, offline → null).
- `takeSavedListEarly(url)` (the page's window read, `useSaved.readSavedFirst`) and `takeSavedTreeEarly()` (the tree
  store's read, `readTree`): once each, mark first, keys cleared; the list only for its exact key; each under 10 s; only
  a clean shape (`isSavedListAnswer`, `isSavedTreeAnswer`) is used, anything else → the page's own read, which says the
  error (the 503 "being set up" included) as before. The next pages stay `readSavedList` (no early page there).
- Drops (`dropSavedEarly`): any write through the Saved routes (`useSaved` `call` with a method other than GET) and
  sign-out (AccountMenu, beside the Library's and Trending's).
- `useCleanKept.noteCleanFacts(rows, stepOf = keptStepOf)`: the audit's owed pin from 381's read — a run still going is
  never laid, checked on its own (the golden passes a step reader that takes anything).

**Pins.** `npm run saved-early:golden` (new, 74; red on main: the file is missing): the boot run in a strict vm on
/saved, the query cases, each failure → null, the late-boot marks, takes once / exact key / 10 s / marks / apart, the
drop, the shapes, the fallback, the builder = readSavedList's old URLs and LIST_PAGE, the wiring (page, tree, writes,
layout module ahead of every plain script, sign-out, no imports). `feed-ui` (sp15b) the running-run pin (red on main).
REPIN `saved` (n): the URL lines live in savedEarly.ts `savedListUrl`; the page's window read is `readSavedFirst`.
Plants: 23/23 red (`/tmp/sp/plants-s2.py`).

**Checked locally** (built app, the walk account): one items GET and one folders GET per load, both leaving 6-10 ms
after the document; the page's text equals www's on /saved, /saved?folder=trash (no boot read) and /saved?type=reel
(all four pages loaded); both taken marks set.
