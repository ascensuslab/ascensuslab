# SR2 · Settings: Team, and invites that wait for the person (2026-12-15)

**Ask (Bartolic, 2026-12-15):** the Settings mock-up (https://claude.ai/artifact/JzYgNqQasokNZsLkwK9jNh), OK'd at 15:07Z, and for
this part: *"managing the members, adding new, sending invites and so on — that part needs to be good and sound logic"*. The rules
he approved: an invite is email + name + role (+ a manager's cap) and the person waits under "Waiting to join" until they open the
link and sign in; the email carries a join link, never a password (once, 7 days; Resend makes a new link, Cancel kills it); a new
person picks a username + password, an existing login signs in; the same email twice → refused (on the team) or Resend (invited);
Owner = keys + team, no cap, Manager = content + a daily cap ($25, midnight UTC); nobody changes or removes themselves, the team
keeps an owner; Remove ends access at once, the work stays signed, Add back restores role and cap; every change is in Activity.

**The section** (`settings/team/TeamSection.tsx` + `team.css`; EM4's `costs/MembersBox.tsx` deleted, `costs.css` keeps only
`.mb-bad`): the head "Team · 6 people · 2 waiting to join" + the black Invite; **Members** (Find someone; Person · Role · Today ·
Daily cap · Last active · ⋯ — Change role › Owner / Manager, Set daily cap, Send password reset, Export their activity, Remove from
team); **Waiting to join** (Resend invite, Copy invite link, Change role or cap, Cancel invite; Expired tagged); **Removed** (closed;
"Was a manager · $100 a day · removed 12 Nov by Daniel" + Add back); the foot "Daily caps reset at midnight UTC. Owners are never
capped.". Your own row shows the role as text and has no Remove. The phone: 64 px rows opening a bottom sheet. The Invite dialog:
Email, Name, Role (two cards), the cap for a manager; a 409 "already invited" offers Resend instead.

**The server.** One gate, `lib/teamGate.requireTeamOwner({ inTeam })` (on `requireActiveUser`: a manager 403, a personal account
403 for every write; the GETs answer anywhere). Routes (each write its own path, so Activity names it): `GET/PATCH/DELETE
/api/account/members` (EM4's POST — the seat at once with a first password — removed), `PATCH …/members/role`, `POST
…/members/restore`, `POST …/members/reset`; `GET/POST/PATCH/DELETE /api/account/invites`, `POST …/invites/resend`, `POST
…/invites/link`; PUBLIC `POST /api/invites/accept` and the page `/join/[token]` (`JoinPage` / `JoinView`, the login page's frame;
noindex, no-referrer). The store `lib/inviteStore.ts`; the pure words and shapes `lib/invites.ts`; the email
`mailTemplates.joinEmail` (no password). The rules live in `teamStore` (role: never your own, never the team row, never the last
owner — checked before AND after the write for two owners at once; remove: the same, + `removed_by`; restore: the same seat, role,
name and cap). The token: 32 random bytes, only its sha256 stored; the accept claims the invite by compare-and-swap (once) and undoes
its steps in reverse on any failure. Nothing logs the token, the password or the address (`mail.ts` no longer logs the address).
Detail: `docs/TEAM.md` "The Members page" and "Invites (SR2, 2026-12-15)".

**The migration** `supabase/team-2026-12/01-account-invites.sql` (idempotent: `account_invites`, its open index, RLS with no
policy, `account_members.removed_by`) was **APPLIED 2026-12-16 03:42Z** on Bartolic's "Apply it" (after the 12-16 01:22Z daily backup). Before
that the section said "Invites are not set up yet." (Invite off), the invite routes answered 503, the join page said invalid, and a
removal was written without `removed_by` (the code still copes with that).

**Goldens.** New: `npm run invites:golden` (`scripts/invites-golden.mts` — an in-memory database and auth service; 103 checks:
the token, the states, the 409s, the role / last-owner / self rules and their races, the accept new and existing with the undo
order, two tabs, no password in any email, the table and the column missing, the wiring and the words). Repinned: `team:golden` F
(the Team section and the dialog, on SSR), G (the members routes and the gate), M (Remove, makeLogin and the mail without EM4's add
by email; the log lines without the address), I (teamGate listed), the headers; `hardening:golden` C (the accept is public, the
cross-site rule still holds), E (the accept route and `requireTeamOwner` as gates), G (the routes' gate, the accept's refusals), H
(the join page public and unindexed, the loggers, the answer types without a password or token), the header.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · invites 103/103 · team 310 passed / 2 failed (E and I, red before this slice —
I names other teams' files; M and X are green now) · hardening 128/128 · shell 0 red · brand 38/39 (D, red at SR0) · hub 134/134 ·
character-swap 426/426 · character-swap-video 225/225 and the other goldens that read these files, green. Not run (the brief): `npm
run build` and the logged-in walk.

**Open.** SR1's `sectionsFor` hides Team in a team with one person seat (an owner alone cannot invite the first one from Settings).
Export their activity links `/settings?person=<id>#activity` — SR3's filter. The X words added for 27 other routes may meet SR3's
edits to `activityWords.ts`.
