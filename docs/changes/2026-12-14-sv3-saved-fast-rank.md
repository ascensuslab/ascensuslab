# SV3 · Saved: the Trending Hub's sorts, fast (2026-12-14)

**Before.** The page read every page of the list, whole, then ordered it in the browser: 13.8 s on www for 2,000+ saves, the grid on
Saved newest meanwhile with no sign. Half of it was the ↗ numbers (`viral`, 4-7 s).

**Now.** The server makes the order and answers it with the first page.

- `GET /api/saved/items?sort=<one of the four>&order=1`: `store.rankSaved` reads light columns only (`db.rankRows`: the stats, the author,
  no media), orders them with the model's own functions (`filterEntries`, `sortEntries`, `sortOutputs`: no second copy of the rule), then
  reads the first 60 whole. The answer carries the whole order as ids (`order`, `model.SavedRank`) and, under the two Trending sorts,
  each reel's number.
- `POST /api/saved/page`: the next pages, by the ids that follow. The order is never made twice, so a tile never moves; not offsets,
  because two server instances could slip by one between two pages. `POST /api/saved/viral`: the ↗ of reels on screen. Both only read
  (POST because the ids don't fit an address; left out of the activity log).
- **Most viewed / Most liked** never wait for the ↗: the badges come after the tiles.
- **Why the ↗ was slow:** each reel's number needs its profile's whole library (87 profiles). Each row's `raw` was opened twice, the saved
  reels' rows were read again for every page, and every server instance started from nothing. Now: one value a row, no second read, and the
  libraries are shared between instances (Next's data cache: fresh 30 min, then the last one answers while it is read again; never over
  24 h old). The views shown are always today's.
- **In the browser:** `useSavedRank` + `savedRank.ts`. Skeleton tiles (`SavedWait`, the site's `.rs-skel`) and « Loading… » until the order is
  in; an error says so, with Reload. A list already loaded whole is ordered on the spot, as before. The last 4 views are kept: going back
  to one is at once. A write reads the whole loaded window again, the old one staying on screen until then.
- A load of `/saved?sort=…` starts that view's read with the document (`savedEarly.ts`).

**Not changed:** Saved newest, Posted newest and Length, the filters, Select all, the outputs' order, the MCP's `list_saved`.

**Checked:** `npm run saved-rank:golden` (144 views: server order = model order; reads counted), `scripts/saved-filters-walk.mts` (15, in a
browser on fake data), `saved:golden`, `saved-early:golden`. **Not checked:** the real times on www. The first Trending sort when no
instance has the libraries still reads them all once.
