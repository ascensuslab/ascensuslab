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
  `requireActiveUser` before the switch route runs — they cannot switch back to personal themselves; a REMOVED seat never gets
  there (EM1 follow-up: `removeMember` moves a person acting for the team back to their personal account), and for a team switched
  off an owner moves them by SQL (`profiles.account_id` = their own id).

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
Costs › **Members** (`/credits#members`, owners only — TM1e: and only in a team, never in a personal account): the list (name, login,
role, today's spend, the cap, added on), **Invite by email** (EM1, 2026-11-05), **Set cap**, **Remove** (soft: `removed_at`; they fall
back to their personal account; what they made in the team stays, signed — EM1 follow-up, 2026-11-05: since TM1f a person has a
personal account beside the team, so a removal NEVER switches off the login: `profiles.is_active` is not touched; a person acting for
the team gets `profiles.account_id` = their own id and the route drops their remembered identity, `forgetSession`, as the switch does —
another server instance may answer the team for up to 10 s, where `requireActiveUser` refuses the removed seat anyway; the confirm
says "They fall back to their personal account. What they made in the team stays, signed with their name."). Routes `GET / POST / PATCH / DELETE /api/account/members` (a member gets 403 in words).
- **Invite by email (EM1).** An owner inside a team opens the form: **Email · Name · Role (Owner / Member) · Daily cap** (members;
  default $25 — an owner is never capped) → `POST /api/account/members { email, display_name, role, daily_cap_usd? }` →
  `teamStore.inviteMember` (the service role; every email sent by Supabase Auth — "Emails (EM1)" below):
  - **a new address** → `auth.admin.inviteUserByEmail(email, { data: { display_name }, redirectTo: <APP_URL>/auth/callback?next=/welcome })`
    — the branded invite goes out and the auth user exists at once, so the **seat is written at invite time** (`account_members`:
    the team, the person, the role, the name, the cap, `added_by` = the inviter) and the profile finished (`profiles.username` = the
    first free of the name's slug, `<slug>2` … — an address on the client domain takes its local part, so `zoe@ascensuslab.com` signs
    in as `zoe`; `account_id` = the team: they land in it on first sign-in). Answer `{ invited: "new", members, defaultCapUsd }`; the toast
    "Nina invited — the email is on its way". The person opens the email → `/welcome` (set a password, or Later).
  - **an invite never accepted** (the login exists, unconfirmed) → the same call: Supabase sends the invite again; the seat re-written,
    a name already on the profile kept → `"new"`.
  - **a login that already signs in** (any account — a gmail login, a `name@ascensuslab.com` one) → nothing is created: a **sign-in link**
    first (`signInWithOtp` from a server anon client, `shouldCreateUser: false`, → `/auth/callback?next=/feed` — the branded "Sign in"
    email is the notice, accepted for v1), then the **seat** (an upsert on `(account_id, member_user_id)` — a removed seat comes back;
    the login is never touched, a removal never switched it off). Their profile is not touched — they find "Ascensus Lab · team" in their account menu. `{ invited: "existing" }`; the toast
    "Else added — a sign-in link is on its way".
  - **refusals, nothing written:** a personal account (the person acting for themself) → 403 "Invite from inside a team."; a member →
    403; a bad email / name / role / cap → 400 in words; a person with a live seat on the team (yourself included — an owner seat is
    never turned into a member here) → 409 "That person is already on the team."; Supabase's email rate limit (30 an hour, project-wide)
    → 429 "Too many invites in the last hour — try later.". The words sit under the form.
- **The internal path stays:** `create_member(owner, login, password, name, cap, 'ascensuslab.com')` by SQL on Daniel's word (TM1d — the
  password generated inside Postgres, handed over in a 600 file, never in chat or the product); `teamStore.addMember` unchanged, no
  route calls it. No password exists anywhere in the Members box or its route.
- **The logins (TM1b):** the client e-mail domain is `ascensuslab.com` (Vercel + the worker env, `.env.local`); the stored e-mails moved
  with it (`supabase/team-2026-11/01-login-domain.sql`), `create_client`'s default followed (`02-…`), the junk `$wan_user` login went
  (`03-…`), and `daniel`'s own account became an owner seat of the team with its content moved in (`04-daniel-into-the-team.sql`). A
  person signs in on `/login` with the login (the part before @, or the full address) and their password.

