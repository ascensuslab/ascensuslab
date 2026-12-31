# 2026-12-31 · CL1 — old trend files become their small version (the Cloudflare bill)

**Asked.** Bartolic, 2026-12-30/31: "we need to get 10$ monthyl"; "is there a way to just have a limit … and we just delete
them? So we don't have to say all of it all the time … let's just go with 30 days."

**Measured (the whole bucket listed 12-30, 1.07 million files, 1,339 GB with the backup bucket).** The followed profiles'
library is 1,010 GB: 780 GB of reels, 131 GB of `_p.mp4`, 79 GB of carousel pictures. December added 317 profiles = 279 GB.
In a month about 2,600 of the 217,000 reels were opened. The `_p.mp4` beside each reel is its full length at 360 × 640 with
sound (100 pairs checked: same length, same sound), 0.6 MB instead of 3.7; three of 209,787 were read in a month.

**Decision.** Not a delete but a swap at the same address: an old reel answers its 360p version, an old carousel picture a
640 px one. Nothing goes blank in the Lab or in Trend Hub, no address changes, no database write, no new screen. Without the
keep list it is 192,000 reels (706 → 120 GB, the `_p` files gone with it) and 163,000 pictures (74 → about 8 GB). With the
second copies under `trending/` gone too (209 GB, a separate step) the storage lands near 430 GB, about $6.30 a month.

**Kept whole.** Saved · used in a run · the team's picks · the tutorial's pictures. "Opened lately" is not known to the app
(Cloudflare's own log says it, 31 days back): the first run takes that list through `keep`, the daily one does not.

**Can't be undone.** The full-quality file is gone once swapped (the agency's old bucket no longer answers). So it is off
until `TREND_SHRINK=on`, and before the first run: both owners' word, the key list (`npm run trending:shrink -- --list`).

**Files.** `src/lib/trending/shrink.ts` (the rule, pure) · `shrinkRun.ts` (the work) · `src/trigger/trendingShrink.ts` (daily,
06:30 UTC) · `scripts/trending-shrink.mts` · `scripts/trending-shrink-golden.mts`.

**Not in this slice.** The second copies under `trending/` (their rows have to point at `trends/` first) and why they are made.

**Migration?** None.
