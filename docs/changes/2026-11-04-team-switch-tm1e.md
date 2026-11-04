# 2026-11-04 · TM1e — personal / team: the team is its own empty account, people switch into it (Fable — BACKEND; one Opus agent)

**Claim (2026-11-04 22:43Z, in flight).** NEW `src/app/api/account/switch/route.ts`, `supabase/team-2026-11/05-the-team-account.sql` (Fable's).
EDIT `src/lib/team.ts` (the seed's workspaces, the words), `src/lib/teamStore.ts` (readTeamSeed's one more read), `src/lib/apiRoute.ts`
(a `forgetSession` export), `src/components/shell/AccountMenu.tsx` (the switch rows, desktop + phone), `src/components/costs/CostsNext.tsx`
(the Members box only in a team), the goldens team / shell / hardening, `docs/TEAM.md`. Untouched: the members route, `MembersBox.tsx`,
the Studio, Trending, the MCP, `src/lib/wan/**`.

**Ask.** Daniel, 2026-11-04 late (after TM1b–d): "we need personal/team is seperate thing, so like a team is like a new account and then other
people can join, is that understandable?" → "so admin account has all this content, but then on team account it should be fresh without any
characters any references and anything ONLY TRENDING HUB is still there but any content no".

**Decision (the shape — the Atlas model proper).** TM1b read "one account is admin" as "the admin account IS the team" and moved Daniel's
`daniel` content into it; that was wrong by half. Now: every login is a PERSONAL account with its own content, keys and costs (`admin` =
Daniel's, with everything; `daniel`, `adam`, `andrei`, `rhein` = theirs, empty but for what TM1b moved into admin — left there, it is
Daniel's). A TEAM is its own account — a new auth user `team@ascensuslab.com` nobody signs in as (a thrown-away password), username "team",
self row "Ascensus Lab", NO content: no characters, saves, library or runs; the Trending Hub is the global store and shows in every account.
The four seats move from admin onto the team (daniel · adam owners, andrei · rhein members), and `admin` is an individual account again
(05 — NOT applied yet: the auto-mode classifier refused the production SQL; Daniel's "apply" in manual mode). The SWITCH reuses TM1's
mechanism (`profiles.account_id` = the account acted for; RLS and `requireActiveUser` read it): a route updates it and drops the
session cache entry, the account menu shows one row per other workspace, a full reload re-seeds everything; the Members box only in a
team. Per PERSON, not per device; an MCP token acts on whichever side the person is on. Joining and making a team stay internal (SQL on
Daniel's word) until e-mail exists.

**05 APPLIED 2026-11-04 22:45:36Z** (Daniel: "apply", manual mode; the 01:18Z backup confirmed; 0 in flight): the team account
`team@ascensuslab.com` (username "team", self row "Ascensus Lab"), the four seats moved onto it (Daniel · Adam owners, Rhein · Andrei
members, caps kept), `admin` an individual account again (its self row only), the team with 0 characters / 0 saves / 0 library / 0 runs,
the four acting in the team; a second run changed nothing.

**Fable's decisions after the hand-back (2026-11-04 23:13Z).** The agent's decisions accepted (the seat's role from its row in the
browser seed too — a TM1c gap; a `sessionAdmin()` export for the golden; the switch always writes; five extra words). One change of mine:
a team's own self row ("Ascensus Lab") is the account's NAME, not a person — `teamStore.peopleOf` drops it from the people and the
Members list when the account has other seats (an individual account keeps its self row: the owner = you); team L repinned. Accepted
and written in docs/TEAM.md: a person acting in a team that is switched off cannot switch themselves (an SQL move); the layout's one
wasted read; the 10 s `activeSeen` TTL per instance.

**Gates.** tsc 0 · lint 0 errors (27 warnings, pre-existing) · team 126 (was 101: B / F / I repinned, L new ×25) · shell 126 (was 120) ·
hardening 80 (was 77) · mcp:notes 92 tools · wan 7/7 · build clean (`/api/account/switch` in the output). **Walk** (`design/showcase/tm1e-walk.mjs`,
untracked; dev server 3005; the daniel seat on production data): **13/13, 0 console errors** — in the team the menu's head reads
"Daniel · Ascensus Lab · Owner" with the row "Daniel · personal", Members lists the four seats and not the team itself, 0 characters, Costs
shows the Members box (no Add); the personal row → the POST → the reload → the menu's head is the name alone with the row "Ascensus
Lab · team", the Members route answers no seats, Costs has no Members box; the team row → back, four seats; a foreign id → 403 "You are
not on that team."; the phone menu has the row. The walk leaves daniel in the team.

**TM1f (2026-11-04 23:27Z) — a person on more than one account; admin on the team.** Daniel, after the switch went live: "how do i see my
team on admin?" — `admin` is his own account, not a seat, so its menu had no team row. TM1's `account_members` allowed ONE row per person
(unique member_user_id): their own account OR a team. The Atlas model is personal + any number of teams, so `06-seats-on-many-accounts.sql`
(APPLIED 23:27:46Z on "apply") makes the rule unique (account_id, member_user_id), re-creates `create_member` on it, and seats the admin
login on the team as an owner ("admin"). No code change: every reader of the table already filters by account AND person
(apiRoute, mcp/auth, teamStore, memberCap — checked). `admin` and `daniel` stay two separate accounts and two separate seats (Daniel, 2026-11-05: "admin and daniel are seperate accounts" — the seat was first named "Daniel (admin)", corrected to "admin").
