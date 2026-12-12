# 2026-12-12 · CT12 · Send to Content Tracker follows the CRM connection in Settings

**Ask (Bartolic, 12-12):** "it should be available to everyone connected to crm through the settings".

**Before.** Every `/api/ct-export/*` route and `GET /api/ct-export/gate` passed a person only when (1) the deploy had the
agency's API (`TRENDING_API_URL` + a key), (2) the PERSON's e-mail was not on a client domain (`clients.ascensuslab.com`
or the brand's `NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN`, which is `ascensuslab.com` in production) and (3) the ACCOUNT was on
`CT_EXPORT_ACCOUNT_IDS` (CT7c / OP5b; production held the agency's team account only). So inside the team account the
gmail logins passed and admin@ / team@ (on `ascensuslab.com`) never saw Send; a Settings › Trend Hub connection played no
part.

**Now.** `server.ts ctPersonGate`: (1) the agency's API on the deploy AND (2) the person signed in (`user.actorId`, owner
or manager alike) has a live Trend Hub connection — their `agency_connections` row in state "connected"
(`hubConnections.isHubConnected`, the read the Trending mark route already uses). No e-mail domain, no account list: the
CRM decides who can connect (a CRM account with the « Ascensus Lab » switch, given by the agency). Fails closed: no agency
API, no row, an expired / revoked connection or the read failing → refused (403 `not_connected`; the gate route
`{ connected: false }`). The content is still the ACCOUNT's (`user.id`); the CRM is still called with the relay's key.
- `lib/ctExport/route.ts ctUserAllowed` (one row read) is shared by `requireCtUser` and the gate route.
- `GET /api/ct-export/gate` is `private, no-store` (was 60 s), so a Connect / Disconnect shows on the next page load.
- `GET /api/ct-export/models` drops `account_lock` (nothing read it).
- `/o/<labId>?ne=1` off the gate: « Connect your CRM account in Settings › Trend Hub to use the Content Tracker. »
- `CT_EXPORT_ACCOUNT_IDS` is no longer read; it can be deleted from Vercel at leisure (not touched here).

**Who changes (production, read 12-12):** connected = dan…@gmail.com, Adam's gmail, Simon, Andrei (all in the team
account) → they keep it. Leo (team account, not connected) loses it until he connects. admin@ / team@ (not connected) get
it once they connect in Settings › Trend Hub. Anyone else who connects gets it for their own account's content.

**Proof.** `ct:golden` (j) rewritten for the person gate (connected → yes; none / read failing / non-boolean / no agency
API → no; the account list ignored), o1's list checks removed, the offline copy repinned; all passed. `hardening:golden`
125/125, `hub:golden` 134/134, `wan:golden` 7/7, tsc 0, eslint 0 on the touched files.

**Migration?** None. **Env?** None changed.
