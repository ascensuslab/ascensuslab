# 2026-11-05 · EM3 — accounts are made internally; the team box seats EXISTING logins only (Fable — BACKEND; one Opus agent)

**Ask.** Daniel, 2026-11-05 ~07:50Z, right after EM2 went live: "ok can we instead make accounts internally for now and then we can
only add team as team once they already exists or otherwise it wont make a team member or it will only add if they accepts or something
does that make sense?"

**Decision (Fable's reading, told to Daniel).** (1) A LOGIN is made internally — by Fable, on Daniel's word, with a script that reuses
EM2's machinery (the first password, the "your login + first password" email, the first sign-in → "Choose your password"). (2) The team's
Members box adds ONLY a login that already exists — an unknown email is refused in words and NOTHING is created or sent; an existing
login gets the seat + the "You're on the team" email (as EM2). (3) An "accept" step is parked (`docs/TO_IMPLEMENT.md`), not built.

**The slice.**
- `teamStore.makeLogin(admin, { email, displayName }, appUrl)` — EM2's new-address path moved out of the box: no sending key → 503
  first; a bad email / name → 400; a login with that email → 409 "A login with that email exists."; else a first password →
  `createUser({ email_confirm: true, user_metadata: { display_name, first_password: true } })` → the profile (the first free username,
  `account_id` = the person's OWN id — a personal account, credits 0) → "Your Ascensus Lab login". A failure after the `createUser` →
  undone (the profile row, then `deleteUser`) → a failed send 502 "The email was not sent — nothing was changed. Try again.". Answers
  `{ id, username }` — the password lives in the call and the email only.
- `scripts/make-login.mts` + `npm run login:make -- --email <email> --name "<name>"`: reads `.env.local` itself (the first token per value,
  a name already in the environment wins), a service-role client without a session, `lib/teamStore` imported after the env is loaded;
  prints ONE line `login made: <email> → <username> (<id>) — the email is on its way` (exit 0), a refusal's words on stderr (exit 1), the
  usage for bad arguments (exit 2) / `--help`; the libraries' log lines (`mail: … (<Resend id>)`) on stderr; never the password.
- `teamStore.addByEmail` (POST `/api/account/members`) → the seat for an EXISTING login only: no login → 404 "No login with that email yet —
  accounts are made internally for now." (nothing written or sent); a login, confirmed or not → a live seat 409, else the seat + "You're
  on <team>" (a failed send → the seat put back, 502). `createUser` / `updateUserById` / the unconfirmed path / the race / `undoNewLogin`
  left it. The answer keeps `{ added: "existing", members, defaultCapUsd }` (`MemberAddedAnswer.added` is `"existing"` only now).
- The words: "Add to the team" · "Add someone who already has a login" · the hint "They get an email that they are on the team and find it
  in their account menu. Accounts are made internally for now." · one toast "<name> added — the email is on its way" (`invitedExisting1`
  deleted) · `noLogin` · `loginExists`. Every `data-member-*` hook unchanged.

**Files.** NEW `scripts/make-login.mts`, this file. EDIT `package.json` (the script line), `src/lib/teamStore.ts`, `src/lib/team.ts`,
`src/components/costs/MembersBox.tsx` (the toast + words), `src/app/api/account/members/route.ts` (the header comment only), the goldens
team / hardening, `docs/TEAM.md` ("The Members page" + "Making a login", "Emails (EM1, EM2, EM3)"), `docs/TO_IMPLEMENT.md` (the accept
step, parked). Untouched: `supabase/**`, `src/lib/wan/**`, `src/lib/apiRoute.ts`, `src/lib/mail.ts`, `src/lib/mailTemplates.ts`,
`src/lib/firstPassword.ts`, the auth pages (the first sign-in as EM2 built it), the switch route, the MCP, `.env*`.

**Gates (agent, 2026-11-05 08:08Z — `date -u`).** tsc 0 · lint 0 errors (27 warnings, pre-existing) · team 201 (was 182) · hardening 90 (was 89) ·
login:ui 71 · shell 126 · mcp:notes 92 tools (48 checks) · wan 7/7 · brand 52 · hub 104 · keys 108 · build clean (one build). No email
sent, no script run, no SQL — the goldens use fakes.

**Fable's part after the hand-back (08:1x–08:2xZ).** (a) The script read `.env.local` values as their first whitespace token — the brand name
"Ascensus Lab" lost its space (the first walk's email said "Your Ascensus login"); now dotenv's rule: an unquoted value runs to an inline
` #` comment, a space inside is kept (`envFrom`, the golden's fixture + pin). (b) The stale `addByEmail` comments in `mail.ts` /
`mailTemplates.ts` and SETUP §6's "Add a member" line. (c) **The TEAM tag** (Daniel, 08:0xZ: "it should also show like a tag TEAM when
clicking top right so its clear, rn it just shows Ascensus Lab, just add like Ascensus Lab [TEAM]"): `teamLineOf` answers `tag: "TEAM"`
(`TEAM_COPY.teamTag`) while the person acts in a team (`workspaces.current` ≠ their own id); the account menu draws it as a small pill
right after the identity line (`<i class="tag" data-team-tag>`, `.hl-menu .id b .tag` — uppercase, letter-spaced, a hairline ring);
shell:golden 127 (+1), team:golden 202 (+1).
**Walk (`design/showcase/em3-walk.mjs`, untracked; the dev server with `APP_URL=http://localhost:3005` + `MAIL_FROM`; the walker daniel in
the team; the person delivered@resend.dev): 26/26, 0 console errors (08:19Z).** The box refuses the unknown email in words and makes
nothing; `npm run login:make` makes the login (confirmed, the name + `first_password`, the profile `walk.person` on its OWN account, no
seat) and prints one line without the password; "Your Ascensus Lab login" delivered with the login and a `xxxx-xxxx-xxxx` password; the
first sign-in → `/welcome?sent=1` + "Choose your Ascensus Lab password", the flag off, a password set → the Feed (a personal menu: the
username, no team line); then the box seats the existing login (member, cap 5; "You're on Ascensus Lab", no password; the login untouched;
the person still personal — the team is in their menu); 409 on a live seat; removed and added back as an owner; Remove on that owner
seat only, not on the walker's own, not on the self row; "You cannot remove yourself."; the phone. Cleanup: seat, profile, login gone.
**Pushed as 4c41e47 (08:24Z) → run 41994287350 green (Vercel; the worker skipped) → the /login etag flipped 08:27:04Z → LIVE:** prod-api-session-check 7/7; the walk 26/26 against the live site (08:29Z — the real emails through Resend to the blackhole; the test seat and login removed after).
