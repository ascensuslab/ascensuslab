# 2026-11-05 · ST1 — Costs splits into Costs and Settings; members read the keys, owner seats manage them (Fable; one Opus agent)

**Ask.** Daniel, 2026-11-05 ~08:5xZ, as a MEMBER seat on the team (cap $100): (1) "i should not be able as a member add keys to team" —
the Keys box offered him the Add form (the server refused the write with 403, the box did not know); (2) "right now everything is on
costs, there should be like costs and setting please and settings is where everything else thats not costs its, like keys, conenctors,
team". Found by Fable: `team.ts isMemberActor` counted EVERY person acting in another account as a member (`actorId !== id`) — since
TM1e the team is its own account that nobody signs in as, so even an OWNER seat could not add the team's keys (the team holds none).

**The slice.**
- **The rule.** `isMemberActor(who)` = `who.role === "member"` — the seat's role alone (TM1c); an owner seat in a team is an owner, a
  person with no role is the owner of their own account. The keys route (POST / PATCH / DELETE) and the MCP key tools call it unchanged.
- **`/settings`** (`src/app/(app)/settings/page.tsx` → `src/components/settings/SettingsPage.tsx` + a small `settings.css`; the boxes keep
  `costs.css`): the title "Settings" (desktop), the shell's pushed strip "Settings" → back the Feed (phone), then the boxes that left
  Costs, moved, not rewritten — **Keys** `#keys` (KeysBox), **Connectors** `#connect` (the Claude connector) and `#hub` (Trend Hub +
  `useHubBox`), **Team** `#members` (MembersBox — an owner seat inside a team, Costs' old gate). Every `data-*` hook and class kept; the
  root carries `data-settings`. An old `/credits#keys · #connect · #hub · #members` URL is sent on to `/settings` (query + anchor kept —
  `costsModel.settingsRedirectOf`), so a Trend Hub sign-in sealed before the deploy still lands on its box.
- **Costs** keeps the spend: the title + Week ∣ Month, the stats, By day, By workflow / By character, the CSV, the credits view — the four
  boxes out, desktop and phone. `/credits` stays the path, the phone title "Costs".
- **A member reads the keys** (`useTeam().role === "member"`): the Keys box lists them (name, ····last4, the active one — the switch drawn,
  disabled — the balance and its ↻) with NO "+ Add key", switch, ✎ or ✕, and one line "Only the owner manages the account's keys."; the
  key dialog (`ProviderKeyPanel`, from a 428 / the run sheet / the Studio / the Playground / the menu's key row) shows a member the active
  key + that line + "See the keys in Settings", never the add form.
- **The account menu:** This week → `/credits` · the key row (the dialog) · … · Costs → `/credits` · **Settings → `/settings`** (new,
  `data-menu-settings`) · Connect → `/settings#connect` · Sign out.
- **The words** (everything key-related says "Settings › Keys"): the run sheet, the Models page, the Playground, `providers.noKeysText`
  (`NO_KEYS_TEXT_RE` also keeps recognising the stored "Costs › Keys" sentences), the llm node's `NO_LLM_KEY` (→ the worker redeploys —
  `src/lib/workflows/`), the upscale / carousel refused-key words, the key dialog ("Manage keys in Settings" → `/settings#keys`), the
  Studio ("Connect it on Settings" / "Top up on Settings" → `/settings#keys`), the MCP (`keyWords.ts`, the key tools' words and
  descriptions, the switched-off words "Settings › Claude connector › Safety" in `guard.ts`, `tools/atlas.ts`, `tools/manage.ts`),
  Trend Hub (the 428 "Connect your CRM account on Settings to edit Trend Hub.", the toast's action "Settings" → `/settings#hub`, the
  OAuth return `/settings#hub`, no session → `/login?next=/settings`), the empty reviews board's Connect → `/settings#connect`. The
  spend's words stay on Costs. Still 92 MCP tools (names unchanged).

**Files.** NEW `src/app/(app)/settings/page.tsx`, `src/components/settings/{SettingsPage.tsx,settings.css}`, `docs/SETTINGS.md`, this
file. EDIT `src/lib/team.ts`, `src/components/costs/{CostsNext,KeysBox,HubConnectBox,ConnectPanel,MembersBox}.tsx` + `costsModel.ts`,
`src/components/ui/ProviderKeyPanel.tsx`, `src/components/shell/{AccountMenu,PhoneStrip,dest,KeyMeta}`, the word files (`models/modelsView`,
`run/runSheetView`, `playground/llmPageView`, `studio/{studioView,imageView}`, `reviews/Cards`, `trending/trendingModel`, `lib/providers`,
`lib/workflows/nodes/llm`, `lib/upscaleStart`, `lib/carousel/retry`, `lib/mcp/{keyWords,guard,auth,tools/atlas,tools/manage}`,
`lib/trending/{hub,hubCalls,hubOauth}`, `lib/providerKeys`, `lib/useKeyBalances`), `src/app/api/agency/oauth/{start,callback}/route.ts`,
the goldens, the docs (CREDITS, TEAM, PROVIDER_KEYS, MCP, MCP_CHEATSHEET, TRENDING, STUDIO, MODELS, REVIEWS, UPSCALE, WORKFLOWS_RAW,
TO_IMPLEMENT, AGENT_ONBOARDING, BRAND, SWAP_QWEN21). Untouched: `supabase/**`, `src/lib/wan/**`, `src/lib/apiRoute.ts`,
`src/lib/teamStore.ts`, `src/lib/mail*.ts`, the auth pages, the switch route, `.env*`. No SQL, no email, no paid call.

**Gates (agent, 2026-11-05 ~09:3xZ — `date -u`).** tsc 0 · lint 0 errors (27 warnings, pre-existing) · team 212 (was 202) · shell 128
(was 127) · hardening 91 (was 90) · hub 104 · reviews:ui 65 · keys 108 · studio:ui 343 · models:page 321 · run-sheet:ui 120 ·
workflows:nodes 282 · mcp:manage 225 · mcp:carousel 110 · carousel:bulk 64 · guard 37 · mcp 127 · mcp:read 292 · mcp:notes 48 (92
tools) · brand 52 · wan 7/7 · every other golden green · build clean (one build). `carousel:golden` cannot run in this clone (it reads
the untracked `design/loop/carousel/samples/…`; its one word repinned blind). Fable walks `/settings` and `/credits` at 1440 light +
dark and 390, as an owner seat and as a member seat.

**Migration?** None — code and words only (the keys stay the account's; the role is TM1c's seat role, already read everywhere).

**Fable's walk (`design/showcase/st1-walk.mjs`, untracked; the dev server; 09:3x–09:4xZ): 11/11 as the OWNER seat (admin) and 11/11 as
the MEMBER seat (daniel, cap $100), 0 console errors each.** `/settings` at 1440 light + dark: the title, the boxes in order Keys →
Claude connector → Trend Hub (→ Members for the owner only); the owner gets "+ Add key" per provider (the team holds no key yet — the
switches draw per key), the member the read-only box with "Only the owner manages the account's keys.", no add / switch / rename /
delete, and no Members box; `/credits` is the spend only ("By day · Nothing spent in this range." for the fresh team; no keys, no
connector, no Trend Hub, no Members); `/credits#hub` loaded fresh → `/settings#hub`; the account menu: Costs → /credits, Settings →
/settings, Connect → /settings#connect, the TEAM pill; the phone (390): the pushed "Settings" strip with the boxes, Costs without them.
`carousel:golden` could not run in this clone before or after (an untracked samples folder is missing) — its one word repinned blind.
**Pushed as 95e3619 (09:51Z) → run 42005903813 green (Vercel + the worker) → the /login etag flipped 09:56:03Z → LIVE:** prod-api-session-check 7/7; the walks against the live site 11/11 as admin (owner) and 11/11 as daniel (member), 0 console errors (10:0xZ).
