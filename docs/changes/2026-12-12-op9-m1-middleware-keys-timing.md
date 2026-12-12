# 2026-12-12 · OP9 M1 · The session check needs no key fetch, and the edge says what it spent

**What.**
- `src/lib/supabase/jwks.ts`: the production project's **public** signing keys, committed and keyed by project ref.
  `claimsOptions()` passes them to `getClaims` in the middleware, the (app) layout and the API gate
  (`apiRoute.claimsOf`). auth-js 2.110 looks in the passed keys first, and uses its 10-minute cache and the network only
  for a key id it does not find there. A new key after a rotation still verifies, with one fetch, as today. Another
  project (staging, local) has no entry and fetches as before.
- `src/lib/mwTiming.ts` + the middleware: page answers (documents and RSC, never `/api`) carry
  `Server-Timing: mw-claims;dur=…, mw-active;dur=…|desc="cached"|"none", mw-region;desc="<VERCEL_REGION>"`.

**Why.** The middleware runs at the edge near the visitor (Singapore for him) and its hops cross to Frankfurt. The key fetch runs
once per 10 minutes per isolate, about 170 ms warm and 500 ms on a new connection from SEA. The lock check's read
costs +0.42 s on a page view more than 15 s after the last one (helper, `audit-1207/wave3/walks/mw-hop.md`). This PR takes
the first one off and makes both visible in his own DevTools. The lock check's timing does not change here (M2 does).

**Rotation rule.** When a signing key is **revoked** in Supabase, remove it from `jwks.ts` in the same hour: a listed key
keeps verifying until removed (today's cache would drop it within 10 minutes). Adding a new key is optional.

Golden: `npm run mw-hops:golden`. A real ES256 token, signed by a key generated in the test, verifies with no
network; an unknown kid is fetched once; a bad signature is refused; the header's text; `/api` is never timed; wiring.

**Also (the audit's read).** hardening-golden E listed `studio/seedance-creative` as ungated: a false positive. The route goes
through `runSystemRoute` → handlers' `session()` → `d.requireUser()` = `apiRoute.requireUser` → `assertActive`. GATE_HELPERS now
names `runSystemRoute` together with what must stay true (that chain, written out). A route that hands it a 4th
argument (deps that would replace requireUser) is not counted as gated. A planted plain route stays listed. E is green
(126/126). Four planted faults in the chain each turn it red.
