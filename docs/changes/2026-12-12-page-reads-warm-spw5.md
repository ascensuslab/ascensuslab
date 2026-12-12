# SP-W5 1b · Four more page reads leave the cold 30 s function (2026-12-12)

Follows SP-W5 1 (`2026-12-12-library-clean-warm-spw5.md`): Vercel builds one function per route config, and a route with
its own `maxDuration` sits in a function only the routes with the same config warm. The `maxDuration = 30` function is
shared with a few POSTs (a run's continue, and the like), so these GETs paid a cold start after a few quiet minutes:

| route | who reads it |
|---|---|
| `GET /api/trending/profiles/feed` | Trending › All content (useAllContent) |
| `GET /api/trending/account-types` | Trending › Account types |
| `GET /api/swap/status` | the swap progress poll (Feed cards, a run's view), every 3 s while a swap runs |
| `GET /api/workflows/runs/[id]` (+ its DELETE, the cancel) | the Studio's open from a run, the run view, the Playground |

## Why each had 30, and why the default holds it
The 30 s dates from the Hobby plan's 10 s default. The project is on Pro since 11-04 and its default limit is 300 s
(`defaultResourceConfig.functionDefaultTimeout`), so dropping the line only widens the limit, and each route's own bound
still decides how long it can wait: the agency client's 15 s timeout (All content's CRM call, cold ≤ ~6.3 s; Account
types' sync), RunPod's calls 10–30 s and the storage HEADs' own timeout (the swap settle), the run's 10 s look
(`RUN_NUDGE_MS`). None of them uses `after()` or streams its answer.

## Pins
`npm run warm-routes:golden` C (red on main): the four set no route config of their own, and their bounds stay as named.
`npm run workflows:routes-golden` A repinned (SP-W5 1b REPIN): `runs/[id]` exports exactly GET + DELETE, no maxDuration.
