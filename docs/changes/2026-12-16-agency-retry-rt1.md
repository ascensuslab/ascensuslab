# RT1 · Trending: a read the agency answers "retry later" is asked once more — 2026-12-16

**Asked (Bartolic, 12-16 14:50Z):** a screenshot of Adam's Trending Hub › All content — « The agency feed's All content
failed (HTTP 503) — "Trend Hub storage unavailable, retry later." · Reload » — "i dont have this error but adam gets it".

**What it was:** the CRM's own answer. `GET /api/v1/profiles/feed` (All content's order, TH-AC1b) answered 503 with its
words "Trend Hub storage unavailable, retry later." after ≈ 11.6 s; the Lab turned it into a 502 and the page stopped.
Not an account thing: from Daniel's signed-in browser (14:5xZ) ~50 reads over every kind · sort · period · market ·
network answered 200 except ONE (`kind=posts&sort=newest&period=30`), which answered 200 seconds later. The CRM's storage
blinks; Adam hit a blink, Daniel didn't. The root is the CRM's (Adam's side).

## What changed
- `src/lib/trending/agency.ts` `call()`: a **GET** answered **503** is asked once more after a pause (its `Retry-After`
  in seconds, capped at 3 s; none → 1 s), then answered as before (still 503 → the same 502 with the CRM's words). A
  PATCH (a write) is never asked again; any other status is not either (a 500, a 401, a timeout stay one call). One log
  line `trending (agency): <path> answered 503, asked once more`. Every agency read gets it: All content, the Trending
  list, a profile's Reels / Posts / highlights, meta, an item by id, the store's walk.
- Worst case a page waits one more CRM call (≤ 15 s) before it fails; the route has the project's default duration.

## Goldens
- `trending:feed-golden`: the 503 case = 2 calls then the same 502; NEW a 503 blip then 200 → the page answers; a 500 →
  one call, 502.
- `trending:meta-hold-golden` REPIN d2 / d3 (2→4, 3→5 GETs): its "agency down" fake answers 503, now asked twice a load.
- `trending:copy-golden` 62/65 on main before this change too (the DM rows' stale Studio address), untouched.
