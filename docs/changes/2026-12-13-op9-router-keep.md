# 2026-12-13 · OP9 (vii) · Pages you opened in the last 3 minutes reopen without a server trip

Daniel's yes (04:43:56Z) on "Let pages you opened in the last 3 minutes reopen without a server trip?".

**Why.** The helper's www walk of (vi) ("(vi) repeat press" in `audit-1207/wave3/walks/results-studio-open.md`) found
the limit. The client router kept a page it rendered for only 30 s (`staleTimes.dynamic: 30`, OP2). On a return after
that, the router fetched the page's payload again first, which is the trip to the function in Frankfurt (~185 ms from
the test machine, more from Bali). The Studio mounted only after it, so the kept tries could not show sooner: 541 / 386
ms kept against 397 / 384 unkept.

**What.** One line in `next.config.ts`: `staleTimes: { dynamic: 180, static: 180 }` (dynamic was 30). The comment says
why and names the lock window. `studio-open-kept` (108) pins both values and the comment; 3 planted values all turn it
red.

**Safe** by OP2's own reasoning, which the audit checked on today's main:
- No (app) page holds data that a write changes in its server render. Every list reads in the browser on mount, and a
  page remounts on every visit.
- The server work pages do is stable or a redirect: dubbing's gate, feed's trashReady, o/[labId] and playground.
- `router.refresh()` (account name, sign-in, sign-out) still drops the cache.

**The lock window.** A cached return makes no server request, so the middleware's account check runs at the next page
the router has to fetch. A locked account may move between pages it saw in the last 3 minutes, where before it was
30 s. Every /api route still refuses it at once, so those pages read nothing new.

**Proof.** After the merge, the helper runs a before/after on www: a return after 60 s to the Studio, Library, History
and Trending.
