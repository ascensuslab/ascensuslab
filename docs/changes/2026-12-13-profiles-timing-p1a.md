# P1a · Trending profiles: Server-Timing, and its two reads side by side (2026-12-13)

**Why.** In walk 7 (walks/walk7.md), `GET /api/trending/profiles` is the cold Saved page's last read in 3 of 3 runs.
It starts after the JS and takes 0.69–0.77 s. On cold Trending it is the longest of the reads that start after the JS
(0.48–0.88 s). Alone, signed in, it answers in ~403 ms wall. The audit asked for two PRs:
1. This one: measure, plus its two reads side by side, with the same answer.
2. Then, from these numbers: a profiles slot in the Trending and Saved boots.

**What.** The same body, and the same errors.
- **Side by side.** The stored source's `profiles()` (stored.ts) used to read `trending_profiles`, then the account
  types (`storedAccountTypes`, for the tags). The two reads never depended on each other, so the types read now starts
  beside the rows read: one round, not two.
  - A types failure is caught where the read starts, before any await. It falls back to /profiles' own tags, as
    before, and is never an unhandled rejection.
  - When the table is empty, the agency's list answers as before, and the types answer is dropped. That costs one
    extra small read in a case that does not happen in production: 543 rows.
- **Server-Timing on every 200** (lib/trending/profilesTiming.ts, over lib/serverTiming.ts). The parts are:
  - `gate`: the sign-in and account check;
  - `read`: the source's whole `profiles()`;
  - `rows` and `types`: the stored source's two reads;
  - `json`: the body's JSON;
  - `bytes`: its size.

  `read` minus the slower of rows and types is the join: 543 profiles × 244 types, in `profileTypesOf`. The agency
  and mock sources ignore the timings. The body is `JSON.stringify(answer)`, sent as application/json, which is the
  same as `NextResponse.json`. No cache header, as before.

**Pins.** `npm run trending:profiles-golden` is new, 28 checks:
- (a) the answer equals main's serial read, frozen in the golden, with and without timings, and is pinned as a literal;
- (b) both reads start before either answers, in one round's time, with main's serial order as the control;
- (c) an empty table;
- (d) a rows failure gives the same TrendingSourceError text and status;
- (e) a types failure;
- (f) an empty types table, with its sync-row read;
- (g) the timing parts and the header;
- (h) the route's text;
- no unhandled rejection anywhere.

All 12 planted faults go red (/tmp/sp/plants-p1a.py), among them a serial read again, a late catch, the wrong part
names, the route without timings, a cache header and the header order.

**Real data** (read-only, through the Management API: 543 profiles, 244 account types, the sync rows) fed through the
same fake. Main's read and the new one give the same answer: 543 profiles, 417 with tags, 246 kB raw.

**Gates.** tsc 0, lint 0 errors, wan 7/7, build clean. Goldens: trending:store 264/264, trending:view 2435/2435,
trending:feed passed, trending:ui 351/351, search 63/63.
