# 2026-11-04 · TM1 — the team account: members, the account's data shared, Saved signed "by X" (Fable — BACKEND; one Opus agent)

**Claim (2026-11-04 14:22Z, in flight).** NEW `supabase/phase-by-team-accounts.sql` (+ rollback), `src/lib/{team,memberCap,teamStore,useTeam}.ts`,
`src/app/api/account/members/route.ts`, `src/components/costs/MembersBox.tsx`, `scripts/team-golden.mts`, `docs/TEAM.md`. EDIT `src/lib/apiRoute.ts`
(requireActor; requireActiveUser answers the ACCOUNT id + actorId / role), `src/app/(app)/layout.tsx`, `src/lib/useUser.ts`, `src/lib/useUserRowsChannel.ts`,
the direct-read components only where they filter `user_id` or build a channel, `src/lib/mcp/auth.ts` + the MCP route + ctx, the api-tokens routes,
TH2's routes + `trending/hub.ts`, `src/lib/saved/**` + the saved routes + `SavedPage` / `SaveRows` (the "Saved by" chip), `costs/CostsNext.tsx`,
`shell/{AccountMenu,AppShell}.tsx`, the run / generation / mark / copy / upload / character insert sites (the actor columns), the run routes + the MCP
run tools (the member cap), the goldens named in the brief, `docs/CREDITS.md`, `docs/MCP.md`. Untouched: `src/lib/wan/**`, the Studio files, the mirror,
`providerKeyStore.ts` (keys stay the account's).

**Ask.** Daniel, 2026-11-04: the TEAM plan's four decisions (`2026-11-04-team-plan.md`) → "ok yeah lets do it" → "lets do the saved characters first
with team members".

**Decision (the shape).** The account = the owner's user id; nothing moves. A member = a new auth user made by the owner (`create_member`, a
security-definer function modelled on `create_client`), whose `profiles.account_id` = the owner. Every row's `user_id` stays the account; the
24 select-own policies become `user_id = acting_account_id()` (the actor's profile's account). `requireActiveUser()` answers the ACCOUNT id as
`user.id` (the 113 route sites keep working) plus `actorId` / `role`; the per-person tables (api_tokens, agency_connections, the profile's name)
use the actor. New nullable actor columns (`saved_items.saved_by`, `saved_folders.created_by`, `generations.started_by`, `workflow_runs.started_by`,
`source_marks.marked_by`, `trending_copies.queued_by`, `wardrobe_items.uploaded_by`, `characters.created_by`) written now; shown only on Saved
("Saved by X", team mode only — an individual account looks as today). Members' paid runs are capped per day (`account_members.daily_cap_usd`,
402 in words); owners uncapped. The Members box on Costs (owner only): add, set cap, remove (soft). The MCP token's person resolves the account.

**Migration.** `supabase/phase-by-team-accounts.sql` — applied by Fable after a backup check, BEFORE the deploy; `phase-by-rollback.sql` beside it.

**Daniel's change during the slice (2026-11-04, via Fable).** "Saved by X" is NOT on the tile: only once the item is opened
— the lightbox's meta line "<folder> · Saved by Daniel · 4 Nov" and the Saved rows' `Saved by | Daniel · 4 Nov`; team mode
only. The data as specified (`saved_by` on the row, the `people` map in the answer).

**Fable's decisions after the first hand-back (2026-11-04).** `claim_spend` re-created in phase-by: kept (the rollback restores
phase-aw's). The cap at run creation only, the unstamped step / MCP-direct generations and `/api/models/run`'s estimate-less
check: accepted for TM1 (docs/TEAM.md says so; TM3 completes "who did it"). Two changes made: the keys are the OWNER's to
manage (`/api/account/keys`' writes and the MCP's four key writes refuse a member in words; reads stay), and the MCP's saved
tools / mark tools sign what they write (`saved_by`, `created_by`, `marked_by`) with the token's person.

