# 2026-11-05 · EM2 — the first password: the owner adds the login, the person gets their login + a first password by email, the first sign-in sends "choose your password" (Fable — BACKEND; one Opus agent)

**Ask.** Daniel, 2026-11-05 ~01:50Z: "the process should be that we make the account internally with their email and then they
recieve an email that they have access with a premade password and their login email ofc and then once they login for the first time
they will recieve email to change their password." It replaces EM1's invite link (`inviteUserByEmail` → `/welcome`) and EM1's sign-in
link for an existing login (`signInWithOtp`). `/welcome`, `/reset`, Forgot your password, `/auth/callback`, `/auth/confirm` stay.
Then Daniel removes his `daniel` owner seat and adds the gmail again (the existing path) and adds a `+alias` of it (the new path).

**Decision (Fable — the one rule change).** Supabase Auth keeps sending the TOKEN emails (recovery, magic link, confirmation, email
change — its templates over Resend's SMTP). The APP now sends exactly two emails of its own through Resend's HTTP API — "Your
Ascensus Lab login" (the login + the first password) and "You're on <team>" — from ONE module, `src/lib/mail.ts`, with a sending-only
server key `RESEND_API_KEY` (Fable sets it on Vercel + `.env.local`; never `NEXT_PUBLIC_`). No mail package: one `fetch`. Nothing else in
src names Resend (the team golden checks).

**The slice.**
- `POST /api/account/members` (same body, same gates) → `teamStore.addByEmail`: no key → 503 "Email is not set up on this server."
  before anything is read or written; a new address → a first password (`lib/firstPassword.ts`: 12 of `abcdefghjkmnpqrstuvwxyz23456789`,
  `crypto.randomInt`, `xxxx-xxxx-xxxx`) → `createUser({ email_confirm: true, user_metadata: { display_name, first_password: true } })`
  → the seat → the profile → the access email; an unconfirmed login (an EM1 invite never finished) → `updateUserById` instead; a
  confirmed login → 409 on a live seat, else the seat (a removed one comes back) → the team email, its password and metadata never
  touched. A failed send → 502 "The email was not sent — nothing was changed. Try again." and the add undone (a new login: the seat,
  the profile, the login, in that order; otherwise the seat put back as it was). The answer `{ added: "new" | "existing", … }` never
  carries the password; no log line does.
- The first sign-in (`AuthPage`): `firstSignInNext(user)` — `first_password === true` → `resetPasswordForEmail` (Supabase's branded
  recovery email = "choose your password") + `updateUser({ data: { first_password: false } })`, both best effort → `/welcome?sent=1`
  ("We emailed <email> a link to choose your own password. You can also set it right here."); else the Feed.
- Owner seats can be removed: `removeMember` takes any live seat; DELETE refuses the account's self row (ownerFixed) and your own seat
  ("You cannot remove yourself."); the box shows Remove on every live seat but those two.
- The words: "Add a member" · "Add someone to the team" · "Add" · the toasts; EM1's `tooManyInvites`, `inviteMember`, `setInviteAnon`,
  `OtpClient`, `createAnonClient` deleted.

**Files.** NEW `src/lib/mail.ts`, `src/lib/mailTemplates.ts`, `src/lib/firstPassword.ts`. EDIT `src/app/api/account/members/route.ts`,
`src/lib/teamStore.ts`, `src/lib/team.ts`, `src/components/costs/MembersBox.tsx`, `src/components/auth/{AuthPage.tsx,PasswordPage.tsx,
AuthView.tsx,authCopy.ts}`, `src/app/welcome/page.tsx`, `src/lib/supabase/server.ts` (createAnonClient out — nothing imports it), the
goldens team / hardening / login-ui, `docs/TEAM.md` ("The Members page", "Emails (EM1, EM2)"), `docs/BRAND.md`, `SETUP.md` §6. Untouched:
`supabase/**`, `src/lib/wan/**`, `src/lib/apiRoute.ts`, the switch route, the Studio, Trending, the MCP, `.env*`.

**Fable's part (not code; 2026-11-05 02:0x–02:4xZ).** A sending-only Resend key `app-mail-2026-11` (restricted to the `ascensuslab.com`
domain, minted by API) set as `RESEND_API_KEY` on Vercel (production + preview, sensitive) and in `.env.local`; the two lines in
`.env.local.example` (`RESEND_API_KEY=` server only · `MAIL_FROM=` optional — a dev server's apex is `localhost`, so the walk's server runs
with `MAIL_FROM="Ascensus Lab <noreply@ascensuslab.com>"`); the recovery template reworded to "Choose your password" (subject "Choose your
Ascensus Lab password" — it is the first sign-in's email now too). **Fable's glue after the hand-back:** the default sender's name made bare —
`Ascensus Lab <noreply@ascensuslab.com>` (Resend's API refused the quoted form on the first walk: 422 "Invalid `from` field" — the rollback then
did its job: 502 "nothing was changed", no login left by the route); the golden's pin and three doc lines follow.

**Gates (agent, 2026-11-05 02:2xZ).** tsc 0 · lint 0 errors (27 warnings, pre-existing) · team 182 (was 159) · hardening 89 (was 85) ·
login:ui 71 (was 64) · shell 126 · mcp:notes 92 tools (48 checks) · wan 7/7 · brand 52 · hub 104 · keys 108 · build clean.
The walk (the real emails to `delivered@resend.dev`, `GET /emails/{id}` for the html) is Fable's.
**Walk (Fable, `design/showcase/em2-walk.mjs`, untracked; the dev server with `APP_URL=http://localhost:3005` and `MAIL_FROM` set; the
walker = daniel.bartolic@gmail.com acting in the team; the person delivered@resend.dev, Resend's blackhole — the emails read back through
`GET /emails/{id}`): **32/32, 0 console errors** (02:3xZ). Add a member → the seat (member, cap 5), the login confirmed with the name and
`first_password: true`, the profile `walk.person` acting in the team; the access email delivered from noreply@ascensuslab.com with the login
and a `xxxx-xxxx-xxxx` password in text and html, the icon and the Sign in button; the first password signs in → `/welcome?sent=1` ("We emailed
delivered@resend.dev a link to choose your own password…", the name prefilled) and "Choose your Ascensus Lab password" delivered within
seconds, `first_password` false; a password set there → the Feed, the menu "Walk Person · Ascensus Lab · Member"; the own password signs in,
the first one is refused; a second sign-in → the Feed with no further email; the recovery link → `/reset` → the new password signs in. The
existing path: the seat removed (the person back on their personal account) → added again as an OWNER: the seat back, "You're on Ascensus
Lab" delivered naming the team and the login, no password, the login's password and flag untouched; Remove shown on that owner seat, not on
the walker's own, not on the team's self row; removing yourself → 400 "You cannot remove yourself."; the other owner seat → 200; added back
as a member → 200, again → 409. The phone: the Add form, `/welcome?sent=1`. Cleanup: the seat, the profile, the login removed; the team's
three seats as before. Lesson: `generateLink({ type: "magiclink" })` for an address with no login CREATES one (unconfirmed, empty) — the
walk's phone step now refuses to run without a person; the first run's stray row was deleted by SQL.
