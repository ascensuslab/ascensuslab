# 2026-12-08 · OP11 · History reads its chunks 4 at a time; its row links stop prefetching

**Measured first** (production build, `next start`, admin, 1440, CDP trace + network timings; Show older presses 3-5).
The 4 s was not drawing. It was History's outputs read: 12 chunks of 120 run ids, one after the other, each ≈ 250-400 ms
of round trip (an index read of a few ms on the database). The children and the reels' handles were read the same way.
Main-thread long tasks were 0.1-1.6 s (PR B: rows near the screen), picture decode 20-80 ms.

**Change.** `readInLanes` (src/lib/parallel.ts): every chunk, 4 at a time, the answers joined in chunk order (the same rows
in the same order as the sequential read). A throw stops new chunks; the error is the first failing chunk's, as before.
History's outputs, children, opened batches' outputs and reel handles use it (`readChunks`); the reel handles still stop
at the first failed chunk, and are read alongside the children and outputs. Every `<Link>` on a History row is
`prefetch={false}`: a Show older drew up to 32 Open in Studio links, each an RSC request for a page nobody asked for.

| Show older (rows) | List before → after | Board | Strips |
|---|---|---|---|
| 240 → 480 | 2.26 s (net 2.09) → 1.77 (1.59) | 2.26 → 1.78 | 2.43 → 1.48 |
| 480 → 1,273 | 5.53 (5.24) → 2.50 (2.16) | 5.84 → 2.52 | 5.58 → 2.72 |
| 1,273 → 2,018 | 6.16 (5.88) → 3.39 (3.06) | 6.31 → 2.80 | 7.09 → 3.15 |

Requests per press (480 / 1,273 / 2,018): Supabase GETs 9 / 20 / 25, each with its own preflight (unchanged); RSC
prefetches of /studio 6 / 32 / 18 → 0.

**Not in this PR (named for the audit):**
- Show older is a full read: every run, child, output and old bar row is read again. Passing the last read (`prev.wf`,
  as the live refresh does) would read only the added runs' outputs (480 → 1,273: 7 chunks instead of 12), but the runs
  list and the bar rows would still be read again.
- Every chunk pays its own preflight: the preflight cache is per URL (max-age 3600) and each chunk's URL holds its ids.
  One fixed address (an rpc with the ids in the body: one preflight an hour) or a same-origin route (none, and one
  request) saves about one round trip per chunk round.
- The old bar rows' read selects all of `params`: 1,118 rows on the team account, read again on every press once the
  page covers them, 2.4 MB raw (≈ 1.1 MB on the wire, ≈ 1.2 s). Of that, run is 1.5 MB, prompt 0.6, promptMeta 0.4,
  swap 0.4, job 0.3 and swapOutputs 0.25. A slim select needs every path that barWorkflowOf, barMoney (rowUsd / Wan /
  upscale), groupCarousels, barUrls and studioTargetOf read, which is not a small change.

**Pins.** page-all-golden: readInLanes (order with answers out of order, peak = limit, empty, a failed page read as
empty, the first failing chunk's error, no new chunk after a throw, limit 1 = sequential); History's four chunk reads
through readChunks, no sequential chunk loop left, the reel handles' stop rule; every History row link prefetch={false}.
