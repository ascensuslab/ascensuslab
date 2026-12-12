# 2026-12-08 · OP11 · History's full read is one same-origin request

**What changed.** History's mount, a Realtime (re)subscribe and Show older now read the workflow runs (with their
children and outputs), the old bar rows, the old batches' own rows and the Trash ids through ONE request,
`GET /api/history/read?k=&trash=1`. Before, the browser made each read itself: 4 to 18 REST requests per press, each
paying its own CORS preflight (the preflight cache is per address) and a round trip to Frankfurt. The server sits in
fra1 next to the database, so its reads cost milliseconds each. The live re-reads (a Realtime row, the 10 s poll) and an
opened batch's outputs stay in the browser: they are small and keep what settled.

**One set of readers.** The readers moved out of `useHistoryRuns.ts` to `src/lib/history/read.ts`. They take the
client as an argument: the browser's, or the route's session client (`createClient` from `supabase/server`, never the
service role). Row security decides what both paths read, and the account comes from the session alone. Route and
browser give the same digests on the team account at k = 1, 8 and 16.

**The route.** Only `k` (a power of two from 1 to 64, `HISTORY_K_MAX`) and `trash=1` are accepted; anything else is a
400. The body is streamed in 256 kB parts, because a function's buffered body is capped at 4.5 MB and k = 8 to 16 are
already 3 to 4 MB raw. Server-Timing names each read (gate, runs, bar, batches, trash, json) and the body's size (`bytes`, in the
dur field). Cache-Control is no-store.

**The hook** (`historyRoute.ts`, `passQueue.ts`):
- A full read up to k = 64 asks the route. Any answer other than a clean 200 of the right shape (another status, not
  JSON, the wrong shape, a network error) makes the browser do the same reads itself, once. A larger k is read in the
  browser.
- Show older aborts a route read of a smaller page. The unmount aborts too. An abort never falls back, and the aborted
  pass hands its asks to the queued pass.
- The audit's condition 7: the read queue is a small pure helper. A call made while a pass runs waits for its own
  pass, the next one to begin, and any number of calls during a pass make one more pass. So "Reading…" ends with the
  press's own pass, even while live re-reads keep queueing behind it. A pass that throws answers false (never a
  rejection) and the pass queued behind it still runs. A failed Show older puts the scale back to the rows History holds.
- A (re)subscribe never aborts a read. A flapping channel queues one pass behind the read in flight, never a restart
  loop.

**Slimmer bar rows.** The old bar rows' params lose ten subtrees that no History builder reads, dropped by name
(`SLIM_DROPPED`): params.prompt 611 kB, run.sent 569, promptMeta 415, swap.refs 164, via 131, run.estimate 100,
run.outputs 90, swap.task 86, analysis 78, atlasKey 66. That is 2.3 MB of 5.4 MB on the team account's 1,118 rows.
The built runs are byte-equal with and without them. Both paths slim, so their data is the same.

**Sizes** (team account, local production build, 12-08):

| k | route raw | route gzip | same data unslimmed |
|---|---|---|---|
| 1 | 342 kB | 36 kB | 588 kB |
| 2 | 623 kB | 52 kB | 1,072 kB |
| 4 | 1,203 kB | 90 kB | 2,109 kB |
| 8 | 3,025 kB | 252 kB | 5,033 kB |
| 16 | 4,039 kB | 374 kB | 6,173 kB |

Measured again on 12-12, after main was merged in, route raw / gzip: k 1 346 / 36 kB, k 2 629 / 51, k 4 1,270 / 94,
k 8 3,135 / 261, k 16 3,557 / 305. Route and browser digests are equal at every k from 1 to 16.

**Merged with main (12-12).** Adam's reader changes made on main after this was built moved into read.ts with the
readers: OC3 (a child's `kept` try and an output's `step`) and RS1 (the Raw sort runs left out of History).

**Pins.**
- history-ui-golden 137/137:
  - SL1, SL2: the guard Proxy throws on a dropped path, the builds are byte-equal, the saving is pinned.
  - RD1 to RD5: k, the answer's shape, `readHistoryRoute` (ok, failed or aborted), the hook, the route's rules.
  - LS1: real tests of the queue on held passes.
  - B14, LT1, OP4, WD1, OL3 and RD4: repinned for the readers' new home and the queue.
- page-all-golden 48/48 and search-golden 63/63: repinned to read.ts.
- 7 of 7 planted faults in the queue go red.
- A browser harness, built on the audit's 283 harness, runs the real hook (`audit-1207/wave3/op11-pr1/`). It covers
  the route, a resubscribe aborted by Show older, five resubscribes during one read (one more pass), the unmount
  (aborted, no fallback), a route 500 (one direct read), and a failed press (scale put back).
