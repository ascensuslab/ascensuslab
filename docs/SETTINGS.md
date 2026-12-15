# Settings (`/settings` — ST1, 2026-11-05; the frame SR1, 2026-12-15; Costs SR4, 2026-12-15)

Daniel, 2026-11-05: "right now everything is on costs, there should be like costs and setting please and settings is where
everything else thats not costs its, like keys, conenctors, team" and, as a member seat on the team, "i should not be able as a
member add keys to team". So Costs (`/credits`) keeps the SPEND — the week / month, the stats, By day, By workflow / By character,
the CSV (`docs/CREDITS.md`) — and everything else lives here. The slice logs: `docs/changes/2026-11-05-settings-st1.md` (the page),
`docs/changes/2026-12-15-settings-frame-sr1.md` (the redesign: the frame, Account, API keys, Connections).

## The page (SR1, 2026-12-15)
Bartolic, 2026-12-15: "redesign the settings tab" — the approved mock-up is a two-pane page: a sidebar of sections on the left,
ONE section on the right. `src/app/(app)/settings/page.tsx` (in a `<Suspense>`: the frame reads `useSearchParams`) →
`src/components/settings/SettingsPage.tsx` (the frame; `settings.css` — the frame, the shared buttons / fields / tags, the three
sections' rules; each section's head is `SectionHead` / `SectionBody` / `GroupLabel` in `SectionHead.tsx` + `section.css`).
Opened from the account menu's **Settings** row (`data-menu-settings`); a signed-in page (the middleware sends a browser without a
session to `/login`); no tab lit (`dest.destOf` → none).

- **The sidebar** (desktop, 220 px, glass with a hairline on its right): "Settings" (20/600) in the 60 px title row, then one 32 px row
  per section (radius 5; a 16 px stroke icon + the label; the current one `--m-sel` + 600, `aria-current="page"`; Team shows the
  number of people) and a last row **Costs** — an owner's section (`#costs`, SR4); a seat without it (a manager) gets the row as
  before, a link to `/credits`. Every row is a link (`data-settings-row="<id>"`).
- **The hash is the section.** `/settings` with no hash opens Account; a hash a seat may not open or that is not known opens Account
  too. A hash change (a sidebar row, a link, Back / Forward) switches the section in place — no reload. Older hashes still land:
  `#hub` → Connections, `#team` → Team. The section's box carries `data-settings-section="<id>"`; the root `data-settings`.
- **The phone** (below 700 px, `useIsPhone`): no sidebar. `/settings` with no hash is the list of sections (44 px rows, the same
  icons, Costs last); a section is a pushed screen — the strip reads the section's name, Back → the list (`usePushedStrip`); the
  list's own strip is "Settings", Back → the Feed (`PhoneStrip.pushedOf`). 44 px touch targets, 16 px fields.
- **The old anchors** — `/credits#keys` · `#connect` · `#hub` · `#members` (a bookmark, an old doc, a Trend Hub sign-in sealed before
  ST1 coming back to `/credits?hub=…#hub`) — are sent on to `/settings` with the query and the anchor kept
  (`costsModel.settingsRedirectOf`, a `router.replace` from CostsNext); `/credits` itself stays Costs.

