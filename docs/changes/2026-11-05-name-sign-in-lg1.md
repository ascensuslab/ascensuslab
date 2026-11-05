# 2026-11-05 · LG1 — sign in by name (`daniel`, `adam`, `rhein`, `andrei`) + the username is the person's own (Fable; one Opus agent)

**Ask.** Daniel, 2026-11-05 ~14:3xZ: "make it so i can login with daniel, adam can login with adam, rhein can login just with rhein" →
"same for andrei" (Andrei typed `andrei` at 14:2xZ and could not sign in: a bare name became `andrei@ascensuslab.com`, which only fits
the synthetic logins; the four people have GMAIL logins whose `profiles.username` is their name). ~14:4xZ: "the name should be the
username that they assign it to them freely, so username can be changed in settings for your account too".

**Decision (Fable's).** The name is resolved ON THE SERVER and only the sign-in itself learns the address — no email leaks to the
browser before a correct password; Supabase's own grant and rate limit kept. The username is the PERSON's, set in Settings, unique, and
never another login's local part on the client domain (a name must not shadow `admin`, `team`, `agent`, `poctest`).

**The slice.**
- **`POST /api/auth/sign-in { login, password }`** (public — `crossSite.isPublicApiPath`; the cross-site rule applies): `@` → itself;
  else the folded name → `profiles.username` → the person's auth email; none → `<name>@<client domain>`. The cookie server client's
  `signInWithPassword` sets the session cookies on the answer → `{ ok, email, first }` (EM2's flag). ANY refused grant → 401 "Wrong login
  or password."; 400 / 429 / 503 in words.
- **`POST /api/auth/forgot { login }`** (public): the same resolution → an anon server client's `resetPasswordForEmail` (→
  `<APP_URL>/auth/callback?next=/reset`, the token-hash link) → 200 `{ ok: true }` always; 400 / 429 / 503 in words.
- **`/login`**: the field reads **Login** ("you@example.com or your name"); the page posts to the two routes (same-origin JSON), checks only
  that the field is not empty; the EM2 branch unchanged in behaviour (the browser's recovery email + the flag cleared, on the address the
  route answered). Words: "Wrong login or password.", "Enter your email or name.".
- **Settings › Your account** (`#account`, the first box, everyone): the login email (read only) + **Username** → `PATCH
  /api/account/profile` (the person's row — `user.actorId`; the rule → 400; taken / a synthetic login's local part → 409 "That username is
  taken — pick another."; the race → 409; `forgetSession`) → "Username saved" + `router.refresh()` (the menu's name). Takes effect at the
  next sign-in. No "Display name" (profiles has no such column).
- The middleware lets the two public paths through without a session (like the Trend Hub OAuth paths); nothing else new passes.

**Files.** NEW `src/app/api/auth/{sign-in,forgot}/route.ts`, `src/app/api/account/profile/route.ts`, `src/lib/loginLookup.ts`,
`src/lib/accountProfile.ts`, `src/components/settings/AccountBox.tsx`, this file. EDIT `src/lib/auth.ts` (`resolveLoginEmailWith`; the
old `resolveLoginEmail` stays), `src/lib/crossSite.ts`, `src/middleware.ts`, `src/lib/teamStore.ts` (`authUserByEmail` exported),
`src/components/auth/{AuthPage.tsx,authCopy.ts,AuthView.tsx}`, `src/components/settings/{SettingsPage.tsx,settings.css}`, `docs/TEAM.md`,
`docs/SETTINGS.md`, the goldens.

**Gates.** tsc 0 · lint 0 errors · `login:ui-golden` 71 → 82 (repins: "Login" + its placeholder in both views, the two error words, the
page's requests) · `hardening:golden` 95 → 111 (C: the middleware's line + isPublicApiPath; E: the public routes are not session
routes; G: the routes' gates through fakes) · `team:golden` 212 → 230 (O: the profile route + the box; I: + the profile route in the
actor-site list) · `wan:golden` 7/7 · `mcp:notes-golden` 92 tools · `shell` 149 · `hub` 104 · `brand` 52 · build clean.

**Migration?** None (profiles.username exists, unique, with its CHECK). Fable walks: `andrei` + the password, `admin` by name, an email
login, a wrong password, Forgot by name, Settings › Your account (a change, a taken name, `admin`).

**Fable's part (15:1x–15:4xZ).** Daniel's addition mid-build (§6, sent to the agent): the username is the person's own, changed under Settings ›
Your account. The gates re-run: tsc 0 · login:ui 82 · hardening 111 · team 230 · shell 149.
**Walk (`design/showcase/lg1-walk.mjs`, untracked; the dev server; a login made by `login:make` for delivered@resend.dev — username
`walk.person`): 18/19, 0 console errors.** The field reads "Login · you@example.com or your name"; `walk.person` + the first password from the
email signs in THROUGH THE ROUTE → `/welcome?sent=1`, the "Choose your password" email goes and `first_password` is cleared by the browser client
(it read the route's cookies — the two things the agent could not test offline); a wrong password → "Wrong login or password." and no
navigation; the same login by email → the Feed; Forgot with a bare name → the neutral line; Settings › Your account: the email read-only and
the username prefilled, `daniel` → "That username is taken — pick another.", `admin` → the same (a synthetic login's name), `A B` → the rule in
words, `walk.two` saved → signs in as `walk.two` at the next sign-in (the email login still works); 390: the login page and the box. The one
miss: `agent` by name — the walks' account's stored password is stale (refused directly by Supabase too), so the synthetic fallback could not
be exercised live; it is pinned by login:ui-golden (`resolveLoginEmailWith`: no username → `<name>@<client domain>`) — Daniel signs in as
`admin` by name daily. Cleanup: the walk login removed.