**Files.** NEW `supabase/phase-by-team-accounts.sql` + `phase-by-rollback.sql` · `src/lib/team.ts` (shapes, words, rules:
teamMode, actorOf, the Add form, saverName / savedMetaOf) · `src/lib/teamStore.ts` (the seed, people, list / add / cap /
remove) · `src/lib/memberCap.ts` (memberSpendToday, checkMemberCap, capGuard) · `src/lib/useTeam.ts` ·
`src/app/api/account/members/route.ts` · `src/components/costs/MembersBox.tsx` · `scripts/team-golden.mts` · `docs/TEAM.md`.
EDIT `src/lib/apiRoute.ts` (requireUser answers the account + the actor; requireActor; currentActor; setSessionDeps) ·
`src/app/(app)/layout.tsx` (account_id, the account's keys / ambient, the team seed) · `src/lib/useUser.ts` (seedAccount /
accountIdOf) · `src/lib/useUserRowsChannel.ts` + `src/lib/reviews/client.ts` (the two Realtime filters — the only direct
readers that name `user_id`) · `src/components/shell/{AppShell,AccountMenu}.tsx` · `src/lib/mcp/{auth,types}.ts` + the MCP
route (the account, the actor, a member's cap in the guard) · `src/lib/mcp/tools/{workflows,models}.ts` (started_by) · the
api-tokens route (the person's tokens) · TH2's routes (start, callback, connection, disconnect) + `/api/trending/hub` +
`/api/trending/mark` + `src/lib/trending/hub.ts` (markTrend's person) · `src/lib/saved/{store,model}.ts` + the saved
items / folders routes · `src/components/saved/{SavedPage,SaveRows}.tsx` + `saved.css` · `src/components/costs/CostsNext.tsx`
+ `costs.css` · the stamps: `src/lib/workflows/store.ts` (createRun), `src/app/api/workflows/_lib/handlers.ts` (actor + cap),
`src/lib/models/run.ts` + `/api/models/run`, `src/lib/trending/marks.ts`, `src/lib/trending/copyRun.ts` + `/api/trending/
copy-run`, `/api/wardrobe` (the insert is the route's), `src/lib/charactersServer.ts` + `/api/characters` · the person's name
on a note / a sent mark (`/api/history/{note,sent}`) · the keys owner-only (`/api/account/keys`, `src/lib/mcp/tools/atlas.ts`) ·
the MCP's stamps (`src/lib/mcp/tools/{saved,trending}.ts`) · goldens `hardening` (G), `shell` (the menu line), `workflows:routes`
(TM), `mcp` (D6 repin), `hub` (L repin), `mcp:saved` (TM1: the saves'
person), `mcp:read` (TM1: the marks' person) · `docs/CREDITS.md`, `docs/MCP.md`, `package.json` (`team:golden`).
Untouched: `src/lib/wan/**`, the Studio files, the mirror, `providerKeyStore.ts`, `src/components/trending/**`.

**Gates (agent, after Fable's two changes).** tsc 0 · lint 0 errors (27 warnings, all pre-existing) · team 103/103 (new) ·
keys 108 · mcp 127 (D6 repinned) · mcp:saved 78 (74 + 4) · mcp:act 105 · mcp:read 292 (289 + 3) · hardening 77/77 (74 + 3) ·
wan 7/7 · saved 203 · mcp:notes 48 (92 tools) · shell 120 (118 + 2) · characters:ui 91 · workflows:routes 301 (292 + 9) ·
hub 104 (two checks repinned) · mcp:manage 225 · mcp:models 130 · mcp:workflows 170 · guard 37 · trending:copy 94 ·
trending:ui 276.
**Fable's landing (2026-11-04 16:57–17:20Z).** Build clean (`/api/account/members` in the output). **`phase-by` APPLIED 16:57Z** on
Daniel's "run it" in manual mode (the auto-mode classifier had refused the production DDL through the Management API — not worked
around; the 01:18Z daily backup confirmed; 0 generations in flight; the apply took 1 s): 7 profiles own themselves (0 missing · 0
members), 7 owner self rows, 24 policies read through `acting_account_id()` (22 altered + workflows' built-in half + account_members),
the 5 per-person tables and Saved's 4 UPDATE / DELETE policies left on `auth.uid()` (no browser code writes the saved tables — the
routes do), the 8 actor columns, anon / authenticated cannot run `create_member`, `claim_spend` widened, the trigger in place; a
second run changed nothing. **The two-seat walk on production** (`design/showcase/tm1-walk.mjs`, untracked; dev server 3005; the
harness lifts its 418 for the three routes the walk writes to): **20/20, 0 console errors** — the owner's Members box; a member made
through the route and signed in (a magic-link session); the member sees the account's 5 characters, 60 saved items, 319 library
pictures, 450 Trending Hub tiles (the API answers 49 reels), no Members box, a keys POST → 403 "Only the owner manages the account's
keys.", the account menu "Walk Member · admin"; a save through the route lands with `saved_by` = the member and the `people` map; the
owner's lightbox meta reads "Saved by Walk Member · 4 Nov" and no tile says "Saved by"; the Members box at 390; DELETE → the member's
session answers 403. The walk hard-deletes its member and their saves at the end — nothing stays on production (the first run's
leftovers removed by hand). The first run's two misses were timing (Trending's tiles paint after the 8 s settle; Costs at 390 loads
slowly) — the walk now polls both. **Pushed as bc41391 (17:13Z) → run 41875614265 green 17:18Z (Vercel + the Trigger.dev worker) → LIVE:**
the /login etag flipped, prod-api-session-check 7/7, `/api/account/members` 200 for the signed-in owner (the self row, cap null, $0 today) and
401 without a session.
