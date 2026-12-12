# 2026-12-12 · OP9 M2 · A page view after a pause no longer waits for the account lock check

**His word.** On the audit's card (13:07Z) "Let pages open without waiting for the account lock check?", he picked "Check in
the background". The text he read: pages opened after a pause show about 0.4 s sooner; a locked account can open one more
page of its own; every save, generate and server read is refused at once.

**What.** `src/lib/mwLock.ts`, used by the middleware on page paths (never `/api`):
- no entry for the person in this isolate → the `profiles.is_active` read runs in the request, as before (deactivated →
  307 `/login?error=deactivated`);
- an entry under 15 s → no read, as before;
- an entry 15 s or older → the page goes on at once; the read runs after the answer (`event.waitUntil`) through a
  plain REST fetch with the access token taken in the request. No session refresh and no cookie write happen after the
  answer. Active renews the entry. Deactivated **deletes** it, so the next page view blocks on a real read and gets the
  307. An error or no row changes nothing (fail open, as before). One re-check per person is in flight at a time.

**What changes for the kill switch.** After an account is switched off, a page view in an isolate that saw it more than 15 s ago
goes through once (a page shell; every `/api` route refuses at once through `requireActiveUser`). The next page view
in that isolate is a 307. Page views inside the 15 s entry pass as before. A page view that starts while the ~170 ms
re-check is still running also passes; prefetches count here.

**Why.** +0.42 s on a page view more than 15 s after the last (helper, `audit-1207/wave3/walks/mw-hop.md`). That covers most
of his page views.

Golden: `npm run mw-hops:golden` (19). It covers lockStep's branches, one re-check in flight, renewed on active,
deleted on deactivated, unchanged on an error and on a throw (never rejects), the locked-account sequence (one more
page, then a 307 on every page view), the REST read's URL and headers (his token, no cookie), and the middleware's
branches as written. 10 planted faults each turn it red.

**Also (the audit's read of M1).** SETUP.md's Supabase step now carries the signing-key rotation rule from
`src/lib/supabase/jwks.ts` (remove a revoked key from that file in the same hour), so whoever rotates keys sees it.