| section | hash | the code | who |
|---|---|---|---|
| **Account** | `#account` (the default) | `settings/AccountSection.tsx`; the words `lib/accountProfile.ts`; the route `api/account/profile` | everyone (the person's own) |
| **API keys** | `#keys` | `settings/KeysSection.tsx` (`docs/PROVIDER_KEYS.md`) | everyone; a MANAGER reads only |
| **Connections** | `#connect` (also `#hub`) | `settings/ConnectionsSection.tsx` → `costs/ConnectPanel.tsx` `ConnectCard` (`docs/MCP.md`) + `costs/HubConnectBox.tsx` `HubCard` (`docs/TRENDING.md`) | everyone (each person's own token, own sign-in) |
| **Team** | `#members` (also `#team`) | `settings/team/TeamSection.tsx` (`docs/TEAM.md`) | an OWNER seat inside a team (`team.mode && team.role === "owner"`) |
| **Activity** | `#activity` | `settings/activity/ActivitySection.tsx` | an OWNER (the account's own, or an owner seat) |
| **Costs** | `#costs` (SR4) | `settings/costs/CostsSection.tsx`; `lib/costs/`; the route `api/account/costs-overview` — "Costs (SR4)" below | an OWNER (the account's own, or an owner seat); a manager's row → `/credits` (`docs/CREDITS.md`) |

## Who sees what
- **An owner** (the account's own owner, or an OWNER SEAT in a team — `team.ts isMemberActor` = the seat's role alone) sees every row:
  Account, API keys, Connections, Team (in a team only — a personal account has no Team: its owner is the only person), Activity, Costs
  (the section).
- **A manager seat** sees Account, API keys (read only), Connections and the Costs row (a link to `/credits`, the spend page).
  Opening `#members`, `#activity` or `#costs` gives Account; `GET /api/account/costs-overview` answers a manager 403.
- **The keys:** owners add, switch, rename and remove; a manager reads the same tables — the name, `····last4`, the balance, which key is
  in use — with no Add key, no Use this key, no rename, no remove, and one line under the head, **"Only owners change keys."**
  (`data-keys-owner-only`). The key dialog (`ui/ProviderKeyPanel.tsx` — opened by a 428, the run sheet, the Studio, the Playground, the
  menu's key row) shows a manager the active key's line + `TEAM_COPY.keysOwnerOnly` + "See the keys in Settings" → `/settings#keys`,
  never the add form. The server is the gate: `/api/account/keys` POST / PATCH / DELETE and the MCP's `add_key` / `rename_key` /
  `activate_key` / `remove_key` answer a manager 403 / a refusal in the same words; GET, the balances, `list_keys` and `key_balance`
  stay everyone's.
- **The connections are per person** (each person's own Claude connector token, their own Trend Hub sign-in) — a manager has both.

## Account
Daniel (LG1 §6, 2026-11-05): "the name should be the username that they assign it to them freely, so username can be changed in
settings for your account too". `AccountSection.tsx` (`data-settings-account`): the state + actions in one hook, the rows in the pure
`AccountView` (the team golden renders it). A flush panel of 56 px rows, the labels in a 160 px column:
- **Email** — the login's address, read only (muted text, not a field).
- **Username** — the name they sign in with (`/login` takes the name or the email — `docs/TEAM.md` "The logins"), prefilled from
  `profiles.username`; **Save** (off while the field equals the username, case folded) → `PATCH /api/account/profile { username }` →
  the toast **"Username saved"** and `router.refresh()` (the account menu's name is the username — the (app) layout's seed). A refusal
  sits under the field in `--m-red`: "Enter a username." · "A username is 2–32 lower-case letters, digits, dots, dashes or underscores."
  (400) · "That username is taken — pick another." (409 — another profile's, or another login's local part on the client domain such
  as `admin`, so a name never shadows a synthetic login). A change takes effect at the next sign-in; the session is untouched.
- **Password** — a quiet **Change password** → `POST /api/auth/forgot { login: <the email> }` (the sign-in page's own reset mail) →
  the toast **"Check your email"**.
- **Team** — in a team only: "Ascensus Lab · Owner" / "· Manager" (the account's name · the seat's role). A personal account has no row.
- **Daily cap** — a manager seat with a cap only: **"$8.20 of $25 used today"** (tabular figures) over a 2 px bar (green under 70 %,
  amber from 70 %, red at 100 %), then "Set by the owners. Resets at midnight UTC." The figures are `memberCap.capToday` — the same
  read the run gate uses (`docs/TEAM.md`).
- A quiet **Sign out** under the panel (the account menu's own sign-out, `AccountMenu.useSignOut`).
- **The route** (`requireActiveUser`; `user.actorId` for the person): `GET` → `{ email, username, cap: { usd, spentUsd } | null }`
  (cap null for an owner, a manager without a cap, or a failed cap read — the rest still answers); `PATCH` → `{ username }` (the same
  as now → nothing written; the unique index's race → the 409), then `forgetSession`.
- **No "Display name":** `profiles` has no such column (a team seat's name is `account_members.display_name` — the owner's, in Team).

## API keys
`KeysSection.tsx` (`data-settings-keys`; `docs/PROVIDER_KEYS.md` for the store and the routes). Per provider — Atlas Cloud ·
OpenRouter · RunPod — a group label with the count and a quiet **Add key**, then a table (`role="table"`), one row per live key:
- **Name** (600; ✎ renames it in place — Enter saves, Escape cancels) · **Key** (mono `····last4` — a key is never shown in full) ·
  **Balance** (Atlas: what it can still spend; OpenRouter: "$x left" under a cap, "$y used" without; a failed check → the amber tag
  **"Could not check"** + its words) — for RunPod the column is **Endpoint** (the first worker's endpoint id, mono) · the active key's
  green tag **"In use"**, or a quiet **Use this key** · icon buttons with full-word labels: check again (Atlas / OpenRouter), rename,
  remove (confirmed in red: "Remove "<name>"?" → "Remove key"; what it made keeps its name with "(deleted)").
- **No key yet:** one muted row — "No key yet — Wan videos need one." / "— the LLM steps need one." / "— the face swap needs one."
- **Add key** opens an inline row at the foot of that table: Name (default "API key N"), the key (a password field), RunPod's endpoint
  id per worker, black **Save key**, quiet **Cancel** → `POST /api/account/keys` (checked server-side, stored encrypted; only the last
  four come back). The new key is made active only when the provider has none. Every write answers all providers' state, which
  replaces the shell's copy (`useKeyMeta`); the balances are read on mount, on check again and for a key with no figure yet
  (`useKeyBalances`).

## Connections
`ConnectionsSection.tsx` (`data-settings-connect`): two cards of the same shape — a 36 px icon tile, the name (15/600), a status dot +
one line, the actions on the right. No explaining paragraphs.
- **Claude connector** (`ConnectPanel.tsx` `ConnectCard`, `data-connect-box`; `docs/MCP.md`): "Connected · last used <today 14:02 /
  yesterday 09:10 / 3 Dec>" (green) or "Not connected". Connected → quiet **Show details** / **Hide details** + quiet red
  **Disconnect** (revokes the current URL, confirmed). Not connected → black **Connect** (makes a token; the new URL is
  shown ONCE in the details, with **Copy**). The details (collapsed): **Connector URL** (masked mono, + **New URL**; older URLs still
  live, each with Revoke; machine keys — RI2 — on their own line), **Agent on** (the switch), **Daily cap** ($), **Jobs at once**,
  **Today** ("$1.20 of $5.00 · 0 of 3 running"), **Set up** — "claude.ai › Settings › Connectors › Add custom connector, then paste the URL."
  + **Copy Claude Code command** (`claude mcp add --transport http <slug> <url>`).
- **Trend Hub** (`HubConnectBox.tsx` `HubCard` + `useHubBox`, `data-hub-box`; `docs/TRENDING.md`): "Not connected · your Trending
  edits go to the agency CRM under your name" (its tooltip: linked automatically when the Lab email has a CRM account with the
  Ascensus Lab switch, not after a Disconnect) + black **Connect** (the sign-in, `/api/agency/oauth/start?return=/settings%23hub`);
  "Connected since 1 November 2026" + quiet red **Disconnect** (confirmed); "The connection expired — connect again" + Connect.
  The sign-in comes back to `/settings?hub=<connected|denied|failed>#hub`: Connections opens and shows the notice (one line;
  denied / failed in `--m-red`); the query is taken off the address.

## Team
The Team section is `settings/team/TeamSection.tsx` — the people, the seats, the caps, adding someone by email: `docs/TEAM.md`
"The Members page".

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

## Costs (SR4, 2026-12-15)
Bartolic, 2026-12-15: "for owners i want the settings to currently display current cost in settings too like all the
subscriptions that are being used too and like all the api keys that are used in the app". The last section (`#costs`,
`data-settings-costs`), for OWNERS only (the frame's owner rule — `SETTINGS_SECTIONS` `owner: true`; a manager's `#costs` opens
Account, the route answers a manager 403 "Only owners see the costs."). `src/components/settings/costs/CostsSection.tsx`
(`useCostsSection` + the pure `CostsSectionView`), `costs-section.css` (loaded by the route's page), the words in
`lib/costs/overview.ts` (`COSTS_SECTION_COPY`). The head **Costs** + a quiet **Open full costs** → `/credits` (the Costs page,
unchanged). Then three groups:
- **This month** — four tiles (tabular figures; two per row on the phone):
  - **Spent in the app this month** — LIVE, the Costs page's OWN Month number: the same ledger (`components/costs/costLedger.ts`
    `useCostLedger`, moved out of `CostsNext.tsx` unchanged — both read it) and the same rule (`costsModel.costsView(ledger,
    "month", now, null).total`), on the viewer's calendar; the sub-line is its range ("December so far"); nothing spent → "$0".
    Never a second money rule: the server does not count spend.
  - **Subscriptions a month** — FIXED: the plans' monthly fees of `services.ts` (`subscriptionsOf`: Supabase $25 + Vercel $20 +
    ElevenLabs $22 + domains ≈ $8 = "≈ $75.00", "4 plans · as of 14 Dec"). The metered bills (R2 storage, Trigger.dev compute) are
    in the table, not in this sum.
  - **Atlas balance** · **OpenRouter** — LIVE: the account's ACTIVE key ("$2,626 left" · "Main ····7Q2m · live"; OpenRouter "$x
    left" under a cap, "$y used" without — Settings › API keys' words).
- **Subscriptions and services** — a table (`role="table"`): Service · Plan ("—" unknown) · Price ("$25 a month", "$20 a month +
  usage", "≈ $16 a month", "Free", "Pay as you go", "Prepaid", "—") with one short fact under it (≈ 1,078 GB stored, December's
  Actions minutes ran out 15 Dec, ≈ $920 a month at the recent pace …) · What it's for · **Now** · a quiet **Billing** link (the
  vendor's public billing page, a new tab). The group label says "Plans and prices as of 14 Dec · Now is live".
- **Keys the app uses** — one line first: "Atlas Cloud, OpenRouter and RunPod keys live in [API keys](#keys)" (the account's own
  provider keys are not env). Then one row per server SECRET: the name (mono) · the service + where it is set (Vercel · GitHub
  secret (deploy) · Trigger.dev) · what it does in plain words · **Set** (green tag) / **Missing** (amber tag) in THIS deployment.
  The group label carries the count and "N missing".
- **The phone** (below 700 px): the tiles 2 per row; a table row stacks — the name over its reading (a service: name + Billing,
  Now, the price; a key: name + its tag, what it does); no header rows; 44 px targets.

**Which numbers are live and how each is read** (`lib/costs/overviewServer.ts`, server only; every read a free GET, in parallel,
each bounded to **3 s** — a slow or failed one shows the amber **"Could not read"** + short words, the rest still answer):
- **Atlas Cloud** — the account's active Atlas key, decrypted on the server (`providerKeyStore.getActiveProviderKey`, the session's
  service-role client) → `lib/atlas.getAtlasBalance` (`GET /public/v1/balance`, the same read as Settings › API keys).
- **OpenRouter** — the active OpenRouter key → `lib/openrouter.getOpenrouterKeyInfo` (`GET /api/v1/key`: usage, the cap, what is left).
- **ElevenLabs** — `ELEVENLABS_API_KEY` → `lib/dubbing/subscription.readElCredits` (`GET /v1/user/subscription`): "130,423 of
  307,080 used" · "176,657 left · resets 2 Jan".
- **WaveSpeed** — `WAVESPEED_API_KEY` → `GET https://api.wavespeed.ai/api/v3/balance` (`{ code, message, data: { balance } }`, USD;
  WaveSpeed's documented balance read — added here, read nowhere else): "$50.25 left".
- **RunPod** — "—": its key reads no balance in this app (`docs/PROVIDER_KEYS.md`; RunPod's GraphQL balance read was not added).
  The rest (Supabase, Vercel, Trigger.dev, R2, domains, GitHub, Resend) have no key on the server that reads a bill → "—".
- No key to read with → "—" (its tooltip says why: "No Atlas Cloud key on this account", "WAVESPEED_API_KEY is not set").
- The readings are kept per ACCOUNT on the server instance for **5 minutes** (one minute when one failed); two requests at once
  share one set of reads. The key rows are worked out on every request.
- Proven on fixtures only: the build container cannot reach api.atlascloud.ai / openrouter.ai / api.elevenlabs.io /
  api.wavespeed.ai. The first real reading is the logged-in walk.

**The static facts** live in ONE module, `src/lib/costs/services.ts` (`SERVICES`): per service its plan, price (`kind`: monthly ·
usage · free · payg · prepaid · unknown), what it's for, one short note, the billing URL (static https, no account id, no token),
which live read it has, and `asOf` ("2026-12-14" — the running-cost audit of that day; ElevenLabs' Creator $22 from
`lib/dubbing/price.ts`'s reading of 2026-12-12). **Updating a price = one edit there** (and its `asOf`); a value nobody knows is
`plan: null` / `{ kind: "unknown" }` → "—", never a guess. The inventory of keys is ONE module too, `src/lib/costs/appKeys.ts`
(`APP_KEYS`: name · service · purpose · where; `APP_SETTINGS`: the names the code reads that are not secrets). A new secret in the
code must be listed there — `npm run costs-overview:golden` A reads every env name in `src/` + `trigger.config.ts` and fails on one
in neither list.

**No value is ever returned.** The route answers `{ month: { subscriptionsUsd, subscriptionCount, approx, asOf }, services: [{ id,
name, plan, price, monthlyUsd, purpose, note, billingUrl, asOf, now }], keys: [{ name, service, purpose, where, set }], at }`
(`private, no-store`). A key row is presence ONLY — `Boolean(env[name]?.trim())`: no value, no hash, no first or last characters;
nothing is logged. The account's provider keys are decrypted only to make the reads and never leave the server (the answer carries
the key's name and `····last4`, as Settings › API keys does). A failure answers words, never an error's text.

## The words that point here
Every key-related sentence says **Settings › Keys**: the run sheet's "No key saved · add one in Settings › Keys", the Models page's and the
Playground's no-key lines, `providers.noKeysText` ("No OpenRouter key on this account — add one in Settings › Keys." — `NO_KEYS_TEXT_RE`
still recognises the "Costs › Keys" of the sentences stored before), the llm node's `NO_LLM_KEY`, an upscale's / a carousel slide's
refused key ("Check it under Settings › Keys."), the MCP's no-key words and key-tool descriptions, the Studio's "Connect it on Settings" /
"Top up on Settings" (both → `/settings#keys` — API keys carries the balance). The section is titled "API keys"; the sentences keep
"Settings › Keys" (pinned words, the engine's scrub reads them). The connector: the MCP's "switched off (Settings › Claude connector ›
Safety)" words and the Studio's Claude badge → `/settings#connect` (the account menu's Connect row went with SR1). Trend Hub: the
428 "Connect your CRM account on Settings to edit Trend Hub." (the toast's action "Settings" → `/settings#hub`), the sign-in's return
path `/settings#hub` (`hubOauth.HUB_RETURN_DEFAULT`, the start link `?return=/settings%23hub`, the callback's fallback), and no session
→ `/login?next=/settings`. The spend's words ("This week", the Costs page's rules, "History and Costs keep them") stay on Costs.

## Proven offline
`npm run costs-overview:golden` (SR4 — the key inventory against every env name the code reads, planted misses; presence only;
the static facts and their words; the live reads on fixture answers; the 3 s timeout, the parallel reads, the cache; the route
through the session gate: 401, a manager's 403, an owner's answer with no env value, no provider key, no ciphertext; the frame's
Costs row per seat; the view; the month's number = the Costs page's; the CSS); `npm run team:golden` N (SR1 — API keys per role: the tables, the add row, no full key; the frame's sections per seat, the hash →
section, the sidebar's rows; Costs without the boxes), O (the profile route through the fake session: 401, the actor's row, the rule,
the 409s incl. a synthetic login's local part, the race, forgetSession, the cap; AccountView's rows incl. the team line and the cap's
bar; Account first and ungated), H (the account menu: no Connect row, the shared sign-out), K (isMemberActor by role; an owner seat in a
team through the keys route and the MCP) and X (WD1 — the log, the words, the box); `shell:golden` (the menu's rows without Connect,
`/settings` pushed on the phone, no tab lit); `hardening:golden` H (`/settings` behind the sign-in gate like `/credits`) and C (the OAuth
start / callback → `/login?next=/settings`); `hub:golden` K / M (the return path, the Trend Hub card's states and notices, Connections
holding it under the Claude connector's, the 428 words); `brand:golden` (the card's `claude mcp add` line); `raw-intake:golden` G (machine
keys on their own line in the connector's details); `dubbing:golden` (the menu's rows); `reviews:ui-golden`, `studio:ui-golden`,
`keys:golden`, `models:page-golden`, `run-sheet:ui-golden`, `workflows:nodes-golden`, `mcp:manage-golden`, `mcp:carousel-golden`,
`carousel:bulk-golden`, `guard:golden` (the words).