## Emails (EM1, 2026-11-05)
Daniel, 2026-11-04 late: "would be nice if we can do it with supaabse completely to simplify evertyhing" → "ok so lets do resend then?
i wanna try resend" → "yes it works, please make the emails look nicer in theme". **The rule: Supabase Auth sends every email; the app
never sends mail and holds no mail key** (no Resend key in the code or the env — the team golden checks src for one).
- **The pipe (Fable's config, 2026-11-04 23:4x–23:58Z, by API):** Supabase Auth's custom SMTP = Resend (`smtp.resend.com`, port 465, user
  `resend`, the password a sending-only Resend key); the sender **"Ascensus Lab" <noreply@ascensuslab.com>**; the domain `ascensuslab.com`
  verified in Resend (DKIM, the `send` MX + SPF, in the Cloudflare zone); the five templates (invite · recovery · magic link ·
  confirmation · email change) one branded HTML set through the Management API, all on `{{ .ConfirmationURL }}`. Log:
  `docs/changes/2026-11-05-emails-em1.md`.
- **The four flows:**
  1. **Invite** (the Members box, a new address) → `inviteUserByEmail` → the link → `/auth/callback?next=/welcome` → `/auth/confirm` →
     **`/welcome`**: "Welcome to Ascensus Lab" · Your name (the invite's, editable — kept in the login's `user_metadata`; the team
     shows the name the owner typed) · Password + Repeat (≥ 6) → `updateUser({ password, data: { display_name } })` → the Feed;
     **Later** → the Feed (a password can be set any time through Forgot).
  2. **Sign-in link** (the Members box, a login that exists) → `signInWithOtp` → `/auth/callback?next=/feed` → `/auth/confirm` → the Feed.
  3. **Forgot your password?** (`/login`, under the password field → `/login?view=forgot`) → `resetPasswordForEmail(<the address, or
     the login resolved as sign in does>, { redirectTo: <origin>/auth/callback?next=/reset })` from the browser → the neutral line "If
     that login has a mailbox, the email is on its way." (a `name@ascensuslab.com` login has no mailbox — the line says nothing different)
     → the link → `/auth/callback` (the PKCE code exchanged) → **`/reset`**: New password + Repeat → `updateUser({ password })` → the Feed.
  4. **Magic link / confirmation / email change** — templates exist; nothing in the app asks for them today.
- **How a link lands.** `{{ .ConfirmationURL }}` is Supabase's verify URL; it redirects to the `redirectTo` with the session. A request
  made from the BROWSER (the recovery) is PKCE: `?code=`, exchanged by `/auth/callback` with the verifier this browser holds. The
  invite (an admin call) and the sign-in link (a server call) are the IMPLICIT flow: the session rides in the `#fragment`, which no
  server sees — `/auth/callback` (no code, no token_hash, no error) redirects to `/auth/confirm?next=…`, the browser keeps the fragment
  across the redirect, and `/auth/confirm` sets the session (`setSession` — the PKCE browser client ignores an implicit fragment by
  itself), clears the address bar and goes on. A fragment that reaches `/login` (Supabase fell back to the Site URL) is handed to
  `/auth/confirm` too. An expired / used link → `/login?error=link` ("That link has expired or was already used. Sign in, or ask for a
  new link."). `/welcome` and `/reset` are signed-in pages (the middleware sends anyone without a session to `/login`), outside the app
  shell like `/login`; `/auth/*` is public.
- **Limits.** Supabase's email rate limit (30 an hour, project-wide; 60 s per address) — the invite answers 429 in words, Forgot its "Too
  many tries" line. The recovery link must be opened in the browser that asked for it (PKCE); another device → `/login?error=link`
  (a `{{ .TokenHash }}` recovery template — `/auth/callback?token_hash=…&type=recovery&next=/reset`, which the callback already takes —
  would lift that; a template change, Fable's). The redirect allow-list has `https://www.ascensuslab.com/**`.
- **U7's invite code is gone:** `/auth/invite` (a stub that refused every code) and `/login`'s "Create your account" view are deleted;
  `/signup` redirects to `/login`.

## Saved, signed
`GET /api/saved/items` answers each save's `saved_by` and a `people` map (id → name). In team mode the opened item says it —
**never the tile** (Daniel, 2026-11-04): the lightbox's meta line "<folder> · Saved by Daniel · 4 Nov" and the Saved rows'
`Saved by | Daniel · 4 Nov`. A "Saved by" filter is TM2.

## The walk's two seats (Fable — the RLS cannot be tested offline)
1. As the **owner**: Costs › Members shows "Owner" and (in a team) Invite by email; a test member made internally (cap $1); the account
   menu then reads the team line; Saved / Characters / History / Feed look as before.
2. As the **member** (a fresh window): `/login` with the username; the account menu "<member> · <owner>" + Member; Characters
   lists the owner's characters; Saved shows the owner's folders, the opened item "Saved by <owner> · <day>"; save one →
   the owner sees "Saved by <member>"; Costs has no Members box; `GET /api/account/members` → 403; a paid run over the cap
   → 402 in words (the dry run still answers). Then the owner removes the member (their next request lands in their personal account; the team is gone from their menu).
