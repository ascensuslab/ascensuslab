# Settings (`/settings` — ST1, 2026-11-05)

Daniel, 2026-11-05: "right now everything is on costs, there should be like costs and setting please and settings is where
everything else thats not costs its, like keys, conenctors, team" and, as a member seat on the team, "i should not be able as a
member add keys to team". So Costs (`/credits`) keeps the SPEND — the week / month, the stats, By day, By workflow / By character,
the CSV (`docs/CREDITS.md`) — and everything else moved here, unchanged. The slice log: `docs/changes/2026-11-05-settings-st1.md`.

## The page
`src/app/(app)/settings/page.tsx` → `src/components/settings/SettingsPage.tsx` (the boxes' styles: `costs.css`; the page's frame:
`settings.css`). Opened from the account menu's **Settings** row (`data-menu-settings`); a signed-in page (the middleware sends a
browser without a session to `/login`); no tab lit (`dest.destOf` → none). The boxes, in this order, each with its anchor:

| group | box | anchor | who |
|---|---|---|---|
| **Your account** | Your account — the login email + the username (`settings/AccountBox.tsx`, LG1 §6) | `#account` | EVERYONE (the person's own, personal or team) |
| **Keys** | Keys — Atlas Cloud · OpenRouter · RunPod (`costs/KeysBox.tsx`, `docs/PROVIDER_KEYS.md`) | `#keys` | everyone; a MEMBER reads only |
| **Connectors** | the Claude connector (`costs/ConnectPanel.tsx` ConnectBox, `docs/MCP.md`) | `#connect` | everyone (each person's own token) |
| | Trend Hub (`costs/HubConnectBox.tsx` + `useHubBox`, `docs/TRENDING.md`) | `#hub` | everyone (each person's own sign-in) |
| **Team** | Members (`costs/MembersBox.tsx`, `docs/TEAM.md`) | `#members` | an OWNER seat inside a team only (`team.mode && team.role === "owner"`) |
| **Activity** | Activity — the account's event log (`settings/ActivityBox.tsx`, WD1) | `#activity` | EVERYONE of the account (owner and member alike, personal or team) |

- **The desktop:** the title row "Settings" (Costs' `.co-title`) over the boxes on Costs' `.co-keys` frame (a hairline under the title
  — `settings.css`), inside the `.co-page` scroller. **The phone** (below 700 px): the shell's pushed strip "Settings", Back → the Feed
  (`PhoneStrip.pushedOf`), the boxes on the `.cp-keys` frame inside the `.cp-page` scroller. Every box keeps its classes and `data-*`
  hooks; the page root carries `data-settings` (Costs' keeps `data-costs`).
- **An anchor** (`/settings#account`, `#keys`, `#connect`, `#hub`, `#members`, `#activity`) brings its box into view inside the page's own scroller — on load and
  on a hash change (each box's own effect; Keys' is `SettingsPage.KeysSection`).
- **The old anchors** — `/credits#keys` · `#connect` · `#hub` · `#members` (a bookmark, an old doc, a Trend Hub sign-in sealed before
  the deploy coming back to `/credits?hub=…#hub`) — are sent on to `/settings` with the query and the anchor kept
  (`costsModel.settingsRedirectOf`, a `router.replace` from CostsNext); `/credits` itself stays Costs.

## Your account (LG1 §6, 2026-11-05)
Daniel: "the name should be the username that they assign it to them freely, so username can be changed in settings for your account
too". The FIRST box, above Keys, for every signed-in person (`data-settings-account`; it is the PERSON's — a member seat sees their own,
never the team's). `src/components/settings/AccountBox.tsx` (`useAccountBox` + the pure `AccountBoxView`), the words and the rule in
`src/lib/accountProfile.ts`, the route `src/app/api/account/profile/route.ts`, the store `lib/loginLookup.ts` (`ownUsername`,
`changeUsername`), the frame's rules in `settings.css` (the fields are Members' `.mb-field`).
- **Email** — the login's address, read only (text, not a field).
- **Username** — the name they sign in with (`/login` takes the name or the email — `docs/TEAM.md` "The logins"), prefilled from
  `profiles.username` (EM3's `makeLogin` set it from the display name); under it "2–32 lower-case letters, digits, dots, dashes or
  underscores — the name you sign in with"; **Save** (off while the field equals the username, case folded) → `PATCH /api/account/profile
  { username }` → the toast **"Username saved"** and `router.refresh()` (the account menu's name is the username — the (app) layout's
  seed). A refusal sits under the field in `--m-red`: "Enter a username." · "A username is 2–32 lower-case letters, digits, dots, dashes
  or underscores." (400) · "That username is taken — pick another." (409 — another profile's, or another login's local part on the
  client domain such as `admin`, so a name never shadows a synthetic login).
- **The route** (`requireActiveUser`; `user.actorId` throughout): `GET` → `{ email, username }`; `PATCH` → `{ username }` (the same as
  now → nothing written; the unique index's race → the 409), then `forgetSession`. A change takes effect at the next sign-in; the
  current session is untouched.
- **No "Display name":** `profiles` has no such column (a team seat's name is `account_members.display_name` — the owner's, in Members).

## Activity (WD1, 2026-11-06)
Daniel: "we dont have to make any visual changes to most of the changes but we just need a log on everything in the settings visible
to all". The LAST box (`#activity`, `data-settings-activity`), for EVERY person of the account — no role gate (a member sees it like an
owner), in a personal account too. `src/components/settings/ActivityBox.tsx` (`useActivity` + the pure `ActivityBoxView`), the words in
`src/lib/activityWords.ts` (pure), the route `src/app/api/account/events/route.ts`, the log `src/lib/accountEvents.ts` (`docs/TEAM.md`
"Who did it (WD1)" — what is and is not recorded), the frame's rules in `settings.css`.
- **The title Activity**, then one quiet line per event, newest first: **`daniel · 5 Nov 14:02 · Added a picture to the Library`** —
  the person (the account's people's name; an id nobody names → "someone") · the day and time on the viewer's own calendar (24 h) ·
  the action IN WORDS (`APP_WORDS` for the app's `"<METHOD> <path>"`, `MCP_WORDS` for a tool — every gated write route and every
  logged tool has words, pinned by the team golden); a connector's tool call adds **`· connector`**; a failed one (status ≥ 400 — the
  MCP's; the app's rows are attempts, status null) **`· failed`** in `--m-mute`; an action without words shows **as stored, in mono**
  (never hidden). No target ids, no counts, no explainer. **Load more** at the foot (the next 50 — `before` = the last id shown;
  only after a full page); empty → **"Nothing yet."**; "Loading…" while it reads; a failed read → its words in `--m-red`. Read on
  open and on Load more (no Realtime). The phone: the same box in Settings' flow (14 px lines, a 40 px Load more).
- **The route** `GET /api/account/events?before=<id>&limit=<1…100, default 50>` (`requireActiveUser`; the ACCOUNT's rows — `user.id`;
  read with the service role) → `{ events: [{ id, at, actor: { id, name } | null, source, action, targetIds, status }] }` — the names
  from `teamStore.readPeople` (account_members' display names, removed seats too; the account's self row for the owner). The table
  missing (before `supabase/phase-ce-account-events.sql`) → `{ events: [] }` — the box reads "Nothing yet.".

## Who sees what
- **A MEMBER seat reads the keys** (`useTeam().role === "member"`): the three providers' keys as the owner sees them — the name,
  `····last4`, which one is active (the switch drawn, disabled — `data-key-active-mark`, never `data-key-activate`), the balance and its
  ↻ — with NO "+ Add key", NO switch, NO ✎ rename, NO ✕ delete and no per-provider notes; one line under the title,
  **"Only the owner manages the account's keys."** (`TEAM_COPY.keysOwnerOnly`, `data-keys-owner-only`). The key dialog
  (`ui/ProviderKeyPanel.tsx` — opened by a 428, the run sheet, the Studio, the Playground, the menu's key row) shows a member the active
  key's line (or "No key on this account yet.") + the same line + "See the keys in Settings" → `/settings#keys`, never the add form.
- **Owner seats manage the keys** — the account's own owner and every OWNER SEAT in a team (`team.ts isMemberActor` = the seat's role
  alone, since ST1: before it, anyone acting in another account counted as a member, so even an owner seat could not add the team's keys).
  The server is the gate: `/api/account/keys` POST / PATCH / DELETE and the MCP's `add_key` / `rename_key` / `activate_key` / `remove_key`
  answer a member 403 / a refusal in the same words; GET, the balances, `list_keys` and `key_balance` stay everyone's.
- **The connectors are per person** (each person's own Claude connector token, their own Trend Hub sign-in) — a member has both.
- **Members** — an owner inside a team; a personal account has no Team box (its owner is the only person). **Add to the team** (EM4,
  2026-11-09) takes any email: a login that exists gets the seat + "You're on <team>"; an address with no login gets one made by the
  server (a first password, emailed in "You're invited to <team>" — the box never shows it) and lands in the team on its first sign-in.
  The form reads "Add someone by email"; the hint "They get an email. No login yet? We make one and send a first password."
  (`docs/TEAM.md` "The Members page").

## The words that point here
Every key-related sentence says **Settings › Keys**: the run sheet's "No key saved · add one in Settings › Keys", the Models page's and the
Playground's no-key lines, `providers.noKeysText` ("No OpenRouter key on this account — add one in Settings › Keys." — `NO_KEYS_TEXT_RE`
still recognises the "Costs › Keys" of the sentences stored before), the llm node's `NO_LLM_KEY`, an upscale's / a carousel slide's
refused key ("Check it under Settings › Keys."), the MCP's no-key words and key-tool descriptions, the Studio's "Connect it on Settings" /
"Top up on Settings" (both → `/settings#keys` — the Keys box carries the balance). The connector: the MCP's "switched off (Settings ›
Claude connector › Safety)" words, the account menu's Connect and the empty reviews board's Connect → `/settings#connect`. Trend Hub: the
428 "Connect your CRM account on Settings to edit Trend Hub." (the toast's action "Settings" → `/settings#hub`), the sign-in's return
path `/settings#hub` (`hubOauth.HUB_RETURN_DEFAULT`, the start link `?return=/settings%23hub`, the callback's fallback), and no session
→ `/login?next=/settings`. The spend's words ("This week", the Costs page's rules, "History and Costs keep them") stay on Costs.

## Proven offline
`npm run team:golden` X (WD1 — the log's two choke points, the route, the words, the box, Activity last in both layouts, phase-ce),
O (LG1 §6 — the profile route through the fake session: 401, the actor's row, the rule, the 409s incl. a
synthetic login's local part, the race, forgetSession; the box's render; the box FIRST in both layouts, ungated), N (the Keys box and the key dialog per role, the page's boxes in order with their anchors in both layouts, Costs
without the boxes) and K (isMemberActor by role; an owner seat in a team through the keys route and the MCP); `shell:golden` (the
menu's Settings row and Connect's href, `/settings` pushed on the phone, no tab lit); `hardening:golden` H (`/settings` behind the
sign-in gate like `/credits`) and C (the OAuth start / callback → `/login?next=/settings`); `hub:golden` (the return path, the box on
SettingsPage, the 428 words); `reviews:ui-golden`, `studio:ui-golden`, `keys:golden`, `models:page-golden`, `run-sheet:ui-golden`,
`workflows:nodes-golden`, `mcp:manage-golden`, `mcp:carousel-golden`, `carousel:bulk-golden`, `guard:golden` (the words).
