# 2026-11-01 · TH2 — Trend Hub both ways: the connection, the person's writer, today's edits as the person (Fable — BACKEND; one Opus agent)

**Claim (2026-11-01 ~14:35Z, in flight).** NEW `src/lib/secretBox.ts`, `src/lib/trending/{hubConnections,hubOauth,hubCalls,hub}.ts`,
`src/app/api/agency/oauth/{start,callback,disconnect}/route.ts`, `src/app/api/agency/connection/route.ts`, `src/app/api/trending/hub/route.ts`,
`src/components/costs/HubConnectBox.tsx`, `scripts/hub-golden.mts`, `supabase/phase-bw-agency-connections.sql`. EDIT `src/lib/providerKeyStore.ts`
(import swap), `src/app/api/trending/mark/route.ts`, `src/components/costs/{CostsNext.tsx,costs.css}`, `src/components/trending/copy/useCopyData.ts`
+ `trendingModel.ts` (the 428 words), `src/middleware.ts` + `src/lib/crossSite.ts` (only if the callback needs it) + `scripts/hardening-golden.mts`,
`docs/TRENDING.md`, `docs/TO_IMPLEMENT.md`, `.env.local.example`. Untouched: the mirror (`store`, `mirror`, `webhook`, `live`, `agency`,
`reconcile`), `src/lib/mcp/**` (92 tools), the Studio files.

**Ask.** Adam, 2026-11-01 (`docs/changes/2026-11-01-trend-hub-two-way.md`, live on the CRM): "trends, accounts, account types… modify one, the
other shows exactly the same". Daniel: "go" (2026-11-01 ~14:30Z).

**Decision.** Trend Hub stays the single source. A person connects their CRM account once (OAuth 2.1 + PKCE, public client `ascensuslab`,
scope `trends`, the fixed callback `https://www.ascensuslab.com/api/agency/oauth/callback`); the tokens live server-side per user, encrypted
with the key secret (the cipher moved to `secretBox.ts`), refreshed with rotation behind a compare-and-set; ONE allow-listed route
(`POST /api/trending/hub`) carries any contract call to Trend Hub with the person's bearer; today's two edits (Retire / Unretire, Done for a
character) go as the person when connected, else exactly as today. The change comes back by the mirror (webhook, hourly sync); nothing here
writes the mirror's tables. New edit surfaces (add by link, tags, assign, notes, account types, briefs) = TH3, designed with the features
session on top of the route. Who can connect: Adam and the Managers (the CRM's per-member switch).

**Migration.** `supabase/phase-bw-agency-connections.sql` — table `agency_connections` (one row per user; RLS on, zero policies, service role
only). Applied by Fable after a backup check, before the deploy.

_Files, gates and the walk: filled when the slice lands._
