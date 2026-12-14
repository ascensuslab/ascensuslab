# SV4 · Saved: the Trending sorts ready before the click (2026-12-14)

**Before.** With nothing cached, the first Trending sort took 15.0 s, 12.5 s of it reading the ~87 followed profiles' libraries. The
default view reads only the libraries of its own 60 reels, so it prepared nothing for that click.

**Now.**

- **Read ahead.** The first page of `GET /api/saved/items` (any sort) schedules `store.warmTrending` with `after()`: the libraries of
  every followed profile among the account's saves go into the shared store. Once per 10 min, account and server instance. The owners
  come from plain columns, 150 reels a read, nothing out of `raw`; libraries still fresh cost no database read.
- **Few at once, behind people.** At most 5 libraries at a time, against 16 for a request someone waits for. Both use the same promises
  (`libraryHistory.ts` `kept`): a click during the read-ahead reads nothing twice and moves what it needs to the front.
- **Age of a copy: 7 days at most (was 24 h), read again in the background after 2 h (was 30 min).** A reel's median is the 12 reels
  posted before it, so a week changes only the newest ones', and opening Saved has an old copy read again at once. The instance uses the
  new copy as soon as it is in. 2 h because every opening now asks for every library, and the median only counts reels over 24 h old. The
  views shown stay today's.
- **An order with missing numbers says so:** `order.partial` when a library (or all of them) could not be read. The server keeps no such
  order. The page asks again once, 4 s later: the same order → the missing ↗ alone; another order → only if the grid is still at its top,
  nothing opened or selected. It never becomes the list the other sorts are made from.
- **A library over 1,000 reels reads less:** its next pages start at the last date read (`stored.ts readAllLight`, `seek`) instead of
  skipping rows, which the database opens all the same. A profile's page in the Trending Hub reads its order this way too.

**Limits.** Two server instances share finished libraries, not reads in flight: a click landing on another instance during the first
seconds reads the missing ones itself. A whole list ranked in the browser (every page already loaded) does not know about a failed
library.

**Checked:** `npm run saved-rank:golden` (d: a fake database, Next's own `unstable_cache` over a fake data cache), `saved:golden`,
`saved-early:golden`, `trending:*`, `scripts/saved-filters-walk.mts` (16, in a browser on fake data). **Not checked:** the real times on
www, and the gain of reading by date on the real database.
