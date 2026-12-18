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
- **Settings › Members only in a team** (Settings › **Team** since SR2, 2026-12-15; `team.mode && team.role === "owner"`; on Costs until ST1, 2026-11-05 — `docs/SETTINGS.md`):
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
- **Every other Lightbox of our outputs** (BY1, 2026-12-18 — `docs/changes/2026-12-18-lightbox-by-by1.md`; the owner: "we dont see who
  made the reel in lightbox"): Made from this (the ✦ use badge on Trending / Saved / the Studio's sources, the Studio's
  Already made), All generations › By original, her page's Made with, ⌘K's opened id: **By | Simon · 17 Dec** — the row's
  own `generations.started_by` (since UF1 every row a run makes carries its run's maker) + the row's day, read once per row
  by `components/feed/rowMakers.ts` (`useByOf` → `lightboxItemsOf`'s `byOf`; one store with the Feed's `useFeedRowStarters`).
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
Settings › **Team** (`/settings#members` — the section's id stays `members`, `#team` too; owners only, and only in a team —
`SettingsPage.sectionsFor`; `docs/SETTINGS.md`). **SR2 (2026-12-15 — the mock-up Bartolic approved):** `components/settings/team/
TeamSection.tsx` + `team.css` (EM1 → EM4's Members box, `costs/MembersBox.tsx`, is deleted): the head "Team · 6 people · 2 waiting
to join" + the one black **Invite**; **Members** (Find someone; Person · Role · Today · Daily cap · Last active · ⋯); **Waiting to
join** (the invites — "Invites (SR2, 2026-12-15)" below); **Removed** (closed by default); the foot "Daily caps reset at midnight
UTC. Owners are never capped.". On the phone (< 700 px) 64 px rows, each opening a bottom sheet. Every write needs an **owner seat
INSIDE a team** (`lib/teamGate.requireTeamOwner({ inTeam: true })` — it opens with `requireActiveUser`: a manager → 403 "Only the
account's owner manages its members.", a personal account → 403 "Add members from inside a team."); the GETs answer in a personal
account too. A login with NO team is still made internally — "Making a login" below.
- **The routes** — each write its own path, so Settings › Activity names it (the event log keeps the method and the path, never the
  body): `GET /api/account/members` → `{ members, defaultCapUsd }` (each person: role, cap, today's spend — owners' too, uncapped —,
  `removedBy`, `lastActiveAt`); `PATCH { id, daily_cap_usd }` (the cap); `DELETE { id }` (Remove); `PATCH /api/account/members/role
  { id, role }`; `POST /api/account/members/restore { id }` (Add back); `POST /api/account/members/reset { id }` (Send password
  reset). EM4's `POST` (add by email — a login made, a first password emailed, the seat at once) is **gone** (SR2): people join
  through an invite.
- **Role** (the row's Role menu, or ⋯ › Change role › Owner / Manager — `teamStore.setMemberRole`): **Owner** = keys, the team, no
  cap; **Manager** = makes content, with a daily cap. To owner the cap goes (the column's default is written — owners are never
  capped); to manager the default $25. Nobody changes their own role (400 "You cannot change your own role." — your row shows the
  role as text); the team's own self row never changes (400 "The team's own row cannot be changed."); not a live seat → 404. **The
  team always keeps an owner:** a demotion that would leave no live owner PERSON (the self row is the team, not a person) → 400 "The
  team needs at least one owner." before the write; two owners demoting each other at once → the count read after the write finds
  none → the change put back, the same 400.
- **Daily cap** (the cell's popover "$ [25] a day", or ⋯ › Set daily cap): a manager's, 0–1000 USD (an owner seat → 400); reset at
  midnight UTC ("The cap" above). **Today**: the person's spend of the cap, a 2 px bar (green < 80 %, amber, red + "Cap reached" at
  100 %); an owner's spend alone.
- **Last active**: the person's newest event on the account (`account_events`, one read of the newest 1000 — `teamStore.lastActiveOf`):
  "Now" (< 5 min), the time today, "Yesterday", "N days ago", "—".
- **Send password reset** (⋯): the auth service's recovery email to the person's OWN login (`resetPasswordForEmail`, as Forgot — the
  link lands on `<APP_URL>/auth/callback?next=/reset`); the owner never sees or sets a password; 429 / 502 in words.
- **Export their activity** (⋯): a link to Settings › Activity for that person (`/settings?person=<id>#activity` — the Activity
  section's own filter, SR3).
- **Activity words** (`lib/activityWords.ts`): Changed a member's role · Changed a member's cap · Removed a member · Added a member
  back · Sent a member a password reset (and the invites' — below).
- **Making a login (EM3 — the internal path; kept for a login with NO team seat).** A team's people join through an invite (SR2 —
  they pick their own password on the join page); the script stays for a login that belongs to no team (a personal account).
  `teamStore.makeLogin` makes the login itself (`createFirstLogin` — the first password and the `createUser`); its answers and the
  script's output are unchanged. Fable runs, on Daniel's word:
  `npm run login:make -- --email <email> --name "<name>"` (`scripts/make-login.mts`; it reads `.env.local` itself — the first token of
  each value, a name already in the environment wins — and needs `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
  `NEXT_PUBLIC_APP_URL`, `RESEND_API_KEY`; `MAIL_FROM` optional, set it when `NEXT_PUBLIC_APP_URL` points at a dev server) →
  `teamStore.makeLogin(admin, { email, displayName }, appUrl)`:
  - no sending key → 503 "Email is not set up on this server." first; a bad email / name → 400 in words; **a login with that email
    already → 409 "A login with that email exists."** (nothing made or sent — a team invites it);
  - else a **first password** (`lib/firstPassword.ts`: 12 characters from `abcdefghjkmnpqrstuvwxyz23456789` — no i l o 0 1, it is read
    from an email and typed — by `crypto.randomInt`, written `xxxx-xxxx-xxxx`) → `auth.admin.createUser({ email, password,
    email_confirm: true, user_metadata: { display_name, first_password: true } })` → the **profile** finished (`profiles.username` = the
    first free of the name's slug, `<slug>2` … — an address on the client domain takes its local part, so `zoe@ascensuslab.com` signs in
    as `zoe`; `account_id` = **their own id — a personal account**; credits 0) → the email **"Your Ascensus Lab login"** (their login +
    the first password + Sign in → `<NEXT_PUBLIC_APP_URL>/login`). No team seat: a team invites it later (the invite's existing-login
    path — the person signs in on the join page).
  - the email not sent (or anything else after the `createUser`) → undone, best effort, in this order: the profile row deleted, the login
    deleted (`deleteUser`) → 502 "The email was not sent — nothing was changed. Try again." (any other failure: its own words).
  - the script prints ONE line — `login made: <email> → <username> (<id>) — the email is on its way` — and exits 0; a refusal → its words
    on stderr, exit 1; bad arguments → the usage, exit 2; `--help` → the usage. The libraries' log lines (`mail: <subject> (<id>)`
    — Resend's id, for the walk's read-back; SR2: no address) go to stderr. **The first password lives in `makeLogin` and the email only** — `makeLogin`
    answers `{ id, username }`; no output line of the script and no log line names it (the hardening golden checks both).
  - **What the person receives:** "Your Ascensus Lab login" (the login and the first password, Sign in); then — once invited — the
    invitation with its join link.
- **The first sign-in** (`AuthPage`, EM2 — unchanged in behaviour; LG1: the sign-in itself is the server's, `POST /api/auth/sign-in`,
  which answers `first` = `authCopy.firstSignInNext(user)` on the server) — `user_metadata.first_password === true` →
  `/welcome?sent=1`, else the Feed. On the first, from the browser: `resetPasswordForEmail(<the address the route answered>, {
  redirectTo: <origin>/auth/callback?next=/reset })` (Supabase sends the branded recovery email — THE "change your password" email) then
  `updateUser({ data: { first_password: false } })` so it fires once — both best effort (a failure never blocks the sign-in;
  `console.warn`). `/welcome?sent=1` says "We emailed <email> a link to choose your own password. You can also set it right here." (the
  name prefilled, Password + Repeat, or Later → the Feed); `/welcome` without `sent` is as before. A login made by the script lands in
  their personal account; the team appears in the menu once they join through an invite. A login made on an invite's join page (SR2)
  chose its own password there — no first password, no `/welcome` — and lands IN THE TEAM (its profile's `account_id` is the team).
- **Remove** (⋯ › Remove from team, red; the confirm "Remove Mia from the team?" — "Mia loses access right away and goes back to their
  personal account. What Mia made stays in the team, signed with their name. You can add them back from Removed at any time."). Soft:
  `removed_at` + **`removed_by`** (SR2's column — the owner who removed it; written without it until the migration is applied); any
  live seat, owner or manager (EM2) — never the account's own self row (400 "The team's own row cannot be changed."), never your own
  (400 "You cannot remove yourself." — another owner removes you), never the last owner (as Role: before the write, and after it when
  two owners remove each other at once — the seat put back). A removal NEVER switches off the login (EM1 follow-up, 2026-11-05 — since
  TM1f a person has a personal account beside the team; `profiles.is_active` is not touched): a person acting for the team gets
  `profiles.account_id` = their own id and the route drops their remembered identity (`forgetSession`) — their next request lands in
  their personal account; another server instance may answer the team for up to 10 s, where `requireActiveUser` refuses the removed
  seat anyway. What they made stays, signed.
- **Removed** (a disclosure, closed by default): "Was a manager · $100 a day · removed 12 Nov by Daniel" (by "you" when it was you;
  no "by" for a seat removed before `removed_by`) + **Add back** → the SAME seat live again with the role, the name and the cap it had
  (removal only stamped it) — no new invite (`teamStore.restoreMember`); a live seat → 409 "That person was not removed.".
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
  next sign-in; the current session is untouched. EM3's `makeLogin` sets the first one
  (the display name's slug); SR2: a login made on an invite's join page picks it there (a free one suggested). A team seat's name
  (`account_members.display_name`) is the invite's Name (the owner's to set); profiles has no display-name column.

## Invites (SR2, 2026-12-15)
Bartolic, approving the mock-up: "managing the members, adding new, sending invites and so on — that part needs to be good and
sound logic". An owner (inside a team — `requireTeamOwner({ inTeam: true })`) invites by **email + name + role** (+ a manager's daily
cap, default $25); the person shows under **Waiting to join** until they open the link and sign in. The table:
`public.account_invites` (`supabase/team-2026-12/01-account-invites.sql`); the store `lib/inviteStore.ts` (server), the words and
shapes `lib/invites.ts` (pure).
- **The invite** (`POST /api/account/invites { email, display_name, role, daily_cap_usd? }` — the dialog "Invite to the team":
  Email, Name, Role as two cards — Owner "Manages keys and the team. No cap." / Manager "Makes content. Has a daily cap." —, the
  cap for a manager, the hint "Mia gets an email with a link to join. The link works once, for 7 days."). In this order: no sending
  key → 503 "Email is not set up on this server." (nothing read or written); a bad email / name / role / cap → 400 in words; the
  address belongs to a login with a LIVE seat on the team → **409 `{ code: "member" }` "Mia is already on the team."**; a waiting
  invite to it (expired or not) → **409 `{ code: "invited", id }` "Mia is already invited (sent 12 Dec)."** — the dialog offers
  **Resend the invite instead**; else the row (a race on the open index → the same 409) → the email; the email not sent → the row
  deleted → 502 "The email was not sent — nothing was changed. Try again.". A removed person is not "on the team": they are added back
  from Removed, or invited again.
- **The link** = `<APP_URL>/join/<token>`: 32 random bytes, base64url (43 characters). **Only its sha256 is stored**
  (`token_hash`, 64 hex — a CHECK); the token itself is in the email and in Copy invite link's one answer, never in a table, a log or
  an event. It works **once** (the accept stamps `accepted_at` — compare-and-swap), for **7 days** from the last link made.
- **The email** (`mailTemplates.joinEmail`, from `mail.ts`): subject "Daniel invited you to <team>", the title "You're invited to
  <team>", "Hi Mia, Daniel added you to the team as a manager.", the **Join the team** button, "The link works once, until 22 Dec. Not
  expecting this? Ignore the email.". **No password, no login** — the person picks theirs on the join page (the goldens check every
  email's html and text).
- **Waiting to join** (`GET /api/account/invites` → `{ invites }`: open and expired, never an accepted or a cancelled one): "Mia ·
  mia@… · Manager · Sent by you · 15 Dec · 7 days left", an expired one tagged **Expired** + "Sent by Adam · 2 Dec". Its ⋯:
  **Resend invite** (`POST /api/account/invites/resend { id }` — a NEW link, 7 days from now, sent again; the old link stops; the
  email not sent → the old link, expiry and count put back, 502), **Copy invite link** (`POST /api/account/invites/link { id }` → `{
  url }`, no email — a new link too: "Link copied. The old link stops working."), **Change role or cap** (`PATCH { id, role?,
  daily_cap_usd?, display_name? }` — an owner's cap goes), **Cancel invite** (`DELETE { id }`, the confirm "Cancel the invite to
  Mia?" — "The link stops working. You can invite them again at any time."; `cancelled_at` + `cancelled_by`, the row stays). Two at
  once → one wins, the other 409 "That invite is no longer waiting." (as for an accepted / cancelled / another team's invite).
- **The join page** (`/join/<token>` — PUBLIC: the middleware's `isPublic`, hubAuto skips it; `noindex`, `no-referrer`; read on the
  server by the token's hash — `inviteStore.joinStateOf`, nothing written; `components/auth/JoinPage.tsx` + `JoinView.tsx`, the
  login page's frame): **invalid** "This invite is no longer valid." (no such token, a replaced link, a cancelled invite — alike) ·
  **used** "This invite was already used." · **expired** "This invite has expired" + "Ask Daniel to send you a new one." · **new**
  (no login with that address): "Join <team>" — "Daniel invited you as a manager.", the email (read only), **Username** (a free one
  suggested), **Password** + **Repeat password** → **Join the team** · **existing** (a login has that address): "Daniel invited
  mia@… as a manager.", **Your password** → **Sign in and join** (+ Forgot password). The read failing → "Could not reach the server".
- **The accept** (`POST /api/invites/accept { token, password, username?, repeat? }` — PUBLIC: `crossSite.isPublicApiPath`; a
  browser write, so the cross-site rule applies; `inviteStore.acceptInvite`): the invite open? invalid 404 · used 409 · expired 410.
  - **An existing login:** the password checked FIRST by signing in on the cookie client (wrong → 401 "Wrong password."; 429 / 503 in
    words) → the invite claimed → the seat (live already → left as it is; removed → back with the invite's role, name and cap; none
    → written) → `profiles.account_id` = the team. A username sent here → 409 "That email has a login now. Reload the page to sign in
    and join.". The team's own login → 404.
  - **A new login:** the username (the rule; free — no profile holds it, it shadows no synthetic login → else 409 taken) and the
    password (≥ 6, the two alike; the auth service's weak-password rule → 400 "That password is too easy to guess. Pick another.") → the
    invite claimed → `auth.admin.createUser` (the address confirmed — the link came to it; a login made meanwhile → 409 loginNow) →
    the profile (the username, `account_id` = the team, credits 0) → the seat → signed in on the cookie client.
  - **A step failing** → the ones before undone, in reverse (the seat, the profile, the login; the invite released) — the link works
    again. Two tabs at once → one claims, the other is refused in the row's words. The cookies land on the answer → `{ ok: true, next
    }` — the app's home; `/login` when the new login's sign-in did not go through (they stay joined).
  - The route drops the person's remembered identity (`forgetSession`) and writes the team's Activity row itself ("Joined the team" —
    the gate never sees a public route).
- **Activity** (the gate's "<METHOD> <path>"; the body is never kept): Invited someone to the team · Changed an invite · Cancelled an
  invite · Resent an invite · Made a new invite link · Joined the team — beside the members' words (above).
- **Privacy:** nothing logs the token, the password or the address — the store's lines carry ids and the mail service's status;
  `mail.ts` logs the subject and Resend's id only (SR2 dropped the address); the answers carry no token (but Copy invite link's
  `{ url }`) and no hash. RLS on `account_invites` with no policy, `anon` / `authenticated` revoked: only the service role reads it.
- **Not set up** (the table missing — PostgREST's PGRST205): the GET answers `{ invites: [], notSetUp: true }` and the section says
  "Invites are not set up yet." (the Invite button off); every invite write → 503 in those words; the join page → invalid. The members'
  `removed_by` column missing → the remove is written without it (and the Removed line has no "by").
- **The migration was APPLIED 2026-12-16 03:42Z** on Bartolic's "Apply it" (on the Pro project, after the 12-16 01:22Z backup). It is
  idempotent: the table, the open index (`account_id, email` where neither accepted nor cancelled), RLS, and `account_members.removed_by`.
- **The golden:** `npm run invites:golden` (`scripts/invites-golden.mts` — an in-memory database and auth service: the token, the
  states, the 409s, the role / last-owner / self rules, the accept new and existing with its undo, no password in any email, the table
  missing, the wiring and the words).

## Emails (EM1 … EM4 — 2026-11-05 … 2026-11-09; SR2 — 2026-12-15)
Daniel, 2026-11-04 late: "would be nice if we can do it with supaabse completely to simplify evertyhing" → "ok so lets do resend then?
i wanna try resend" → "yes it works, please make the emails look nicer in theme" (EM1); 2026-11-05 ~01:50Z: the first-password flow
(EM2); ~07:50Z: logins made internally, the box seats existing logins only (EM3); 2026-11-09: the box invites any email again — a login
made for an address with none (EM4); 2026-12-15: the box and its two emails gone — an invite carries a join link (SR2, "Invites"
above). **THE RULE (Fable's decision, EM2):**
- **Supabase Auth sends the TOKEN emails** — recovery, magic link, confirmation, email change — its templates, over Resend's SMTP
  (Fable's config, below).
- **The app sends exactly TWO emails of its own** (SR2), through Resend's HTTP API (`POST https://api.resend.com/emails`, one `fetch`,
  no mail package), from ONE module, **`src/lib/mail.ts`** — the only file in src that names Resend's service (the team golden checks): **"Your
  Ascensus Lab login"** (a new login with NO team + its first password — `mailTemplates.accessEmail`; sent by `teamStore.makeLogin`,
  triggered ONLY by `npm run login:make` — Fable, on Daniel's word) and **"Daniel invited you to <team>"** (an invite's join link, NO
  password — `mailTemplates.joinEmail`; sent by `inviteStore.createInvite` / `resendInvite`, an owner's **Invite** / **Resend invite**).
  EM4's "You're on <team>" (`teamEmail`) and "You're invited to <team>" with a first password (`inviteEmail`) are gone with the box. The key: **`RESEND_API_KEY`**, a
  sending-only Resend key, **server env only** (never
  `NEXT_PUBLIC_`; Fable sets it on Vercel + `.env.local`); the sender: **`MAIL_FROM`** when set, else `<brand name>
  <noreply@<the app's apex>>` (a dev server's apex is `localhost` — set `MAIL_FROM` there) = "Ascensus Lab" <noreply@ascensuslab.com> (the same as Supabase's). No key → Invite / Resend invite (and the script) answer 503
  "Email is not set up on this server." (the staging copy — `SETUP.md` §6). `sendMail` → Resend's id; a non-2xx / the network / the
  10 s timeout → `MailError` (the status and Resend's own words — never the key, never the body). The logs: `mail: <subject> (<id>)`, or
  `… not sent: <status> <words>` — SR2: never the address.
- **The look** (`src/lib/mailTemplates.ts`, pure — the golden renders it): the Supabase templates' — the app icon, the letterspaced
  wordmark, a title, one or two sentences, a near-black button, the footer (`Ascensus Lab · www.ascensuslab.com`); inline styles; a
  480 px card on the warm ground `#f3efeb`; text `#1b1917` / `#4a4540` / `#7a746e`. The access email adds a two-row
  block — **Login** and **First password** in monospace, 15 px, letter-spaced, selectable. Every value HTML-escaped; a `text` part beside
  the html (the login and the password on their own lines); a subject is one line. SR2: the invitation has NO credentials block — "Hi
  <name>, <the inviter> added you to the team as a manager." ("you were added …" with no inviter's name), the **Join the team** button,
  the link's last day.
- **The walk's way to see one** (no inbox needed): the `mail:` log line (the server's for an invite, the script's stderr for a login made)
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
  2. **An invite, an address with no login** (SR2) → the app's "Daniel invited you to <team>" → **Join the team** → `/join/<token>`:
     a username + a password of their own → the Feed IN THE TEAM (the profile's `account_id` is the team; their personal account is in
     the menu). No first password, no `/welcome`.
  3. **An invite, a login that exists** → the same email → `/join/<token>`: their password → **Sign in and join** → the Feed in the
     team.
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
1. As the **owner**: Settings › Team shows "Owner" and (in a team) the black Invite (SR2: Waiting to join, the join link — "Invites (SR2)"); Settings › API keys has Add key; a test member invited (cap $1); the account
   menu then reads the team line; Saved / Characters / History / Feed look as before.
2. As the **member** (a fresh window): `/login` with the username; the account menu "<member> · <owner>" + Member; Characters
   lists the owner's characters; Saved shows the owner's folders, the opened item "Saved by <owner> · <day>"; save one →
   the owner sees "Saved by <member>"; Settings has no Team section and its API keys read only (no Add / switch / rename / delete, "Only
   the owner manages the account's keys."); `GET /api/account/members` → 403; a paid run over the cap
   → 402 in words (the dry run still answers). Then the owner removes the member (their next request lands in their personal account; the team is gone from their menu).
