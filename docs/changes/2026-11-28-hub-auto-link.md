# 2026-11-28 · HA1 · Trend Hub linked automatically (no click)

**Status 2026-11-28 04:13Z:** pushed (18ecd5e, 568d5f2), NOT live — the Action's Vercel step refused the commit author (`adam.mgmt.pro@gmail.com` is not a member of the Vercel team). Ships with Daniel's next push to main. The CRM's silent mode is already live (checked: `prompt=none` without a CRM session → `error=login_required` back to the callback).

**Why.** Adam (owner): anyone added on Ascensus Lab whose email already has a CRM account should be linked to Trend Hub with no
click. Linking server-to-server on the email alone was refused on 2026-11-01 as a security weakening, and is NOT built: no shared
key, no "acting user" header. Instead the browser makes the same trip as Settings' "Connect my CRM account", silently, with
standard OIDC `prompt=none` + `login_hint`. The CRM's session in that browser is what counts, and its email must be the Lab's.

**The contract with the CRM** (Adam's agent built the CRM side; live before this ships). The Lab adds
`prompt=none&login_hint=<the person's own Lab email>` (trimmed, lower-cased) after the existing authorize parameters. The CRM answers
at once and never shows a screen:
- `code` + `state` → linked;
- `error=login_required` → no CRM session in this browser, or the CRM session's email ≠ `login_hint`;
- `error=access_denied` → no CRM account / no Trend Hub / the « Ascensus Lab » switch off;
- `error=interaction_required` → any other case (a client the CRM does not trust for silent requests).

**What.** `src/lib/trending/hubAuto.ts` (pure, edge-safe; `safeReturnTo` moved there unchanged, `hubOauth.ts` re-exports it):
- **The trigger (`src/middleware.ts`)**: a signed-in person's top-level page load (GET; `Sec-Fetch-Dest: document`, or
  `Sec-Fetch-Mode: navigate` without Dest; not an RSC / router fetch, not a prefetch / prerender; not /api, /login, /signup, /auth,
  /reset, /welcome, /_next, /.well-known or a file) with NO `rs_hub_auto` cookie → 302
  `/api/agency/oauth/start?silent=1&return=<path+query>`. The signal is the session read the middleware already makes (getClaims);
  no database call is added. The session cookies a refresh just set ride on that redirect.
- **start?silent=1**: no session → straight back (never /login), `tried` 1 day · already connected → back, `connected` 30 days ·
  the connection unreadable, Trend Hub not configured, not the callback's host (a dev server or a preview: the CRM answers production
  only), no email, no key secret → back, `tried` 1 day · else → the authorize URL + `prompt=none` + `login_hint` = the PERSON's auth
  email (the actor, not the team account), `silent: true` in the sealed `rs_hub_oauth` cookie, and `tried` 1 day on that same redirect
  (a failure anywhere after it can never loop). Every way back goes to the page's own host (not `APP_URL`, which a dev server's
`.env.local` sets to production) with one log line.
- **The callback**, when the seal says silent — always back to the page, never a notice, one log line: linked → the pair saved
  exactly as today, `connected` 30 days · `login_required` → `tried` 1 day · `access_denied`, `interaction_required` or anything else
  (a state mismatch, a failed exchange, no session) → `tried` 7 days. A button connect is unchanged, except that its success also
  sets `connected` 30 days.
- **Disconnect** → `off` for 365 days: never relinked automatically in that browser. The Settings button still works and sets
  `connected` again.
- **Settings › Trend Hub**: one more line: "Linked automatically when your Lab email has a CRM account with the Ascensus Lab switch
  (not after a Disconnect)." (`HUB_COPY.auto`).

**The cookie** `rs_hub_auto`: Path=/, httpOnly, SameSite=Lax, Secure in production; values `connected` / `tried` / `off`. Any value
present = the middleware never redirects.

**The email check.** The CRM's token answer carries no email (access_token, token_type, expires_in, refresh_token, scope), so the Lab
has nothing to compare: the match is the CRM's, which answers prompt=none with a code only when its session's email IS the
`login_hint` (case-blind).

**Limits.** The marks are per BROWSER (no database flag, so no migration): a Disconnect in one browser does not stop another
browser where the person is signed in to the CRM from relinking. A Lab user with no CRM account passes through the CRM's authorize
URL once a day per browser (`login_required` → 1 day), and their Lab email reaches the CRM as `login_hint`. Several
tabs loading at the very same moment each start a try and only the last seal survives: the tab that carries it links (or not), the
others come back quietly with `tried` 7 days or land on Settings with the usual "The connection failed" notice.

**Client accounts never go** (Fable, 2026-11-28): a session email ending `@clients.ascensuslab.com` (case-blind; also
`BRAND.clientEmailDomain`) is never agency staff, so `start?silent=1` sends it straight back with `rs_hub_auto=off` for 365 days: no
CRM trip, no `login_hint`, no database read (`isClientEmail` in hubAuto.ts).

**For Daniel / Fable.** Nothing to apply: no SQL, no new env name, no new route, no MCP change.

**Files.** `src/lib/trending/hubAuto.ts` (new) · `src/lib/trending/hubOauth.ts` · `src/middleware.ts` ·
`src/app/api/agency/oauth/{start,callback,disconnect}/route.ts` · `src/components/costs/HubConnectBox.tsx` ·
`scripts/hub-golden.mts` (M; L repinned: the seal gains `silent: true` for the silent try only) · `scripts/hardening-golden.mts`
(C, HA1) · `docs/TRENDING.md`.

**Gates.** hub:golden 134/134 · hardening:golden 129/130 (the one failure, J's wardrobe `{ id }` delete, fails the same on HEAD
before this change) · wan:golden 7/7 · team:golden 300/302 (both failures, E and M EM4, fail the same on HEAD). tsc / lint / build
not run on Adam's Mac (memory); the walk needs the live CRM (production callback only).
