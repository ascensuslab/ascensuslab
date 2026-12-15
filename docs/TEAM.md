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
- **People are seats** on the team (`account_members`: Daniel · Adam owners, Andrei · Rhein managers, their caps kept); the admin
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
  the menu and gets Settings › Members — Costs › Members until ST1). Any failure → the individual seed, as before (in a team: still the personal row — the way
  out).
- **Settings › Members only in a team** (`team.mode && team.role === "owner"`; on Costs until ST1, 2026-11-05 — `docs/SETTINGS.md`):
  in a personal account the person is the owner of themself and the box would be empty.
- **Accepted:** a person acting in a team whose team account is switched off (or whose seat is removed) is refused by
  `requireActiveUser` before the switch route runs — they cannot switch back to personal themselves; a REMOVED seat never gets
  there (EM1 follow-up: `removeMember` moves a person acting for the team back to their personal account), and for a team switched
  off an owner moves them by SQL (`profiles.account_id` = their own id).

### The account and the actor
- **The account = the owner's user id.** Nothing moves: every row keeps `user_id` = the account. A **member** is a new auth
  user, made by the owner, whose `profiles.account_id` is the owner's id (an owner's `account_id` is their own id).
- **Roles:** Owner + Manager (`account_members.role`). **MG1 (2026-11-27 — Bartolic: "rename member to manager"; "everyone thats not owner create content and do anything in the app"):** the role once called *member* is *manager* — stored value, type (`TeamRole = "owner" | "manager"`), words and `isManagerActor`; same rights. Any seat whose role is not `owner` reads as a manager (fail closed: capped, no keys, no Members box). `supabase/team-2026-11/16-member-to-manager.sql` moves the rows and the check. The history below says "member" for the same role. **TM1c (2026-11-04 evening): a seat's role is its members row's** — `requireActiveUser`,
  the MCP token and the browser's team seed read it, so an owner SEAT (Daniel's `daniel`, Adam's `adam` once flipped by SQL) is an owner
  everywhere: the Members box, the keys' writes (ST1, 2026-11-05: for real — see the keys below), no cap; the box cannot cap an owner seat (`ownerFixed`) — EM2 (2026-11-05): it can
  REMOVE one (not the account's self row, not your own), and Add to the team can seat an owner; a seat's role is otherwise changed by SQL
  on Daniel's word. An owner manages the members and the **keys** (Fable, 2026-11-04:
  `/api/account/keys`' POST / PATCH / DELETE answer a member 403 "Only the owner manages the account's keys."; the MCP's
  add_key / rename_key / activate_key / remove_key refuse a member's token in the same words; GET, the balances, list_keys
  and key_balance stay readable — a member's runs bill the active key). **ST1 (2026-11-05 — Daniel, a member seat: "i should
  not be able as a member add keys to team"):** `team.ts isMemberActor(who)` = `who.role === "member"` — the SEAT's role alone
  (before it, anyone acting in another account counted as a member: since TM1e the team is its own account nobody signs in as,
  so even an owner seat could not add the team's keys); an owner seat in a team manages the team's keys, a person with no role is
  the owner of their own account. **The Keys box for a member** (Settings › Keys, `/settings#keys`): the keys listed as the owner
  sees them (name, `····last4`, which is active — the switch drawn, disabled — the balance and its ↻), NO "+ Add key", NO switch,
  NO ✎ rename, NO ✕ delete; one line "Only the owner manages the account's keys." under the title; the key dialog
  (`ProviderKeyPanel`) shows a member the active key + that line + "See the keys in Settings", never the add form
  (`docs/SETTINGS.md`). Billing and settings by role: TM2 / TM3. Members do everything else on the account's data.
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
  Saved reads `saved_by`; since WD1 the Feed's and History's lightbox read `started_by` (below). **Accepted for TM1 (TM3 completes "who did it"):** the generations a workflow STEP makes
  and the MCP's other direct jobs (generate_video, swap, upscale, carousels) carry no `started_by` — their run carries it,
  and an MCP row names its token (`params.via.token`, a person's); the cap counts them through both.
- Provider keys stay the ACCOUNT's (`user.id`). Storage keys use the account's id (`characters/<account>/…`).
  **Moved content keeps its FORMER id (OF1, 2026-11-05 — `docs/changes/2026-11-05-owner-ids-of1.md`).** A move of rows between
  accounts by SQL (team-2026-11/04: daniel → admin; 08 + 09: admin → the team) changes `user_id` and nothing else: files never
  move (originals are sacred), so the team's moved pictures and videos still sit at `characters/<admin>/…`, `wardrobe/<admin>/…`,
  `uploads/<admin>/…`, `generations/<admin>/…` (some at `<daniel>/…`). Every READ-side own-file check therefore takes the
  account's **owner-id set** = the account's own id + the ids listed for it in `public.account_file_owners (account_id,
  owner_id, note)` (`supabase/phase-cb-account-file-owners.sql`; seeded: the team ← admin, the team ← daniel). It is an
  ALLOWLIST, never "every seat": a seat's personal files are not the team's, and a person on two teams carries nothing from one
  to the other. Read once per unit of work through `src/lib/storageOwners.ts` — `user.ownerIds` (the session gate, remembered
  with the identity for 10 s; unread → 503 "Could not read the account's files rule — try again."), `ctx.ownerIds` on the MCP
  (the token check; unread → 503) and on a workflow node (`NodeCtx.ownerIds`, at most one read per advance; unread → the step
  waits and the run is due again in 30 s, never failed). The table missing = the account's own id alone (the rule before OF1).
  NEW keys keep the account's id (uploads, character refs, Library uploads, every job's folder); the one write a former id still
  gets is a video's poster, put NEXT TO the video (`<video key>.poster.jpg` — posterServer). `trending/…` and `trends/…` stay
  everyone's. **A future move of content between accounts adds its row** in the same SQL file that moves the rows:
  `insert into public.account_file_owners (account_id, owner_id, note) values ('<receiving account>', '<the id the moved keys
  carry>', '<the file>') on conflict do nothing;` — without it, the moved files are refused as "not one of your own files".
  Never delete a former owner's login on the strength of the move alone: the row needs no login (no foreign key on owner_id),
  but the files under that id stay where they are.
- In-process callers that hand the run route a bare `{ id }` (the Studio's Prepare, a Trending copy run, a review's queue):
  the route asks the session who the person is (`apiRoute.currentActor`).

**Who did it (WD1, 2026-11-06 — `docs/changes/2026-11-06-who-did-it-wd1.md`; Daniel: "if somebody adds an image, it needs to be
recorded somewhere who added that image. Obviously, it shouldn't be visible immediately, but if you click on it on the lightbox
… it should show who added that image").** In TEAM MODE only, and only once the item is OPENED, its lightbox's last Info row
names the person and the day (`team.ts whoRowOf` = `saverName` + `saverRowOf`; the desktop rail's row is marked `data-who`, the
phone's details sheet draws it as a line under the facts). Never on a tile, a row, a section's title or a header; an individual
account sees exactly what it saw before. Where:
- **The Feed's lightbox** (`/feed`): **By | daniel · 5 Nov** — who started the run that made the output (`workflow_runs.started_by`
  + its `created_at`: the row's own run, a batch child's batch); a row no run stands for (a Studio carousel's slides —
  `/api/models/run`, a Playground model run) → its own `generations.started_by` (FeedNext's team-mode read
  `useFeedRowStarters`, only the rows that carry one). `feedItems.starterOf` + `lightboxItemsOf(walk, all, byOf)`.
- **History's lightbox** (`/history`): **By | daniel · 5 Nov** — the run's `started_by` (an old bar row's own);
  `useHistoryRuns` reads it beside `RUN_COLS` / `BAR_COLS`, `historyModel.lbItemsOf(r, by)`. The run view
  `/history/<run>/<item>` does not show it yet (its read is `components/runs/useRunData.ts`).
- **Her references' lightbox** (`/characters/<id>`): **Added by | daniel · 5 Nov** — `character_assets.added_by` (phase-cd,
  `supabase/phase-cd-character-assets-added-by.sql`: a nullable uuid, no foreign key) + the picture's `created_at`. Stamped by
  the one insert of a reference, `charactersServer.addCharacterAsset`, with `actorOf(...)` — the character page's upload
  (`POST /api/characters/assets`, the signed-in person) and the MCP's `character_asset_add` (the token's person); the MCP's
  `character_create` stamps `characters.created_by` like the route since WD1. A make-main, a use / label change, a remove write
  no actor (not adds). Before phase-cd is applied the reads go again without the column and the insert goes again without the
  stamp (once, one server warning) — nothing is refused, no row is shown.
- **The tolerance:** every new read of an actor column asks again without it on a 42703 / PGRST204 naming it (`team.ts
  missingColumn`), for the page's life.
- **Still no actor:** the generations a workflow STEP makes (TM1's gap — their RUN's `started_by` stands for them; the worker is
  untouched), the MCP's direct jobs (generate_video, swap, upscale, carousels — `params.via.token` names the token), every row
  before 2026-11-04 (phase-by), every reference before phase-cd, a person whose seat was removed (the browser's seed names
  only the live people, so their work shows no row). **The MCP's `save_to_wardrobe`** (`src/lib/mcp/tools/act.ts` —
  `saveToWardrobe`) does NOT stamp `wardrobe_items.uploaded_by` yet (the Library's upload route does) — open, a two-line
  change in act.ts. `wardrobe_update` / `wardrobe_move` write no actor (a move is not an add).
- **The event log — every write, who, what, when (WD1 part 6; Daniel: "this should be for anything really — like when someone
  generates content or marks content done").** `public.account_events` (`supabase/phase-ce-account-events.sql`: id · account_id ·
  actor_id · at · source app / mcp / worker · action · target_ids uuid[] · status; RLS on, no policy — the service role writes and
  reads). **Ids only: never a body, a URL, a name, a prompt or a key** (`src/lib/accountEvents.ts`). Two choke points, never per
  route or per tool:
  - **the app** — `apiRoute.requireUser`, the gate every session route opens with (requireActiveUser, requireActor, the workflow
    and review handlers). The routes share no wrapper that sees the request and the answer, so the gate notes a write once the
    person is known: the middleware hands it the request's method + path (`OP_HEADER`, set for every `/api` path, a client's own
    value dropped); POST / PATCH / PUT / DELETE → ONE row per request — the ACCOUNT, the PERSON, `"<METHOD> <path>"` with every id
    as `:id` (a uuid, a workflow's slug, a Trending handle — `routeActionOf`), the path's and the query's ids (the gate never reads a
    body), **status NULL: these are the ATTEMPTS, the outcome is not recorded** (the gate runs before the handler). GET / HEAD /
    OPTIONS, the machine paths (webhooks, cron, the tick, the MCP — no session), `currentActor` and the polls / previews in
    `NOT_LOGGED` (the reconcile poll, a run's advance nudges, an estimate, a validate, a presign) write nothing.
  - **the MCP** — `mcp/server.ts buildServer` → `logToolCalls` wraps `registerTool` once, before every group: each tool that does
    not declare itself read-only (`annotations.readOnlyHint` — the groups mix reads and writes, so the annotation decides) logs one
    row per call — the token's account and person, the tool's name, the uuid-shaped values of its arguments, 200 · 400 (a refusal /
    an error answer) · 500 (it threw); `reconcile` and `presign_upload` are left out. The answer is the tool's own, untouched.
  - **Fire-and-forget:** the insert runs after the response (`next/server after()`); outside a request (a script, a golden) nothing
    is written; the table missing → ONE `console.warn` per process, any other failure → one too; a request never fails for it.
  - **Not recorded:** reads; the worker's own writes (a run's steps, the settles — the run's START is, from the run route /
    `run_workflow`); the webhooks and crons; anything before phase-ce. **Read** by the owners' export, **Settings ›
    Activity** (SR3, `GET /api/account/export/events` → events.csv; `docs/SETTINGS.md` "Activity export (SR3)") — the account's
    rows, owners only (the WD1 list for every person was removed).

The browser: RLS lets a member read the account's rows; the layout seeds the account (`AppShell` → `useUser.accountIdOf`,
the Realtime filters `user_id=eq.<account>`) and the team (`useTeam()`: mode, role, account, person, people).

