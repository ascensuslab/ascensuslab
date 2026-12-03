# SB2b · A Trending reel without a still no longer asks the poster route (no 403 in the console) (2026-12-03)

**Why.** SB2's live check (All generations, 90 outputs walked side by side, 12-03 03:30Z) logged five
`Failed to load resource: 403` — every one `GET /api/media/poster?src=…/trends/media/-1004285810078_<n>.mp4`, from a
Lightbox "Made from" row (a video swap's or a Wan / MAGI-2 run's reel, now listed for MAGI-2 by SB2). Those Trending
reels have no `.poster.jpg` beside them, so VideoStill's chain went: the resized still (fails) → the bare still (fails)
→ the ensure route → the probe. The route makes a still only for a video in the caller's folders (`posterServer`
`keyOwner`: `uploads|characters|generations|wardrobe/<id>/…`); `trends/…` and `trending/…` are in no one's folder, so it
can only answer 403 — a console error each time, and nothing gained (the probe draws the frame either way).

**The change**
- `lib/poster.ts`: `USER_ROOTS` moves here (client-safe; `posterServer` imports and re-exports it — one list) and
  `inUserFolder(url)`: a video on our storage under `<USER_ROOTS>/<id>/…` — keyOwner's rule on the client.
- `VideoStill.stillSteps`: the ensure step only when `inUserFolder(src)`. A Trending reel goes still → bare → probe.
  Her own Trending copies (`uploads/<id>/trending/…`) keep the route.

**Guards** — `poster:golden` A: USER_ROOTS is one list; `inUserFolder` agrees with `keyOwner` on every owner case plus a
`trends/` and a `trending/` reel; foreign / a picture / none → false. 113/113 · `media:ui-golden`: a Trending reel's
chain has no ensure step; a Trending copy in her folder keeps it. 81/83 (the 2 inventory failures are main's, before
and after).
