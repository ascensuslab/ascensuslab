# 2026-12-12 · OP9 · The page's hooks read the signed-in person from the session's token, not from /auth/v1/user

**What.** `cachedUser()` (src/lib/useUser.ts) answers through `sessionUserOf`: `getClaims` on the session's access
token, its signature checked in the browser against the committed public keys (`claimsOptions()`, the same
`src/lib/supabase/jwks.ts` the middleware and the (app) layout use since M1). Only when the claims cannot be read or
checked (no session, an expired or wrongly signed token, a key the JWKS fetch does not find, no WebCrypto) is the auth
server asked (`getUser()`), and its answer stands. It answers a `SessionUser` (`{ id, email? }`): every caller uses
only those two (the Realtime filters and reads: the id; the credits' menu: the email).

**Why.** Every signed-in document load made one GET /auth/v1/user before its Realtime channels opened: 0.75–0.99 s on a
cold History open (the audit's measurement), and since NT1 (#340) the running-jobs tray asks it on every page. The
check proves nothing the token's signature does not: every read and channel still goes out with that token, and RLS
and Realtime check it again on the server.

**Measured.** Harness (next start + fake Supabase), one document load each, browser requests counted:

| page | before (main d093d60) | after |
|---|---|---|
| /studio, /history, /feed, /playground | 1 × /auth/v1/user | 0 × /auth/v1/user |

The harness's project is not pinned in jwks.ts, so there each load fetches the JWKS once instead. On production the key
is pinned: 0 requests (the golden's case A).

**Pins.** `session-user` 13, new: a real auth-js client on a fake network with ES256 keys made in the golden.
- A token signed by the pinned key gives `{ id, email }` with 0 requests.
- A token signed by another key under the pinned key's id is refused by `getClaims`. The server is asked once, and its no stands.
- An expired token is refused the same way.
- Signed out: null, 0 requests.
- A key that is not pinned is found with one JWKS fetch and no /user.
- When the JWKS fetch fails, the server's yes stands.
- No email gives `{ id }`. Both checks throwing gives null.
- Wiring: the keys default to `claimsOptions()`; `getUser` appears once, as the fallback; the tray, the rows channel and the credits all go through `cachedUser()`.

Plants red:
- expired tokens accepted;
- no fallback;
- keys not passed;
- the session's user taken unchecked.

**Checked while here (the tray's Realtime for a manager).** The tray's channel filters `started_by` = the person. The
`workflow_runs` read policy is `user_id = acting_account_id()`, the ACCOUNT the person acts for, not their own id. So a
manager's INSERT events (rows of the account, started by them) pass the policy and arrive. 2,031 of 3,158 runs were
started by someone other than the account (the newest one today). NT1's behaviour is not changed.

## Two notes from the review of #341 (the early flush), written down here as asked

1. Pages that redirect or call notFound after their own reads (/?reuse=, /history/[run] and [item], /runs/[id],
   /playground/[...id], /dubbing, /o/[labId]) used to answer a real 307 or 404 on main only when their read beat the
   layout's two steps. Now they do so only when it beats the profile step. Otherwise they become a streamed redirect
   (200 + meta refresh) or a 200 not-found, as /playground?run= already was through (app)/loading.tsx. On such a
   document the root boots may fire one read that is then thrown away. Accepted.
2. A profile read past 3 s gives a manager the own-account owner seed for that one load, the same as main's
   error path.
