# 2026-11-09 · EM4 — the Members box invites by email: a login is made when there is none (Fable — BACKEND; one Opus agent)

**Ask.** Daniel, 2026-11-09: "they need to have the option, THROUGH the app in the settings to add people to the team, and even if they
dont have an account they should be able to just add email and they will recieve an email invitation to the team and in the email they
will get a password and then they will be able to change the password". Brief: `opus5-changes/2026-11-09-invite-by-email-em4/BRIEF.md`.

**Decision.** EM4 reverses EM3's rule of 2026-11-05 ("accounts are made internally for now"; the box refused an unknown email with 404)
and brings EM2's new-address path back into the box — WITHOUT EM2's "unconfirmed login" branch: a login that exists, confirmed or not,
stays on EM3's existing path (the seat + "You're on <team>", the login never touched). `npm run login:make` stays, for a login with no
team. No accept step (still parked, `docs/TO_IMPLEMENT.md`).

**The contract** (`POST /api/account/members { email, display_name, role, daily_cap_usd? }` → `teamStore.addByEmail`):
1. No sending key → 503 "Email is not set up on this server.", nothing read or written (unchanged).
2. A login with that email → EM3's path exactly: a live seat → 409; else the seat + "You're on <team>" → `added: "existing"`; a failed
   send puts the seat back → 502.
3. **No login (new):** a first password → `auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name,
   first_password: true } })` → the seat → the profile (`account_id` = THE TEAM, the first free username, credits 0) → ONE email, the
   invitation → `{ id, added: "new" }`. `createUser` says "already there" (a race) → listed again → path 2. Anything after the
   `createUser` fails → undone, best effort, logged and never thrown, in order: the seat, the profile row, the login → a failed send
   502 "The email was not sent — nothing was changed. Try again."; anything else rethrown as it is (500). The first password lives in
   the call and the email only — never in the answer, a log line or an error.
4. The route hands on the inviter's name (`owner()` → `user.actorName`) for the email; its log line keeps its shape (ids + the path).
5. `makeLogin` keeps its answers and the script its output byte for byte; it and the box share the login itself (`createFirstLogin` —
   the first password + the `createUser`, a private helper; the caller's label keeps each one's error / log prefix: "login make" /
   "team add").

**The invitation** (`mailTemplates.inviteEmail`, the access email's frame): subject "You're invited to <team>"; title "You're invited";
"Hi <name>, <by> added you to **<team>** on <brand>. Sign in with:" — no inviter → "you were added to …"; the team's name equal to the
brand's (trimmed, case-blind) → " on <brand>" dropped; the Login / First password block; Sign in; "After your first sign-in we email you
a link to choose your own password."; the text part the same; every value escaped. `teamEmail` takes the same "names equal" rule. The
first sign-in (`first_password` → "Choose your password" + `/welcome?sent=1`) is EM2's, untouched.

**The words** (`TEAM_COPY`): `inviteTitle` "Add someone by email"; `inviteHint` "They get an email. No login yet? We make one and send a
first password."; `invitedNew1` "<name> invited — the email is on its way" (the box picks it when `added` is "new"; `invited1` stays for
"existing"); `noLogin` gone (nothing reads it); `loginExists` stays (makeLogin). `MemberAddedAnswer.added` = "new" | "existing". No
password field and no password value in the box, the answer or the browser; no new UI element.

