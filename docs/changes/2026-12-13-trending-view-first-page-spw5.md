# SP-W5 13 · The Trending view's repeat read starts its first page with the index (2026-12-13)

**Why.** GET /api/trending/view (the Trending tab's read; the cold open's since PR 355) made two rounds one after the
other. www, 80 warm reads with SP-W5 4's Server-Timing: read median 223 ms = round 1 ~132 (the light index of the
kind, 505 kB, wall in 73 of 80; chars, marks, the other kind's count beside it) + the view 7 + round 2 ~82 (the first
page's full rows, the account's copies, its saved counts, each well under 1 ms in the database: one trip each plus
payload). Round 2 needs the view's ids, so it waited for round 1. Plan: b-results/trending-view-plan.md (T1 + T2,
cleared by the audit 12-13 02:41Z).

**What (src/lib/trending/view.ts).**
- T1: per instance, the last first page each account + query was answered with (ids only; key = the account and the
  query as asked, but `since`, which picks `changed` and never the page; at most FIRST_PAGE_MAX 200 keys, the oldest
  leaving first, each at most FIRST_PAGE_TTL_MS 10 min). On a read of a remembered key, round 2's three reads for
  those ids start beside round 1 (pagePartsOf, kept settled). After the view, the early reads serve only the ids the
  fresh view keeps. The ids they missed (a changed page) are read then. An early read that failed means the whole
  page is read as before. Every answer is the read's own rows, copies and saved counts for exactly its page. Copies
  and saved stay scoped to the account in every read, and another account never starts reads from this one's page.
- T2: the other kind's count (only the summary needs it) is read beside both rounds and met at the end, so it no
  longer holds round 1. The summary is unchanged.
- Server-Timing: + `kept` (the page's ids read early, a count) and `again` (the read of the ids they missed).
- setViewDeps (the golden's fake source + database; null = getSource / createAdminClient).
Expected: a repeat read on the same instance (reload, back to Trending, the 3-min poll) ends ~round 2 (~82 ms median)
sooner. A first read, a new filter or a cold instance reads as before.

**Pins (trending-view-golden (i), 9 checks):** a first read's round 2 waits for the view; a repeat read's rows / copies
/ saved / other start before the index answers and its answer equals a cold read's (kept 60, nothing read again); a
changed page (a new reel, a copy and saved pointer written since, a changed row) reads only the missed ids and equals a
cold read; another account starts nothing early, reads scoped to it, its own answer; the key (since out, limit /
character / account in), a poll with since starts early, another limit does not; the caps (200 keys, 10 min); a failed
early read → the page read again, round 1 failing with early reads rejecting → the index's error, 0 unhandled; round 2
starts while the other count is still read, summary other unchanged. REPINS (g): the parts (+ kept, again), round 1 =
index + chars + marks with `other` settled beside it, round 2 through pagePartsOf. Plants (10, all red): no early start,
the missed ids never read, the key without the account, the key keeping since, no count cap, no age cap, early reads
not settled, a failed early read not read again, `other` back in round 1, the remembered page answered as the page.
