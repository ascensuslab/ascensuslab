# 2026-11-04 · TM1 — the team account: members, the account's data shared, Saved signed "by X" (Fable — BACKEND; one Opus agent)

**Claim (2026-11-04 ~19:30Z, in flight).** NEW `supabase/phase-by-team-accounts.sql` (+ rollback), `src/lib/{team,memberCap,teamStore,useTeam}.ts`,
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

_Files, gates, the two-seat walk and the landing: filled when the slice lands._
