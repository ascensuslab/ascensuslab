# SP-W5 4 · Trending's view read says where its time goes (2026-12-12)

Trending is the page Bartolic opens most. On a cold open (walk 5: 3.23 s) its last and slowest read is
`GET /api/trending/view` (the tab's view computed on the server, OP6): 0.5–0.8 s to its first byte from a walk, with
the database's own parts fast in pg_stat (the light index ~18 ms in EXPLAIN, the saved counts ~32 ms, the done marks
~9 ms). Which part takes the rest (the reads' round trips, the JSON of ~700 light rows, the view's own filters and
counts, the first page's full rows) can't be told from outside, so this PR only measures, as Studio's open (OP9) and
History's read (OP11) already do.

## What changed
- `GET /api/trending/view` answers the same JSON body (stringified once, `Content-Type: application/json`, as
  `NextResponse.json` sends it) with a `Server-Timing` header: `gate` (the session check), `read` (the whole
  `readView`), round 1 side by side `index` (the kind's light index), `chars`, `marks`, `other` (the other kind's
  count), `view` (viewOf), round 2 side by side `rows` (the first page's full items), `copies`, `saved`, then `json`
  (ms) and `bytes` (the body's size, in the dur field). A followed profile's library (`?profile=`) is timed the same way.
- `lib/trending/view.ts`: `VIEW_TIMING_PARTS`, `viewTimingOf` (pure), `timed` (no timings = the read as before; a failed
  read keeps none and throws as before). `itemsOf` / `withAccount` take the timings as an optional last argument
  (`/api/trending/view/items` passes none).
- Nothing else: no route config (the default function, warm-routes), no cache, the same reads in the same rounds.

## Pins
`npm run trending:view-golden` (g), 8 checks, red on main (2134/2142), 2142/2142 here: the header's value and order,
`timed`'s pass-through / failure / no-timings cases, round 1 and round 2 still `Promise.all` with each part timed, the
library path timed, the route's gate + read timing, the same body with the header, no route config.

## Next
Read the header on www (a cold and a warm open), then fix the part that holds the time, one PR.
