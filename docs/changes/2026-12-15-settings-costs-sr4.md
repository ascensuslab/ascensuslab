# SR4 · Settings › Costs: the month, the subscriptions, the keys the app uses (2026-12-15)

**Ask (Bartolic, 2026-12-15):** *"for owners i want the settings to currently display current cost in settings too like all the
subscriptions that are being used too and like all the api keys that are used in the app"*. One slice of the Settings redesign
(SR1 the frame; SR2 Team and SR3 Activity export beside it). The detail: `docs/SETTINGS.md` "Costs (SR4)".

**The section** (`settings/costs/CostsSection.tsx` + `costs-section.css`): the sidebar's last row Costs is now a SECTION, `#costs`,
for owners (the account's own owner or an owner seat). A manager keeps the row as before — a link to `/credits` — and their
`#costs` opens Account; the route answers them 403 in words. The head **Costs** + a quiet **Open full costs** → `/credits` (the
Costs page stays as it is). Then:
- **This month** — four tiles: *Spent in the app this month* (live — the Costs page's own Month number), *Subscriptions a month*
  (fixed — "≈ $75.00 · 4 plans · as of 14 Dec"), *Atlas balance* and *OpenRouter* (live, the account's active keys).
- **Subscriptions and services** — Service · Plan · Price (+ one short fact) · What it's for · Now · a quiet Billing link. Twelve
  services: Supabase, Vercel, ElevenLabs, domains, GitHub, Trigger.dev, Cloudflare R2, Atlas Cloud, OpenRouter, RunPod, WaveSpeed,
  Resend.
- **Keys the app uses** — "Atlas Cloud, OpenRouter and RunPod keys live in API keys" (→ `#keys`), then every server secret the app
  and the worker read: the name (mono) · the service + where it is set · what it does · Set (green) / Missing (amber) here.

**Decisions.**
- *One money rule.* The month's spend is NOT counted on the server: the section reads the Costs page's own ledger (the hook moved,
  unchanged, from `CostsNext.tsx` to `components/costs/costLedger.ts`; both import it) and its rule (`costsView(…, "month", …)`),
  on the viewer's calendar — the same figure as `/credits` › Month.
- *Static facts in one place.* `lib/costs/services.ts`: the running-cost audit of 2026-12-14, each fact dated (`asOf`), shown as
  "as of 14 Dec"; unknown = "—". ElevenLabs' plan (Creator, $22 a month) is the one already recorded in `lib/dubbing/price.ts`
  (read 2026-12-12). "Subscriptions a month" sums the plans' fees only (Supabase, Vercel, ElevenLabs, domains); R2 storage and
  Trigger.dev compute are metered (shown "≈ $16 a month" / "≈ $11.41 a month", not summed).
- *Live reads, free only.* Atlas and OpenRouter on the account's active key (the API keys section's reads), ElevenLabs'
  subscription read, and WaveSpeed's documented balance read `GET /api/v3/balance` (new — the only vendor call this slice adds).
  RunPod stays "—" (its key reads no balance in this app; no GraphQL call added). 3 s per read, in parallel, kept 5 minutes per
  account per server instance (1 minute after a failure); a failure is the amber "Could not read".
- *Presence only.* `lib/costs/appKeys.ts` is the documented inventory (20 secrets + the non-secret settings). The server tests
  `Boolean(env[name]?.trim())` and nothing else: no value, no hash, no last four, no log.

**Route:** `GET /api/account/costs-overview` (`requireActiveUser` → the owner rule → `lib/costs/overviewServer.costsOverviewFor`).
No migration, no new table, no paid call.

**Proven offline:** `npm run costs-overview:golden` (new, 64 checks — the inventory against every env name in `src/` with planted
misses, presence, the facts, the reads on fixtures, the timeout, the cache, the route through the session gate with fake env values
that never appear, the frame, the view, the month's number, the CSS). Repins: `team:golden` F / N / X (Costs is the owners' last
section) and M (the inventory names Resend as data; the mail is still sent from `lib/mail.ts` only). The live reads could only be
proven on fixtures: this container cannot reach the vendors' APIs — the first real reading is the walk.
