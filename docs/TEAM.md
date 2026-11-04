# The team account (TM1, 2026-11-04)

Daniel, 2026-11-04: "we will have to add team members … more people will be able to control the account … visible who did
it … only if there is actually a team" → the four decisions (`docs/changes/2026-11-04-team-plan.md`) → "lets do the saved
characters first with team members". The slice log: `docs/changes/2026-11-04-team-accounts-tm1.md`.

## The model

### Personal and team (TM1e, 2026-11-04 late)
Daniel: "we need personal/team is seperate thing, so like a team is like a new account and then other people can join" → "so
admin account has all this content, but then on team account it should be fresh without any characters any references and
anything ONLY TRENDING HUB is still there but any content no". Like Atlas Cloud's teams:
- **Every person has a PERSONAL account** — their own user id, their own content, keys and costs (exactly the individual account
  of TM1).
- **A team is its own account**, made INTERNALLY and EMPTY: `supabase/team-2026-11/05-the-team-account.sql` (APPLIED 2026-11-04
  22:45Z) made "Ascensus Lab" — the auth user `team@ascensuslab.com` (nobody signs in as it; its password was thrown away), its
  own self row in `account_members` (display name "Ascensus Lab" — the name the menu shows), 0 characters / saves / runs. The
  **Trending Hub is the global store** — it shows in every account, personal or team; nothing else is shared.
- **People are seats** on the team (`account_members`: Daniel · Adam owners, Andrei · Rhein members, their caps kept); the admin
  account is Daniel's own again (its self row alone). `member_user_id` is unique — one seat per person today (the seed's list
  shape is ready for more).
