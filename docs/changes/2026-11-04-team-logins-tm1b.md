# 2026-11-04 · TM1b — the team as Atlas does it: the `admin` account is the team, four logins at @ascensuslab.com (Fable — BACKEND; no agent)

**Claim (2026-11-04 21:49Z, in flight).** EDIT `src/lib/team.ts` (the words: login, the domain hint), `src/components/costs/MembersBox.tsx`
(the hint under the login field), `scripts/team-golden.mts` (F repinned), `docs/TEAM.md`. NEW `supabase/team-2026-11/` — `01-login-domain.sql`
(+ rollback), `02-create-client-default.sql`, `03-leftover-logins.sql`, `04-daniel-into-the-team.sql`. Env: `NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN`
= ascensuslab.com on Vercel (production + preview), the Trigger.dev worker and `.env.local` (set 21:46Z — after LB2's build had pulled
its env, before this build). Untouched: everything else of TM1.

**Ask.** Daniel, 2026-11-04 evening, testing TM1: "no how a member is added it should be added via email but we dont have email yet instead
it will be managed internally, so we have 2 seperate accounts, i create a team and then in the team we will have shared content" → "like
exactly how atlas does teams so, ig one account is admin, but then other users will have their own logins like daniel-admin@ascensuslab.com"
→ "yeah also remove the @clients if possible from the email or username or whatever and just have daniel-admin@ascensuslab.com, and then we
will also add adam-admin@ascensuslab.com" → "or just do daniel, adam, then also add andrei and rhein" → "so we will have 4 accounts, if you
have any questions please ask" → (Fable's three questions with defaults: move `daniel`'s own content into the team · adam owner, andrei and
rhein members at $25 a day · delete only the junk `` login) → "push apply, go".

**Decision (the shape).** TM1 already IS the Atlas shape — a seat sees the team's content, no switching — so nothing in the model
changes. The `admin` account (5 characters, 1 633 saves, 319 library pictures, 3 718 generations, 4 keys) is the team. The seats are
logins at the plain domain: `daniel`, `adam`, `andrei`, `rhein` @ascensuslab.com. The client e-mail domain loses "clients." — the env
on both deploy targets, and the stored e-mails of the five existing logins rewritten in the same minutes the build goes live (the
username login appends the BUILD's domain; a full address works throughout). `daniel`'s existing account becomes an owner seat by SQL
with its content moved in (one clashing agency-name link dropped; the per-person tables stay his); adam, andrei and rhein are added by
Daniel in Costs › Members with passwords he chooses (the box now asks for a login at @ascensuslab.com); adam's role flipped to owner by
SQL once he exists (the box makes members). No e-mail is sent: there is no mail yet; an invite by e-mail comes with SMTP.

**The order at the flip.** The push → the Action's build (the new domain inlined) → the /login etag flips → within seconds: 01 (the
e-mails), 02 (create_client's default), 03 (`` goes), 04 (daniel into the team) → the sign-in check with the new address →
the LIVE line. The moved ids: `opus5-changes/2026-11-04-team-logins/04-moved-ids.json` (+ the session scratchpad) — the rollback record.

**Gates.** tsc 0 · lint 0 errors · team 103/103 (F repinned: the login shown with the domain) · shell 120/120. No local build for the
four-line word change — the Action's build is the gate (red = fix forward within 15 min).

**The flip (2026-11-04 21:46–21:54Z).** Env set 21:46Z (Vercel production + preview, the worker, `.env.local`) after LB2's build had pulled
its env. Pushed 5611c03 21:49:40Z → run 41919685405 green (Vercel 21:51:39Z; the worker skipped — no worker paths) → the /login etag
flipped 21:51:40Z → the flip script ran the four files at once: **01 APPLIED 21:51:40Z** (5 logins moved, 0 left on the old domain),
**02 APPLIED 21:51:41Z** (the default), 03 refused (23503: the junk login's profile points at itself through `account_id`, NO ACTION —
fixed: the profile row first) → **03 APPLIED 21:53:04Z** ($wan_user gone), 04 refused twice (the characters trigger: daniel's 2026-09-25
"Aria" carries the agency name the team's Aria has — fixed: such a name comes off daniel's character before the move, nothing deleted;
then `daily_cap_usd` NOT NULL — fixed: 25 as the owner's own row has, owners are never capped) → **04 APPLIED 21:53:39Z**: daniel acts for
the team as an owner (seats admin · Daniel), 0 content rows left under daniel, the team holds 4 009 generations (3 718 + 291), 342 library
pictures (319 + 23), **8 characters — two pairs are daniel's old copies beside the team's (Aria / Aria, elena/valentine / Elena/Valentine);
Daniel decides what to do with them (nothing is deleted by Fable)**; a second run changed nothing. Every refused run rolled back whole.
The sign-in check 7/7 as agent@ascensuslab.com (21:51:44Z). Daniel's next clicks: Costs › Members → add adam, andrei, rhein (logins at
@ascensuslab.com, passwords his); then Fable flips adam's role to owner by SQL on his word.

**TM1c (2026-11-04 ~22:0xZ) — a seat's role is its members row's.** Found at the end of the flip: TM1 tested "owner" as actor = account,
so the daniel seat (role owner in `account_members`) got 403 from `/api/account/members` and no Members box. Now `requireActiveUser`
(`apiRoute.ts`) reads the row's `role`, the MCP token (`mcp/auth.ts`) likewise, the members route and `CostsNext` gate on the role alone;
the cap already read the row (an owner seat is never capped); the keys' writes follow `user.role`. The box still makes members only and
cannot cap / remove an owner seat (`ownerFixed`) — an owner seat's role is set or taken by SQL. `docs/TEAM.md` "Roles". Gates: tsc 0 ·
lint 0 · team 103 (F repinned) · hardening · workflows:routes · mcp · keys · mcp:manage · mcp:act · shell — see the LIVE line.

**TM1d (2026-11-04 22:1xZ) — no Add in the product; the three seats made internally.** Daniel, seeing the box: "i still see the add a
member thing, that shouldnt be a thing, why is there a password too? adding members shoudl only be possible internally for now". The
Members box loses the Add button, the form and its state (no password field anywhere); `POST /api/account/members` answers 403 "Members
are added internally for now." (the owner gate first — hardening G's four `owner()` calls stay); the form's CSS gone; the intro says so.
The three seats made by `create_member` through the Management API with passwords generated inside Postgres and written to
`opus5-changes/2026-11-04-team-logins/SEATS.txt` (mode 600, git-excluded; never printed) — adam (→ owner by SQL), andrei, rhein (members,
$25 a day). The team: admin · Daniel · Adam owners, Andrei · Rhein members, every login `<name>@ascensuslab.com`. Gates: tsc 0 · lint 0 ·
team 103 (F repinned: the absence) · hardening 77 · shell 120 · workflows:routes 301 — see the LIVE line.