**Team mode** = the account has ≥ 2 live people (`team.ts teamMode`) — OR, since 2026-11-05, the person acts in another account, i.e. a TEAM account (`readTeamSeed`: a team with one seat is still a team — Daniel removed the only other seat and the Members box, the team line and the TEAM tag hid). Only then does anything team-shaped show: the account
menu's "<person> · <account>" + the role; Saved's "Saved by X"; the opened item's "By" / "Added by" (WD1 — above); Settings › Members (TM1e; Costs › Members until ST1). An individual account looks exactly as Since 2026-11-05 a small **TEAM** pill follows the line while the person acts in a team (`teamLineOf` → `tag`; Daniel: "Ascensus Lab [TEAM]").
before — plus, for a person who holds a seat on a team, the menu's switch row (TM1e).

## View as a manager (VA1, 2026-12-12)
An owner can see the site as a manager on the team sees it, without another login: the account menu's "View as a manager"
(the agency's owners). A per-browser cookie (`rs_view_as=manager`, `lib/viewAs.ts`) until "Back to owner view"; the notice
floats on top of every page meanwhile. It only narrows: in a team the session's role and the browser's seed read
`manager` (`seenRole`), in a personal account the person stays its owner; the RealVoice gate and the agency owner seat
answer off. The cap is not applied (it reads the seat's row). `docs/changes/2026-12-12-view-as-manager-va1.md`.

## The cap
Members are capped per UTC day (`account_members.daily_cap_usd`, default $25); owners never. `src/lib/memberCap.ts` is the one
place: `memberSpendToday` (what the person started today — their `started_by` rows, their tokens' rows, their runs' rows, each
once, by the guard's money rules) against the cap, the run's estimate counted. Checked where a run is created — the run
route and `run-definition`, `/api/models/run`, every MCP paid tool (the request's guard) — 402 `{ error: "Your daily cap of
$X is used up — ask the owner.", code: "member_cap" }`. `docs/CREDITS.md` has the paragraph. **Accepted for TM1:** the cap
is checked only where a run is CREATED (a long batch started under it may pass it — a per-step check comes with TM3's
"Costs by person"); `/api/models/run` checks it with no estimate (only "used up" — the core prices the run after).

## The Members page
Settings › **Members** (`/settings#members` — `/credits#members` until ST1, 2026-11-05; owners only — TM1e: and only in a team, never
in a personal account): the list (name, login,
role, today's spend, the cap, added on), **Add to the team** (EM1 → EM2 → EM3 → EM4 — since EM4, 2026-11-09, any email: a login that
exists gets the seat, an address with none gets a login made for it), **Set cap** (a live member), **Remove** (EM2: every live seat, owner
or member — not the account's own self row, not your own). Routes `GET / POST / PATCH / DELETE /api/account/members` (a member gets 403
in words). A login with NO team is still made internally — "Making a login" below.
- **Add to the team (EM4 — Daniel, 2026-11-09: "they need to have the option, THROUGH the app in the settings to add people to the team,
  and even if they dont have an account they should be able to just add email and they will recieve an email invitation to the team and
  in the email they will get a password and then they will be able to change the password").** EM4 reverses EM3's rule of 2026-11-05
  (the box seated an existing login only and refused an unknown email with 404) and brings EM2's new-address path back into the box —
  WITHOUT EM2's "unconfirmed login" branch. An owner inside a team opens the form **"Add someone by email"**: **Email · Name · Role
  (Owner / Member) · Daily cap** (members; default $25 — an owner is never capped) — the hint "They get an email. No login yet? We make
  one and send a first password." → **Add** → `POST /api/account/members { email, display_name, role, daily_cap_usd? }` →
  `teamStore.addByEmail` (the service role; the app sends the email itself — "Emails (EM1 … EM4)" below; the route hands on the
  inviter's name, `user.actorName`, for the invitation's sentence):
  - **first:** no sending key on the server (`mailReady()` false) → **503 "Email is not set up on this server."** before anything is
    read or written (the server log names the env: `mail: RESEND_API_KEY missing`).
  - **no login with that email (EM4)** → a **first password** (`lib/firstPassword.ts`, below) → `auth.admin.createUser({ email,
    password, email_confirm: true, user_metadata: { display_name, first_password: true } })` → the **seat** (as below) → the
    **profile** (`profiles.account_id` = **THE TEAM** — their first sign-in lands in it; the first free username, as "Making a login";
    credits 0) → ONE email, the invitation **"You're invited to Ascensus Lab"** ("Hi Nina, Daniel added you to **Ascensus Lab**. Sign in
    with:" — the inviter's name, or "you were added to …" when there is none; " on Ascensus Lab" is dropped when the team's name is the
    brand's; the login + the first password, Sign in → `<APP_URL>/login`, "After your first sign-in we email you a link to choose your
    own password.") → answer `{ added: "new", members, defaultCapUsd }`; the toast "Nina invited — the email is on its way".
    - the auth service says the address has a login after the listing said none (a race) → listed again → the existing path below.
    - **anything after the `createUser` fails** → undone, best effort, each failure logged and never thrown, in this order: the seat
      deleted, the profile row deleted, the login deleted (`deleteUser`) → a failed send answers **502 "The email was not sent — nothing
      was changed. Try again."**; anything else is answered as the error it is (500). An address the auth service refuses → 400 "Enter a
      valid email address.".
    - **The first password lives in `addByEmail` and the email only** — never in the answer, a log line or an error (the route's log
      line keeps its shape: `members: <actor> added <id> to <team> (new)`).
  - **a login that exists** — confirmed or not (an unconfirmed one — an EM1 invite never finished — can still use Forgot, whose link
    confirms it); any account (a gmail login, a `name@ascensuslab.com` one) → a live seat on this team (yourself included — an owner seat
    is never turned into a member here) → **409 "That person is already on the team."**, nothing written or sent; else the **seat**
    (`account_members`: the team, the person, the role, the name, the cap, `added_by` = the one adding — an upsert on `(account_id,
    member_user_id)`, so a removed seat comes back) → the email **"You're on Ascensus Lab"** (the team's name from its self row; their
    login, "your password", Sign in → `<APP_URL>/login`, the Forgot link `<APP_URL>/login?view=forgot`). Their password, metadata and
    profile are **never touched** — they find "Ascensus Lab · team" in their account menu. Answer `{ added: "existing", members,
    defaultCapUsd }`; the toast "Else added — the email is on its way". The email not sent (Resend refuses, the network, the 10 s
    timeout) → **502** in the same words and the seat put back as it was, best effort (deleted when there was none; a removed one
    restored to its removed row).
  - **refusals, nothing written:** a personal account (the person acting for themself) → 403 "Add members from inside a team."; a member
    → 403; a bad email / name / role / cap → 400 in words.
  - No password field and no password value anywhere in the box, the answer (`MemberAddedAnswer` — `added: "new" | "existing"`) or a log
    line (the hardening golden reads every `console.*` in the route, the store and `lib/mail.ts`, and where the store's first password
    may go).
  - **Parked:** an accept step (pending invites + a page — "or it will only add if they accepts", `docs/TO_IMPLEMENT.md`).
- **Making a login (EM3 — the internal path; EM4: kept for a login with NO team seat).** The box makes a team's logins itself (above);
  the script stays for a login that belongs to no team (a personal account). `teamStore.makeLogin` and the box's new path share the
  login itself (`createFirstLogin` — the first password and the `createUser`); `makeLogin`'s answers and the script's output are
  unchanged. Fable runs, on Daniel's word:
  `npm run login:make -- --email <email> --name "<name>"` (`scripts/make-login.mts`; it reads `.env.local` itself — the first token of
  each value, a name already in the environment wins — and needs `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
  `NEXT_PUBLIC_APP_URL`, `RESEND_API_KEY`; `MAIL_FROM` optional, set it when `NEXT_PUBLIC_APP_URL` points at a dev server) →
  `teamStore.makeLogin(admin, { email, displayName }, appUrl)`:
  - no sending key → 503 "Email is not set up on this server." first; a bad email / name → 400 in words; **a login with that email
    already → 409 "A login with that email exists."** (nothing made or sent — the box seats it);
  - else a **first password** (`lib/firstPassword.ts`: 12 characters from `abcdefghjkmnpqrstuvwxyz23456789` — no i l o 0 1, it is read
    from an email and typed — by `crypto.randomInt`, written `xxxx-xxxx-xxxx`) → `auth.admin.createUser({ email, password,
    email_confirm: true, user_metadata: { display_name, first_password: true } })` → the **profile** finished (`profiles.username` = the
    first free of the name's slug, `<slug>2` … — an address on the client domain takes its local part, so `zoe@ascensuslab.com` signs in
    as `zoe`; `account_id` = **their own id — a personal account**; credits 0) → the email **"Your Ascensus Lab login"** (their login +
    the first password + Sign in → `<NEXT_PUBLIC_APP_URL>/login`). No team seat: a team adds it later in the box ("Add to the team" — the
    existing path, "You're on <team>").
  - the email not sent (or anything else after the `createUser`) → undone, best effort, in this order: the profile row deleted, the login
    deleted (`deleteUser`) → 502 "The email was not sent — nothing was changed. Try again." (any other failure: its own words).
  - the script prints ONE line — `login made: <email> → <username> (<id>) — the email is on its way` — and exits 0; a refusal → its words
    on stderr, exit 1; bad arguments → the usage, exit 2; `--help` → the usage. The libraries' log lines (`mail: <subject> → <to> (<id>)`
    — Resend's id, for the walk's read-back) go to stderr. **The first password lives in `makeLogin` and the email only** — `makeLogin`
    answers `{ id, username }`; no output line of the script and no log line names it (the hardening golden checks both).
  - **What the person receives:** "Your Ascensus Lab login" (the login and the first password, Sign in); then — once added — "You're on
    Ascensus Lab".
- **The first sign-in** (`AuthPage`, EM2 — unchanged in behaviour; LG1: the sign-in itself is the server's, `POST /api/auth/sign-in`,
  which answers `first` = `authCopy.firstSignInNext(user)` on the server) — `user_metadata.first_password === true` →
  `/welcome?sent=1`, else the Feed. On the first, from the browser: `resetPasswordForEmail(<the address the route answered>, {
  redirectTo: <origin>/auth/callback?next=/reset })` (Supabase sends the branded recovery email — THE "change your password" email) then
  `updateUser({ data: { first_password: false } })` so it fires once — both best effort (a failure never blocks the sign-in;
  `console.warn`). `/welcome?sent=1` says "We emailed <email> a link to choose your own password. You can also set it right here." (the
  name prefilled, Password + Repeat, or Later → the Feed); `/welcome` without `sent` is as before. A login made by the script lands in
  their personal account; the team appears in the menu once the box has seated them. A login made by the box (EM4) lands IN THE TEAM
  (its profile's `account_id` is the team); their personal account is in the menu.
- **Remove (EM2: owner seats too — Daniel removes his `daniel` owner seat to add the gmail again).** Soft: `removed_at`; they fall back to
  their personal account; what they made in the team stays, signed. `removeMember` takes ANY live seat (no role filter); the route's
  DELETE refuses the account's own self row (400 "The owner is not capped and cannot be removed.") and the signed-in person's own seat
  (400 "You cannot remove yourself." — another owner removes you); the box shows Remove on every live seat but those two. EM1 follow-up
  (2026-11-05): since TM1f a person has a personal account beside the team, so a removal NEVER switches off the login
  (`profiles.is_active` is not touched); a person acting for the team gets `profiles.account_id` = their own id and the route drops their
  remembered identity, `forgetSession`, as the switch does — another server instance may answer the team for up to 10 s, where
  `requireActiveUser` refuses the removed seat anyway; the confirm says "They fall back to their personal account. What they made in the
  team stays, signed with their name.". **Set cap** stays a member's (an owner seat → 400 `ownerFixed`).
- **The internal path stays:** `create_member(owner, login, password, name, cap, 'ascensuslab.com')` by SQL on Daniel's word (TM1d — the
  password generated inside Postgres, handed over in a 600 file, never in chat or the product); `teamStore.addMember` unchanged, no
  route calls it.
- **The logins (TM1b):** the client e-mail domain is `ascensuslab.com` (Vercel + the worker env, `.env.local`); the stored e-mails moved
  with it (`supabase/team-2026-11/01-login-domain.sql`), `create_client`'s default followed (`02-…`), the junk `$wan_user` login went
  (`03-…`), and `daniel`'s own account became an owner seat of the team with its content moved in (`04-daniel-into-the-team.sql`).
- **Sign in with the name OR the email (LG1, 2026-11-05 — Daniel: "make it so i can login with daniel, adam can login with adam, rhein
  can login just with rhein" → "same for andrei").** `/login`'s first field is **Login** ("you@example.com or your name"); the page only
  checks it is not empty. The name is resolved **on the server** and only the sign-in itself learns the address
  (`lib/auth.resolveLoginEmailWith` — pure — with `lib/loginLookup.ts`'s lookup): an input with "@" → itself, as typed; else the name,
  trimmed and lower-cased, looked up in `profiles.username` (the service role) → that person's auth email (`auth.admin.getUserById`) —
  `daniel`, `adam`, `rhein`, `andrei` are gmail logins; no such username (or an orphan profile) → `<name>@<client domain>` (the
  synthetic logins: `admin`, `team`, `agent`, `poctest`). The old client-side `resolveLoginEmail` stays for its readers.
  - **`POST /api/auth/sign-in { login, password }`** — PUBLIC (no session: `crossSite.isPublicApiPath`, the middleware lets it through
    like the browser-navigation paths; a browser write, so the cross-site rule applies — a storage-origin POST is refused). The cookie
    server client's `signInWithPassword` — the session cookies land on the answer (not httpOnly: the browser client reads them) →
    `{ ok: true, email, first }` (`first` = EM2's flag; the address only after a correct password). **Any refused grant** (a wrong
    password, a name nobody has, an unknown address, an unconfirmed login) → **401 "Wrong login or password."** — never "no such user",
    never the address; a missing field → 400 in words ("Enter your email or name." · "Enter your password."); Supabase's rate limit →
    429 "Too many tries. Wait a minute, then try again."; the auth service or the username lookup not reached → 503 "Could not reach the
    server. Try again.". The audit line is Supabase's own; nothing logs the login, the address or the password.
  - **`POST /api/auth/forgot { login }`** — PUBLIC, the same resolution → an anon server client's `resetPasswordForEmail(<address>, {
    redirectTo: <APP_URL>/auth/callback?next=/reset })` (the templates carry `{{ .TokenHash }}` — the link works from any device) →
    **200 `{ ok: true }` ALWAYS** (a name nobody has, an address with no login, a refusal of the service: the same neutral answer — the
    page's "If that login has a mailbox, the email is on its way."); 400 for an empty login, 429 / 503 in words.
  - Supabase now sees every password sign-in and Forgot from the app's server (Vercel's addresses), not the person's browser — its
    per-IP limits count the app as one caller (the middleware's session refreshes already did).
- **The username is the person's own (LG1 §6 — Daniel: "the name should be the username that they assign it to them freely, so username
  can be changed in settings for your account too").** Settings › **Your account** (`/settings#account`, the first box — EVERY signed-in
  person, in a personal account or a team alike; `docs/SETTINGS.md`): the login email (read only) and **Username** → `PATCH
  /api/account/profile { username }` — trimmed and lower-cased; the rule (2–32 lower-case letters, digits, dots, dashes or underscores
  — `team.ts MEMBER_USERNAME_RE`, profiles.username's CHECK) else 400 in words; another profile's → 409 "That username is taken — pick
  another."; another LOGIN's local part on the client domain (`admin@ascensuslab.com` …: a name never shadows a synthetic login) → the
  same 409; one's own login's local part is theirs. Always the PERSON's row (`user.actorId` — a member seat changes their own, never
  the team's); the identity cache dropped (`forgetSession`) and the menu's name follows (`router.refresh()`). It takes effect at the
  next sign-in; the current session is untouched. EM3's `makeLogin` (and, EM4, the Members box for a login it makes) sets the first one
  (the display name's slug). A team seat's name
  (`account_members.display_name`) stays the owner's to set in Members; profiles has no display-name column, so the box has none.

## Emails (EM1 … EM4 — 2026-11-05 … 2026-11-09)
Daniel, 2026-11-04 late: "would be nice if we can do it with supaabse completely to simplify evertyhing" → "ok so lets do resend then?
i wanna try resend" → "yes it works, please make the emails look nicer in theme" (EM1); 2026-11-05 ~01:50Z: the first-password flow
(EM2); ~07:50Z: logins made internally, the box seats existing logins only (EM3); 2026-11-09: the box invites any email again — a login
made for an address with none (EM4, above). **THE RULE (Fable's decision, EM2):**
- **Supabase Auth sends the TOKEN emails** — recovery, magic link, confirmation, email change — its templates, over Resend's SMTP
  (Fable's config, below).
- **The app sends exactly THREE emails of its own** (EM4), through Resend's HTTP API (`POST https://api.resend.com/emails`, one `fetch`,
  no mail package), from ONE module, **`src/lib/mail.ts`** — the only file in src that names Resend (the team golden checks): **"Your
  Ascensus Lab login"** (a new login with NO team + its first password — `mailTemplates.accessEmail`; sent by `teamStore.makeLogin`,
  triggered ONLY by `npm run login:make` — Fable, on Daniel's word), **"You're on <team>"** (a login that exists got a seat —
  `mailTemplates.teamEmail`; sent by `teamStore.addByEmail`, triggered by an owner's **Add to the team** in the Members box) and
  **"You're invited to <team>"** (EM4: a login made for a seat + its first password — `mailTemplates.inviteEmail`; sent by
  `teamStore.addByEmail` for an address with no login, the same **Add to the team**). The key: **`RESEND_API_KEY`**, a
  sending-only Resend key, **server env only** (never
  `NEXT_PUBLIC_`; Fable sets it on Vercel + `.env.local`); the sender: **`MAIL_FROM`** when set, else `<brand name>
  <noreply@<the app's apex>>` (a dev server's apex is `localhost` — set `MAIL_FROM` there) = "Ascensus Lab" <noreply@ascensuslab.com> (the same as Supabase's). No key → Add to the team (and the script) answers 503
  "Email is not set up on this server." (the staging copy — `SETUP.md` §6). `sendMail` → Resend's id; a non-2xx / the network / the
  10 s timeout → `MailError` (the status and Resend's own words — never the key, never the body). The logs: `mail: <subject> → <to>
  (<id>)`, or `… not sent: <status> <words>`.
- **The look** (`src/lib/mailTemplates.ts`, pure — the golden renders it): the Supabase templates' — the app icon, the letterspaced
  wordmark, a title, one or two sentences, a near-black button, the footer (`Ascensus Lab · www.ascensuslab.com`); inline styles; a
  480 px card on the warm ground `#f3efeb`; text `#1b1917` / `#4a4540` / `#7a746e`. The access email and the invitation add a two-row
  block — **Login** and **First password** in monospace, 15 px, letter-spaced, selectable. Every value HTML-escaped; a `text` part beside
  the html (the login and the password on their own lines); a subject is one line. EM4: the invitation's sentence is "Hi <name>, <the
  inviter> added you to **<team>** on <brand>. Sign in with:" ("you were added to …" with no inviter's name); in it and in "You're on
  <team>", " on <brand>" is dropped when the team's name is the brand's (trimmed, case-blind — no "Ascensus Lab on Ascensus Lab").
- **The walk's way to see one** (no inbox needed): the `mail:` log line (the server's for the box, the script's stderr for a login made)
  carries Resend's id → `GET https://api.resend.com/emails/{id}`
  with the full-access key (Fable's `.env.fable`) shows the html, the text, the status ("delivered"). Fable walks with Resend's test
  address `delivered@resend.dev`.
- **The pipe (Fable's config, 2026-11-04 23:4x–23:58Z, by API):** Supabase Auth's custom SMTP = Resend (`smtp.resend.com`, port 465, user
  `resend`, the password a sending-only Resend key); the sender **"Ascensus Lab" <noreply@ascensuslab.com>**; the domain `ascensuslab.com`
  verified in Resend (DKIM, the `send` MX + SPF, in the Cloudflare zone); the five templates (invite · recovery · magic link ·
  confirmation · email change) one branded HTML set through the Management API, on `{{ .TokenHash }}` → `/auth/callback`. Log:
  `docs/changes/2026-11-05-emails-em1.md`. EM2: the recovery template is the first sign-in's "choose your password" email too — Fable
  rewords it to "Choose your password" so it reads well for both uses.
- **The flows:**
  1. **Making a login** (EM3: `npm run login:make`, Fable — a login with no team) → the app's "Your Ascensus Lab login" → `/login` with
     the login + the first password → the first sign-in → Supabase's recovery email + **`/welcome?sent=1`** (set it there, or Later) →
     the recovery link → `/auth/callback` → **`/reset`**: New password + Repeat → `updateUser({ password })` → the Feed (their personal
     account).
  2. **Add to the team, an address with no login** (EM4) → the app's "You're invited to <team>" → `/login` with the login + the first
     password → the same first sign-in as flow 1 (the recovery email + `/welcome?sent=1` → `/reset`) → the Feed IN THE TEAM (the
     profile's `account_id` is the team; their personal account is in the menu).
  3. **Add to the team, a login that exists** → the app's "You're on <team>" → `/login` as always (the team is in the menu).
  4. **Forgot your password?** (`/login`, under the password field → `/login?view=forgot`) → LG1: `POST /api/auth/forgot { login }` →
     the server resolves the login as sign in does and asks `resetPasswordForEmail(<address>, { redirectTo: <APP_URL>/auth/callback?next=/reset })`
     → the neutral line "If that login has a mailbox, the email is on its way." (a `name@ascensuslab.com` login has no mailbox — the line
     says nothing different) → the link → `/auth/callback` → **`/reset`**.
  5. **EM1's invite** (`inviteUserByEmail` → `/welcome`) and **sign-in link** (`signInWithOtp`) are gone from the app (EM2); `/welcome`,
     `/auth/callback` and `/auth/confirm` stay — an old link still lands. Magic link / confirmation / email change — templates exist;
     nothing in the app asks for them today.
- **How a link lands.** A token-hash link → `/auth/callback?token_hash=…&type=…&next=…` (verifyOtp on the server — any device). A request
  made from the BROWSER with the PKCE code (`?code=`) is exchanged by `/auth/callback`. An implicit-flow `#fragment` (an old EM1 link) →
  `/auth/callback` redirects to `/auth/confirm?next=…`, the browser keeps the fragment, `/auth/confirm` sets the session. A fragment that
  reaches `/login` is handed to `/auth/confirm` too. An expired / used link → `/login?error=link` ("That link has expired or was already
  used. Sign in, or ask for a new link."). `/welcome` and `/reset` are signed-in pages (the middleware sends anyone without a session to
  `/login`), outside the app shell like `/login`; `/auth/*` is public.
- **Limits.** Supabase's email rate limit (30 an hour, project-wide; 60 s per address) bounds the token emails — Forgot shows its "Too many
  tries" line; the first sign-in's recovery email is best effort (a refusal is a `console.warn`, the person can use Forgot). Resend's
  own limits answer as a failed send (502, undone). The redirect allow-list has `https://www.ascensuslab.com/**`.
- **U7's invite code is gone:** `/auth/invite` (a stub that refused every code) and `/login`'s "Create your account" view are deleted;
  `/signup` redirects to `/login`.

## Saved, signed
`GET /api/saved/items` answers each save's `saved_by` and a `people` map (id → name). In team mode the opened item says it —
**never the tile** (Daniel, 2026-11-04): the lightbox's meta line "<folder> · Saved by Daniel · 4 Nov" and the Saved rows'
`Saved by | Daniel · 4 Nov`. A "Saved by" filter is TM2.

## The walk's two seats (Fable — the RLS cannot be tested offline)
1. As the **owner**: Settings › Members shows "Owner" and (in a team) Add to the team (EM4); Settings › Keys has "+ Add key"; a test member made internally (cap $1); the account
   menu then reads the team line; Saved / Characters / History / Feed look as before.
2. As the **member** (a fresh window): `/login` with the username; the account menu "<member> · <owner>" + Member; Characters
   lists the owner's characters; Saved shows the owner's folders, the opened item "Saved by <owner> · <day>"; save one →
   the owner sees "Saved by <member>"; Settings has no Members box and its Keys box reads only (no Add / switch / rename / delete, "Only
   the owner manages the account's keys."); `GET /api/account/members` → 403; a paid run over the cap
   → 402 in words (the dry run still answers). Then the owner removes the member (their next request lands in their personal account; the team is gone from their menu).