- **The switch is per PERSON, not per device.** `profiles.account_id` is the account the person acts for — their own id
  (personal) or the team's. The account menu shows one row per OTHER workspace under the identity (in personal "Ascensus Lab ·
  team", in the team "Daniel · personal"; none for a person on no team); a click → `POST /api/account/switch { account:
  "personal" | "<team id>" }` (a team must be a LIVE seat of the person and its account on — else 403 "You are not on that
  team." / "That team is switched off.", nothing written) → one update of `profiles.account_id` → a full reload to `/feed`, and
  the whole app follows: the content (RLS through `acting_account_id()`), the keys, the costs, "Saved by X", the cap, the
  Realtime filters. Switching on the phone switches the laptop's next request too (the laptop's open page still shows the old
  account until it reloads; its next API call acts for the new one).
- **An MCP token acts on whichever side the person is on** — `mcp/auth.ts` reads `profiles.account_id` on every call (no cache).
- **The identity cache:** `requireActiveUser` remembers a person's identity per server instance for `ACTIVE_TTL_MS` = **10 s**
  (`apiRoute.ts activeSeen`). The switch route drops the person's entry on the instance that served it (`forgetSession`);
  **another instance may answer the old account for up to 10 s** after a switch — accepted.
- **The browser's seed** (`teamStore.readTeamSeed`): `TeamSeed.workspaces` = `{ personal, teams, current }` — `personal` the
  person, `teams` their live seats on other accounts (each named by that account's self row), `current` the account acted for;
  one more read beside the account's rows (+ the teams' names when not already read). A SEAT's role is its row's in the browser
  too (TM1c's browser half — the layout passes "member" for anyone acting for another account; an owner seat now reads Owner in
  the menu and gets Costs › Members). Any failure → the individual seed, as before (in a team: still the personal row — the way
  out).
- **Costs › Members only in a team** (`team.mode && team.role === "owner"`): in a personal account the person is the owner of
  themself and the box would be empty.
- **Accepted:** a person acting in a team whose team account is switched off (or whose seat is removed) is refused by
  `requireActiveUser` before the switch route runs — they cannot switch back to personal themselves; a removed seat's login is
  switched off anyway (`removeMember`), and an owner moves them by SQL (`profiles.account_id` = their own id).

### The account and the actor
- **The account = the owner's user id.** Nothing moves: every row keeps `user_id` = the account. A **member** is a new auth
  user, made by the owner, whose `profiles.account_id` is the owner's id (an owner's `account_id` is their own id).
- **Roles:** Owner + Member (`account_members.role`). **TM1c (2026-11-04 evening): a seat's role is its members row's** — `requireActiveUser`,
  the MCP token and the browser's team seed read it, so an owner SEAT (Daniel's `daniel`, Adam's `adam` once flipped by SQL) is an owner
  everywhere: the Members box, the keys' writes, no cap; the box itself still makes members only and cannot cap or remove an owner seat
  (`ownerFixed`) — an owner seat's role is set or taken by SQL on Daniel's word. An owner manages the members and the **keys** (Fable, 2026-11-04:
  `/api/account/keys`' POST / PATCH / DELETE answer a member 403 "Only the owner manages the account's keys."; the MCP's
  add_key / rename_key / activate_key / remove_key refuse a member's token in the same words; GET, the balances, list_keys
  and key_balance stay readable — a member's runs bill the active key). Billing and settings by role: TM2 / TM3. Members do
  everything else on the account's data.
- **One seat per person** (`account_members.member_user_id` is unique) — **TM1e: the switcher** moves the person between their
  personal account and that team ("Personal and team" above).
- **Migration:** `supabase/phase-by-team-accounts.sql` — **APPLIED on production 2026-11-04 16:57Z** (rollback beside it — the table and the columns are kept). It adds
  `profiles.account_id`, `account_members`, the eight actor columns, `acting_account_id()`, `create_member(...)`, and alters
  every select-own read policy to `user_id = (select acting_account_id())`. The code tolerates it not applied: everyone is
  then the owner of their own account, exactly as before.

## The actor rule (the server)
`requireActiveUser()` keeps its shape: **`user.id` is the ACCOUNT** (the 113 route sites read and write the account's rows,
unchanged); **`user.actorId` is the signed-in PERSON**, plus `user.actorName`, `user.role`, `user.actorColumns` (phase-by is
there). `requireActor()` answers the same in the team's words. Only these use the person:
- the **per-person tables** — `api_tokens` (each person's own Claude connector) and `agency_connections` (each person's own
  Trend Hub sign-in: the OAuth start / callback, the connection, Disconnect, the hub call, the mark's "as the person");
- the **person's own name** on a sent mark / a job note;
- the **actor columns**, written through `team.ts actorOf(user)` (null before phase-by — nothing stamped):
  `saved_items.saved_by`, `saved_folders.created_by` (the routes and the MCP's saved tools), `workflow_runs.started_by`
  (every app and MCP run), `generations.started_by` (`/api/models/run`, the MCP's run_model), `source_marks.marked_by` (the
  mark route and the MCP's mark_done), `trending_copies.queued_by`, `wardrobe_items.uploaded_by`, `characters.created_by`.
  Nothing reads them yet but Saved. **Accepted for TM1 (TM3 completes "who did it"):** the generations a workflow STEP makes
  and the MCP's other direct jobs (generate_video, swap, upscale, carousels) carry no `started_by` — their run carries it,
  and an MCP row names its token (`params.via.token`, a person's); the cap counts them through both.
- Provider keys stay the ACCOUNT's (`user.id`). Storage keys use the account's id (`characters/<account>/…`).
- In-process callers that hand the run route a bare `{ id }` (the Studio's Prepare, a Trending copy run, a review's queue):
  the route asks the session who the person is (`apiRoute.currentActor`).

The browser: RLS lets a member read the account's rows; the layout seeds the account (`AppShell` → `useUser.accountIdOf`,
the Realtime filters `user_id=eq.<account>`) and the team (`useTeam()`: mode, role, account, person, people).

**Team mode** = the account has ≥ 2 live people (`team.ts teamMode`). Only then does anything team-shaped show: the account
menu's "<person> · <account>" + the role; Saved's "Saved by X"; Costs › Members (TM1e). An individual account looks exactly as
before — plus, for a person who holds a seat on a team, the menu's switch row (TM1e).

## The cap
Members are capped per UTC day (`account_members.daily_cap_usd`, default $25); owners never. `src/lib/memberCap.ts` is the one
place: `memberSpendToday` (what the person started today — their `started_by` rows, their tokens' rows, their runs' rows, each
once, by the guard's money rules) against the cap, the run's estimate counted. Checked where a run is created — the run
route and `run-definition`, `/api/models/run`, every MCP paid tool (the request's guard) — 402 `{ error: "Your daily cap of
$X is used up — ask the owner.", code: "member_cap" }`. `docs/CREDITS.md` has the paragraph. **Accepted for TM1:** the cap
is checked only where a run is CREATED (a long batch started under it may pass it — a per-step check comes with TM3's
"Costs by person"); `/api/models/run` checks it with no estimate (only "used up" — the core prices the run after).

## The Members page
Costs › **Members** (`/credits#members`, owners only — TM1e: and only in a team, never in a personal account): the list (name, login, role, today's spend, the cap, added on). **No Add
(TM1d, 2026-11-04 evening — Daniel: "i still see the add a member thing, that shouldnt be a thing, why is there a password too? adding
members shoudl only be possible internally for now"):** a member is made INTERNALLY — `create_member(owner, login, password, name, cap,
'ascensuslab.com')` by SQL on Daniel's word, the password generated inside Postgres and handed to him in a 600 file under
`opus5-changes/` (never in chat, never in the product); `POST /api/account/members` answers 403 "Members are added internally for
now." (`teamStore.addMember` stays for the day e-mail invites exist). The team's seats (2026-11-04 22:1xZ): admin · daniel · adam
(owners), andrei · rhein (members, $25 a day), all `<name>@ascensuslab.com`. **Set cap**, **Remove**
(soft: `removed_at` + the login off; what they made stays, signed). Routes `GET / POST / PATCH / DELETE /api/account/members`
(a member gets 403 in words). The new person signs in with the login (the part before @, or the full address) and the password on
`/login`, as a client account does. **The logins (TM1b):** the client e-mail domain is `ascensuslab.com` (Vercel + the worker env,
`.env.local`); the stored e-mails moved with it (`supabase/team-2026-11/01-login-domain.sql`), `create_client`'s default followed
(`02-…`), the junk `$wan_user` login went (`03-…`), and `daniel`'s own account became an owner seat of the team with its content
moved in (`04-daniel-into-the-team.sql`; the moved ids kept beside the session's scratchpad). An existing account joins a team only
that way for now — by SQL on Daniel's word.

## Saved, signed
`GET /api/saved/items` answers each save's `saved_by` and a `people` map (id → name). In team mode the opened item says it —
**never the tile** (Daniel, 2026-11-04): the lightbox's meta line "<folder> · Saved by Daniel · 4 Nov" and the Saved rows'
`Saved by | Daniel · 4 Nov`. A "Saved by" filter is TM2.

## The walk's two seats (Fable — the RLS cannot be tested offline)
1. As the **owner**: Costs › Members shows "Owner" and Add; add a test member (cap $1); the account menu then reads the team
   line; Saved / Characters / History / Feed look as before.
2. As the **member** (a fresh window): `/login` with the username; the account menu "<member> · <owner>" + Member; Characters
   lists the owner's characters; Saved shows the owner's folders, the opened item "Saved by <owner> · <day>"; save one →
   the owner sees "Saved by <member>"; Costs has no Members box; `GET /api/account/members` → 403; a paid run over the cap
   → 402 in words (the dry run still answers). Then the owner removes the member (their next request → 403).
