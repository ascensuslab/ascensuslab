# SP-W5 2 · The Trending Lightbox's copy reads leave the cold 300 s function (2026-12-12)

Follows SP-W5 1 / 1b (cold Vercel function groups). Vercel bundles routes **with** a config by that config first and
the remaining routes together (docs: functions › configuring functions › advanced configuration), so a route with
`maxDuration = 300` sits apart from the default function even though 300 is also the project's default limit.

Every Trending reel opened in the Lightbox asks two reads of `/api/trending/copy-run` (maxDuration 300, warmed only by
the Queue and a few long POSTs): `GET ?id=` (the making part: For, done, copies) and a dry-run `POST` (the price, after
the making part and usePrice's 250 ms wait). On www (12-12, 5 clicks): the making part waited 0.35–0.54 s; the price
ended 1.16–1.67 s after the click.

## What changed
- `GET /api/trending/copy-run/context?id=` and `POST /api/trending/copy-run/price` (dry runs only: any other body →
  400 with words), no route config: the project's default function. One code path: both GETs call
  `copy-run/_lib/making.ts` `makingGET`, both POSTs `copy-run/_lib/post.ts` `copyRunPOST` (the price with `dryOnly`),
  moved unchanged out of `copy-run/route.ts`, which keeps `maxDuration = 300` and both methods (the Queue, any other
  caller).
- The Lightbox (`useCopyData.ts`) asks the two new paths; the Queue still POSTs `/api/trending/copy-run`.
- The price is not logged (`accountEvents.ts` NOT_LOGGED): as a dry POST to copy-run it was an account event "Started
  a copy" on every Lightbox open (77 rows in 7 days, 0 copies queued).

Not moved: Dubbing. `GET /api/voice/dubbing/[id]` lays the dubbed track once ready (ffmpeg; it needs the 300), and
the list sits behind the RV preview gate (the walk account gets 404, so it can't be measured).

## Pins
`npm run warm-routes:golden` D (red on main, 4/8): the two siblings have no config and the old route keeps its 300; the
Lightbox asks them and the Queue the old route; one code path (`copyRunPOST` with dryOnly refusing before any work,
`makingGET` for both GETs); `appEventOf` logs the Queue and not the price. `npm run team:golden` I repinned (SP-W5 2
REPIN): the actor stamp `copyRun(createAdminClient(), user.id, read.req, actorOf(user))` is read in `_lib/post.ts`.

## SP-W5 2b · each route opens with its own gate (the audit's read, after the merge)
`npm run hardening:golden` E ("every session route opens with requireActiveUser") listed the three copy-run routes:
the gate had moved into the `_lib` handlers. Now each route method calls `requireActiveUser()` itself (before the body
is read, as before) and hands the user to `makingGET(req, user)` / `copyRunPOST(req, user, { dryOnly })`; the handlers
take a `SessionUser` and never read the session. E green (126/126) with the check unchanged. warm-routes D pins it
(the gate in each route file, none in the handlers; red on main) and its one-code-path check is repinned (SP-W5 2b
REPIN). The header comments of TrendingMaking.tsx and useCopyData.ts name the new paths.
