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

**Files.** NEW `src/lib/secretBox.ts` (the provider keys' AES-256-GCM cipher, moved unchanged — same format, same loud missing
secret; `providerKeyStore.ts` imports it and re-exports the error + words) · `src/lib/trending/hubCalls.ts` (pure: the allow-list —
the contract §2's four paths and their actions, PUT only to add by link, never `list: "track"`, ≤ 16 KB, ≤ 200 ids; the 428 words) ·
`hubOauth.ts` (PKCE S256, the authorize URL, the way back — state, iss, access_denied —, the return path, the token answer; the
token / refresh / revoke calls, form bodies, 15 s) · `hubConnections.ts` (the row per user, encrypted; `withHubToken`: refresh first
under 60 s, one refresh per instance + a lease across instances (`updated_at` 20 s ahead) + the compare-and-set, invalid_grant →
revoked → 428, a 401 → one refresh + retry, a 401 after a fresh token → revoked; a row this server cannot open is left alone) ·
`hub.ts` (`hubCall` + the one error mapping + the audit line; `asPerson` / `markTrend` — today's two edits as the person) · routes
`GET /api/agency/oauth/start`, `GET /api/agency/oauth/callback`, `POST /api/agency/oauth/disconnect`, `GET /api/agency/connection`,
`POST /api/trending/hub` · `src/components/costs/HubConnectBox.tsx` · `scripts/hub-golden.mts` (`npm run hub:golden`) ·
`supabase/phase-bw-agency-connections.sql`. EDIT `providerKeyStore.ts` (the import swap), `src/app/api/trending/mark/route.ts` (→
`markTrend`: as the person when connected, else today's path; `via` in the answer), `CostsNext.tsx` + `costs.css` (the box under the
connector, desktop + phone), `useCopyData.ts` + `trendingModel.ts` (the 428 words and toast), `src/middleware.ts` + `crossSite.ts`
(`isBrowserNavigationApiPath` — start and the callback reach their route without a session; each route 302s to /login itself),
`scripts/hardening-golden.mts` (C, TH2), `docs/TRENDING.md` ("Trend Hub both ways (TH2)"; Open loses "who/when a mark was made"),
`docs/TO_IMPLEMENT.md` (TH3, the MCP as the person, the "as the app" hint, a dev callback), `.env.local.example` (one comment line),
`package.json` (`hub:golden`).

**Beyond the brief (Fable to confirm).** (1) In store mode the mark route writes the row's `status` / `models_done` right after Trend
Hub's yes — the write-through today's path already makes (`stored.ts`) — or the lightbox's re-read would show the old state until
the webhook; the webhook's version overwrites it. (2) The refresh lease across instances (the brief's compare-and-set alone lets two
instances send the same refresh token once each — the CRM revokes on reuse). (3) The OAuth cookie also carries the user id (the
callback saves only for the user who started). (4) A pair that cannot be saved is revoked at the CRM. (5) A 401 on a call → one
refresh + one retry. (6) Every 4xx but 401 passed through. All six ACCEPTED by Fable (2026-11-01), who also asked: a re-connect
overwrites the row and revokes NOTHING at the CRM (only Disconnect and an unsaveable pair do — until Adam says whether a revoke
cascades per person + client), and the OAuth start is a browser-navigation path too (no session → 302 /login).

**Gates.** `npx tsc --noEmit` 0 · `npm run lint` 0 errors (27 warnings, none in this slice's files) · `npm run hub:golden` 104/104 ·
`keys:golden` 108/108 · `hardening:golden` 74/74 (+4, C TH2) · `trending:ui-golden` 275/275 · `wan:golden` 7/7 · `reviews:ui-golden`
65/65 + `brand:golden` 52/52 (the Costs goldens, unchanged) · also green: `mcp:golden` 127, `mcp:read-golden` 289, `mcp:saved-golden`
74, `saved:golden` 189, `trending:copy-golden` 94, `workflows:nodes-golden` 282, `workflows:runner-golden` 150, `models:page-golden`
321. `npm run build` and the walk (Costs 1440 light + dark + 390; the lightbox unchanged): Fable.

**Fable's gates and the landing (2026-11-01 15:09–15:30Z).** Review: the OAuth helpers, the callback, the allow-list, the writer, the connection
store (lease + compare-and-set), the mark route, the middleware exemption and the migration read as briefed; the agent's six additions
accepted, two changes asked and made (a re-connect revokes nothing; the OAuth start is a browser-navigation path). tsc 0 · lint 0 ·
hub 104/104 · hardening 74/74 · keys 108/108 · trending:ui 275/275 · wan 7/7 · `npm run build` clean (no Turbopack warnings block; the five
new routes listed) · walk 15/15 (`design/showcase/th2-walk.mjs`, untracked — Costs at 1440 light + dark and 390: the box under the Claude
connector, "Not connected", the Connect link to the OAuth start, the one sentence, the denied notice and the query removed; /trending renders;
0 console errors; shots in `design/showcase/out/th2/`). **phase-bw APPLIED on production 2026-11-01 ~15:09Z** (the 01:18Z daily backup
confirmed first; table + RLS + 0 policies + grants checked; a second run changed nothing). Pushed dfa36e5 15:24Z → Action run 41321021683 green (Vercel 15:28Z, the worker 15:30Z), the /login etag flipped, prod-api-session-check 7/7; live probes: /api/agency/connection 401 JSON, the OAuth start and callback 302 → /login without a session, a cross-site POST to /api/trending/hub 403, same-origin without a session 401. **LIVE = dfa36e5.**
**Open for Adam:** does the CRM's revoke cascade to every token of the person for our client? (Until answered, a re-connect revokes
nothing.) A dev callback for localhost would let the dance be tested off production.