**Files.** EDIT `src/lib/teamStore.ts` (createFirstLogin, the new path, undoNewLogin, makeLogin on the helper, the comments),
`src/lib/mailTemplates.ts` (inviteEmail; teamEmail's names-equal rule), `src/lib/team.ts` (the words, `MemberAddedAnswer`),
`src/app/api/account/members/route.ts` (owner() hands on `actorName`; the call; the header comment),
`src/components/costs/MembersBox.tsx` (the toast by `added`, the answer type, the comments), `src/lib/mail.ts` (the head comment only:
"three" emails), `scripts/team-golden.mts`, `scripts/hardening-golden.mts`, `docs/TEAM.md`, `docs/SETTINGS.md`,
`docs/TO_IMPLEMENT.md`, `docs/CHANGELOG.md`; NEW this file. Untouched: `scripts/make-login.mts`, `src/components/auth/**`, the auth
routes, `src/lib/apiRoute.ts`, `src/lib/firstPassword.ts`, CSS, `supabase/**`, `src/lib/wan/**`.

**Goldens.** `team` 283 → 301 (1 replaced, 18 added): EM4 REPINS — the form's title, the hint (its "first password" words are the only
ones in the box), the refusal under the form pinned on alreadyOnTeam (noLogin gone), the toast by `added`, the route's call with the
inviter's name, the 404 check → the new path's checks, the words, the store's signature and shape. NEW — the new path's order
(createUser → seat → profile → send) and writes, the invitation's content, no password in the answer or the logs, an owner / no-role
add, the race to the existing path (and the race that finds nobody → 500), a refused address → 400, the undo order on a failed send
(seat, profile, login) and on any other failure, makeLogin's answers on the shared helper (409, no seat, its own error words),
inviteEmail (subject, title, the four sentence variants, the credentials, escaping, the text), teamEmail's names-equal rule, the box's
code holds no password. `hardening` 129 → 130: EM4 REPIN `MemberAddedAnswer` = "new" | "existing"; NEW — the store's first password goes
to createUser and the two emails only.

**Gates (agent, 2026-11-09 23:0xZ — `date -u`).** tsc 0 · lint 0 errors (27 warnings, pre-existing, none in these files) · team 301/301
· hardening 130/130 · shell 149/149 · login:ui 90/90 · wan 7/7 byte for byte (+ 7/7 upload orders, 24/24) · mcp:notes 48/48 (92 tools).
Not run by the agent (Fable's, after review): `npm run build`, the walk. No email sent, no login made, no SQL — the goldens use fakes.

**Fable's part (2026-11-09 23:1x–23:45Z).** The diff reviewed. One glue edit: the seat names are lower-case ("daniel", "admin"), so the
invitation capitalises the inviter's first letter — "Admin added you to Ascensus Lab." (`inviteEmail`; + 1 golden check → team
**302/302**). `docs/BRAND.md` and `SETUP.md` said "two emails" — now three. Gates again on the final tree: tsc 0 · lint 0 errors · team
302 · hardening 130 · shell 149 · login:ui 90 · wan 7/7 · mcp:notes 48 (92 tools) · `npm run build` clean (no Turbopack warnings block).
**The walk 28/28, 0 console errors** (`design/showcase/em4-walk.mjs`; the dev server, the production data, as the `admin` owner seat):
the box and the form's words; an address with no login → listed, the toast "invited", the seat (member, cap, added_by), the login
confirmed with `first_password`, the profile acting in the team; the invitation read back from Resend (delivered; the subject, "Admin
added you to Ascensus Lab.", the login + a first password, ONE email); the first sign-in → `/welcome?sent=1` + "Choose your Ascensus Lab
password" → an own password → the Feed IN THE TEAM (the menu "Walk Person · Ascensus Lab [TEAM]", Member); a member seat → 403 on GET
and POST, no login made; the seat removed and added again → the toast "added", "You're on Ascensus Lab" with no password and no " on
Ascensus Lab", the login untouched; 409 / 400 in words; 1440 dark; 390. The test login, its profile and its seat are deleted at the
end (0 rows left); the team's Activity keeps the walk's rows (admin · Added / Removed a member, 2026-11-09 23:3x–23:4xZ). Three runs:
the first clicked nothing (0/16 — its waits were too short for the slow dev server, the box had not loaded), the second 23/26 (the
Feed's first render outlasted a 15 s wait; one network failure reading Resend), the third 28/28 with longer waits and a retry.

**Cancelled the same evening:** "Remove access" (a second action switching the login off) — proposed by Fable, dropped on Daniel's "yes
ok just remove from team is fine": the keys are the account's (no app-level key), so a removed person generates nothing; Remove is unchanged.

**Beside it:** `supabase/team-2026-11/15-daniel-adam-owners.sql` APPLIED 22:49:27Z (ffbe7b7) — daniel and adam are owner seats; and one
member (`simon`) was added by hand at 23:10–23:12Z with the committed code (`login:make` + `addByEmail`), before this slice was done.

**Migration?** None.
