# The brand — one module, read from env (BR1, 2026-10-29)

Daniel, 2026-10-29: Realstagram's code is copied once into the agency's own repository and becomes **Ascensus Lab**
(ascensuslab.com), a separate product on separate accounts. Realstagram stays Realstagram. Since BR1 the product's
name and hosts come from ONE module, `src/lib/brand.ts`, each value from a `NEXT_PUBLIC_` env with Realstagram's value
as the default: **no env set = Realstagram, byte for byte** (`npm run brand:golden` pins it). A clone with a fresh env
says "Ascensus Lab" without anyone touching those lines. Slice log: `opus5-changes/2026-10-29-brand/`.

## The settings

| env (public) | Realstagram's default | what reads it |
|---|---|---|
| `NEXT_PUBLIC_BRAND_NAME` | `Realstagram` | the page title + description (`app/layout.tsx`), the sign-in wordmark (`authCopy.ts`), the strip's logo (`shell/dest.ts`), the MCP instructions (`mcp/types.ts`) and three tool texts (copy_trending_media, mark_done, present_review), the Connect box's Revoke line, the Playground's developer crumb for the provider's own models, the workflow import's refusal words, the order line on a credit invoice, OpenRouter's `X-Title`, the Atlas User-Agent's product token |
| `NEXT_PUBLIC_BRAND_SLUG` | `realstagram` | the MCP server's name and the `claude mcp add --transport http <slug> …` line, the model-id prefix the agent / the Playground show (`<slug>/image-upscaler`), the tool-count client's name, the bucket defaults (`R2_BUCKET` → `<slug>`, `R2_BACKUP_BUCKET` → `<slug>-internal`) |
| `NEXT_PUBLIC_APP_URL` | `https://www.realstagram.ai` | the cross-site rule's production origins (it and its apex — `appOrigins()`), the Connect box's origin, OpenRouter's `HTTP-Referer`. The FINAL host: www (the apex redirects to it), no trailing slash |
| `NEXT_PUBLIC_STORAGE_URL` | `https://storage.realstagram.ai` | the browser's own-file checks (`media.ts isOwnStorageUrl`, `storagePath.ts`), the thumbs (`thumb.ts` — `/cdn-cgi/image/…` on that host), the preconnect, the dry runs' stand-in files (`estimate/stand-in.{mp4,jpg,mp3}`), the MCP texts that name the storage, the Playground's URL placeholder |
| `NEXT_PUBLIC_SMALL_PICTURES` | off | CF1: `on` = the grids' 64 / 200 / 400 px pictures are our own stored copies (`thumb.ts` → `<storage>/small/<width>/…`); only where the storage host has the `small-pictures` Worker (production). `docs/changes/2026-12-30-small-pictures-cf1.md` |
| `NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN` | `clients.realstagram.ai` | sign-in by username: `<name>@<domain>` (`auth.ts resolveLoginEmail`, `CLIENT_EMAIL_DOMAIN`); the SQL helper `create_client` takes the same domain (below) |

Derived in `brand.ts`: `appOrigins()` (appUrl's origin + the apex), `userAgent` (`<name without spaces>/1.0` —
Realstagram: `Realstagram/1.0`, so `ATLAS_UA` is the same string as before), `ownModelPrefix()` / `ownModelRest()` /
`isOwnModelId()`, `storageBase()` (below), `LEGACY_SLUG = "realstagram"`.

**Public = inlined at BUILD time.** Next writes the `NEXT_PUBLIC_` values into the code when it builds: a change on
Vercel needs a redeploy. The Trigger.dev worker is not built by Next — it reads them from ITS env at run time, so a copy
sets the five on Trigger.dev too (the worker's own env list: `docs/WORKER.md`).

### The server-side envs that must agree
- `CLOUDFLARE_R2_PUBLIC_URL` (server only) — when set, the server's storage base (`brand.ts storageBase()`, the one
  reader; `r2.ts R2_PUBLIC` is it). The browser cannot read it and uses `NEXT_PUBLIC_STORAGE_URL`. **A deployment that
  sets one sets the other to the SAME value**, or the browser's own-file checks and the server's disagree (a dry run's
  stand-in or a picked file refused).
- `APP_URL` (server only — the auth callback, payment callbacks, an extra allowed origin in the cross-site rule) = the
  same value as `NEXT_PUBLIC_APP_URL`.
- `ATLAS_WEBHOOK_BASE_URL` = the app's final host too (the providers' webhooks; unset → polling). Not read from the brand
  — left as it was.
- `TRIGGER_PROJECT_REF` (the Trigger.dev CLI only, `trigger.config.ts`) — the project `npm run trigger:dev` / `deploy`
  talk to; unset = Realstagram's project.
- (EM2, 2026-11-05) `RESEND_API_KEY` (server only — a sending-only Resend key; never `NEXT_PUBLIC_`) — the app's own emails (three since EM4, 2026-11-09)
  (`src/lib/mail.ts`, the one reader: "Your <name> login", "You're on <team>", "You're invited to <team>" — `docs/TEAM.md` "Emails (EM1 … EM4)"); unset → Add a
  member answers 503 "Email is not set up on this server.". `MAIL_FROM` (server only, optional) — the sender; unset = `<NEXT_PUBLIC_BRAND_NAME>
  <noreply@<the apex of NEXT_PUBLIC_APP_URL>>` (a dev server's apex is `localhost` — set `MAIL_FROM` there) (Ascensus Lab: "Ascensus Lab" <noreply@ascensuslab.com> — the domain must be verified in
  Resend). The emails' icon and footer link come from `NEXT_PUBLIC_APP_URL`; their buttons from `APP_URL` (else the request's origin).

### The storage-subdomain rule
The session cookies are SameSite=Lax and the storage host is the SAME SITE as the app, so the cross-site rule
(`src/lib/crossSite.ts`) refuses `Sec-Fetch-Site: same-site` on every write. It is written for storage on a subdomain of
the app's domain (`storage.realstagram.ai` beside `www.realstagram.ai`). **A copy keeps its storage on a subdomain of
its own app domain** (`storage.ascensuslab.com`); the rule then holds as is.

### What a copy keeps accepting (back-compat)
- Model ids under the legacy `realstagram/…` prefix run beside `<slug>/…` (`catalogModelId`, the Playground's
  `/playground/realstagram/…` addresses) — a pasted id or a workflow saved before the copy.
- (PV1, 2026-10-30) The own-model prefix (`<slug>/…` — `ownModelPrefix`, `agentModelId`) is the agent-facing id of the
  provider's own models, not a disguise: the provider itself is named as data where the user looks (the Playground's badge and
  filter, a run's details, the MCP's `provider` field — docs/MODELS.md "Providers (PV1)").

## What is NOT a setting (each deployment does it by hand)
- **The pg_cron tick URL** — `supabase/phase-ao-workflows.sql` schedules `https://www.realstagram.ai/api/workflows/tick`
  in the database (a value in `cron.job`, not code). Each deployment re-runs that `cron.schedule` block with its own URL
  (and its own Vault secret `workflows_tick_secret` = its `WORKFLOWS_TICK_SECRET`).
- **The client e-mail domain inside `create_client`** — `supabase/phase-br-brand-client-domain.sql` makes it the LAST
  parameter, default `clients.realstagram.ai`. Accounts are made by hand in the SQL editor; a copy names its domain on
  every call (`select create_client('alice', 'pw', 20, 'clients.ascensuslab.com')`) or edits the default in its own copy
  of phase-br before running it. No app code calls it.
- The SMTP sender (Resend) and the auth settings (Site URL, redirect URLs, sign-ups off) in Supabase › Authentication. Production's
  sender (EM1, 2026-11-05): **"Ascensus Lab" <noreply@ascensuslab.com>** over Resend's SMTP, the domain verified in Resend, the branded
  templates set through the Management API — Supabase Auth sends the TOKEN emails (recovery, magic link, confirmation, email change).
  EM2 (2026-11-05; EM4, 2026-11-09: three — the invitation joined): the app sends emails of its own through Resend's API (`RESEND_API_KEY`, `MAIL_FROM` above — the same sender;
  `docs/TEAM.md` "Emails (EM1 … EM4)").
- Vercel's domains, the R2 custom domain on the public bucket, Image Transformations on the zone (the thumbs'
  `/cdn-cgi/image/…`; off → `thumbFallback` loads the original), the storage Cache Rule and the nosniff Transform Rule
  (`docs/INSTANT.md`), the bucket's CORS for the browser's presigned PUTs.
- The worker's own env list (`docs/WORKER.md`), the agency's trending push URL (set on the agency's side).
- The mark and the icons (art, not words): `src/components/shell/BrandMark.tsx`, `src/app/icon.svg`, `favicon.ico`,
  `apple-icon.png`, `public/brand/*` — "The mark" below. A copy replaces the files if it wants its own mark.
- Left as they are on purpose: the `rs.*` localStorage keys, the `rs:` / `rs-` events, the `rs_` token prefix,
  `GEN_DRAG_TYPE` (`application/x-realstagram-gen`, a private drag type), `set_config('realstagram.aq_first_run')`
  (phase-aq), phase-ag's data e-mails, `package.json`'s name, the comments, the goldens' fixtures (they pin Realstagram's
  values), the walks in `design/showcase/` (Realstagram's accounts and hosts).

## The mark (BM1, 2026-10-30)
Ascensus Lab's mark is the agency's chevron (ascensusagency.com — Daniel: "get the logo from here"; the downloaded files
are in the untracked `design/brand/agency/`). ONE path, `MARK_PATH` in `src/components/shell/BrandMark.tsx`: the agency's
own path (64 box) × 0.68 moved by (−5.76, −6.34) into the 32 box — nothing reshaped, centred across, its box 0.75 above
the middle so the chevron's low weight reads centred. `npx tsx scripts/brand-icons.mts` (`npm run brand:icons`) checks
that and writes every file from it, idempotently: `public/brand/mark.svg` (the bare mark, currentColor — the SAME path
and box as BrandMark, because the strip's hover sweep `hairline.css .hl-logo::after` is masked by it), `src/app/icon.svg`
(the tab icon, its own colours, light / dark), `public/brand/lockup.svg` (the mark + "ASCENSUS LAB", 32 high, live text
in `Montserrat, 'Avenir Next', 'Helvetica Neue', Arial`, each letter at its own x), `public/brand/app-icon.png` +
`app-icon-dark.png` (the bare mark on white / on #0f0f11, 180), and — as the agency's own dark tile, their `icon.svg` as
is, because a bare chevron does not read at 16 px — `src/app/apple-icon.png` (180) and `src/app/favicon.ico` (16 + 32 +
48). It also renders the lockup image `public/brand/auth-wall.webp` (2400 × 1260): the agency og-image's arrangement
(the chevron above "ASCENSUS", "LAB" between two rules, silver on near-black); it needs Avenir Next (macOS) and refuses
without it. It was BM1's sign-in splash; **since AU1 (2026-11-08) the pages do not use it** — the sign-in is the inside:
the inside's strip, the mark large over a column of underline fields, on a mono field (the app's paper, one soft radial
of its grey, the chevron itself blurred into it — no picture, no image request; `src/components/auth/`, log
`docs/changes/2026-11-08-auth-mono.md`). The file stays. Earlier marks (Realstagram's): the phone outline, the "RS" in
corner brackets, the soft square (2026-10-13).

## Switching in place (2026-10-30)
Daniel, 2026-10-30 evening: Realstagram becomes Ascensus Lab **in place**. The same Supabase project (Pro), bucket,
Vercel project and Trigger.dev project now answer to www.ascensuslab.com. Realstagram is kept as a tagged backup
(`realstagram-final`) and does not run. "Making a copy" below is what a separate stack needs; this section covers the
switch. The step-by-step cutover, with each step's check and rollback, is the approved plan's Part A
(`/Users/daniel/.claude/plans/swirling-stargazing-dusk.md`, on Daniel's machine). Status is in `REPORT.md`; the log is
`docs/changes/2026-10-30-switch.md`.

**Phase 1, the app flip (config only).** Six names change on Vercel (Production + Preview). Four of them also change on
Trigger.dev, followed by `trigger:deploy`:

| env | value | Vercel | Trigger.dev |
|---|---|---|---|
| `NEXT_PUBLIC_BRAND_NAME` | `Ascensus Lab` | ✓ | ✓ |
| `NEXT_PUBLIC_BRAND_SLUG` | `ascensuslab` | ✓ | ✓ |
| `NEXT_PUBLIC_APP_URL` | `https://www.ascensuslab.com` | ✓ | ✓ |
| `APP_URL` | `https://www.ascensuslab.com` | ✓ | — (not read there) |
| `ATLAS_WEBHOOK_BASE_URL` | `https://www.ascensuslab.com` | ✓ | ✓ |
| `LEGACY_APP_HOSTS` | `www.realstagram.ai,realstagram.ai` | ✓ | — (middleware only) |

**What stays the same in Phase 1:**
- the storage host: `NEXT_PUBLIC_STORAGE_URL` and `CLOUDFLARE_R2_PUBLIC_URL` = `https://storage.realstagram.ai`, and
  the ≈ 65k stored URLs;
- the client e-mail domain: `NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN` = `clients.realstagram.ai`. Usernames sign in as before.
  It was never a mailbox;
- every R2 name and every secret (`ATLAS_KEY_SECRET`, the service role, `TRIGGER_SECRET_KEY`, `CRON_SECRET`,
  `WORKFLOWS_TICK_SECRET`, `RUNPOD_WEBHOOK_TOKEN`, `TRENDING_*` …);
- `TRIGGER_PROJECT_REF`, the production project.

While storage stays on realstagram.ai, it is a different site from the app. The cross-site rule refuses it anyway (see
"The storage-subdomain rule" above). The bucket's CORS gains the two new app origins for the presigned PUTs.

**LH1, the legacy-host redirect.** The middleware runs it first: `src/lib/crossSite.ts legacyHostRedirect`, pinned by
`hardening:golden`. A request whose Host is in `LEGACY_APP_HOSTS` gets a 308 to the same path and query on
`BRAND.appUrl`. The one exception is the machine paths (`isMachineApiPath`: `/api/webhooks*`, `/api/trending/webhook`,
`/api/mcp*`, `/api/cron*`, `/api/workflows/tick`). The old host keeps serving those, because:
- provider callbacks carry the base URL fixed at submit, and Atlas never follows a redirect;
- the agency's push and the MCP connectors users already configured still name the old host.

The app's own host never redirects. Unset = no legacy host. When the domain-level redirect is turned on at D+14,
`LEGACY_APP_HOSTS` is dropped (the code stays).

**Deploy.** `.github/workflows/deploy.yml` is the only path to production (`docs/WORKING_TOGETHER.md`). `vercel.json`
sets `"git": { "deploymentEnabled": false }`, and the project's Git link is removed.

**The SQL files** are in `supabase/switch-2026-10/`, a subfolder so that a copy's replay of `supabase/*.sql` never runs
them. Each is idempotent, runs as one transaction and has a matching rollback file:
- `03-tick-url.sql`: phase-ao's tick block with `https://www.ascensuslab.com/api/workflows/tick`. Phase 1 (P1.8).
- `02-storage-host.sql`: `https://storage.realstagram.ai/` → `https://storage.ascensuslab.com/` in 24 text, text[] and
  jsonb columns. Phase 2.
- `01-auth-client-domain.sql`: `@clients.realstagram.ai` → `@clients.ascensuslab.com` in `auth.users.email` and
  `auth.identities.identity_data`. Phase 2b, optional.

**Phase 2, the storage move (DONE 2026-10-30 ~22:40Z — `docs/changes/2026-10-30-switch.md`).** The bucket moves to the Ascensus Lab Cloudflare account. These names change
together on Vercel and Trigger.dev, followed by one build, `trigger:deploy` and then `02-storage-host.sql`:
- the account and its keys: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`
  and `R2_ENDPOINT`. R2 keys belong to one account, and the account id is part of the endpoint;
- the two bucket names, set explicitly: `R2_BUCKET=ascensuslab` and `R2_BACKUP_BUCKET=ascensuslab-internal`;
- the two storage URLs: `CLOUDFLARE_R2_PUBLIC_URL` and `NEXT_PUBLIC_STORAGE_URL` = `https://storage.ascensuslab.com`.
  They must keep the same value as each other (see "The server-side envs that must agree").

**Phase 2b (optional).** `NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN=clients.ascensuslab.com`, then `01-auth-client-domain.sql`
within a minute of the promote. After that, name the domain on every `create_client` call.

## Making a copy (the runbook for the Ascensus Lab build agent)
Names only — every value comes from the copy's own accounts; nothing of Realstagram's is reused.
1. **Clone** this repository at the BR1 commit (or later) into its own folder and its own remote. Change nothing in
   `src/` for the brand.
2. **Env** — the copy's values, on **Vercel** (Production + Preview, before the first build) AND, where the worker needs
   them, on **Trigger.dev** (`docs/WORKER.md` "Env on Trigger.dev"):
   - the brand: `NEXT_PUBLIC_BRAND_NAME`, `NEXT_PUBLIC_BRAND_SLUG`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_STORAGE_URL`,
     `NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN` (both places);
   - Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`;
   - R2: `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET`, `R2_BACKUP_BUCKET`,
     `CLOUDFLARE_R2_PUBLIC_URL` (= `NEXT_PUBLIC_STORAGE_URL`);
   - the app: `APP_URL` (= `NEXT_PUBLIC_APP_URL`), `ATLAS_WEBHOOK_BASE_URL` (the same host), `ATLAS_KEY_SECRET` (it
     decrypts every stored provider key), `CRON_SECRET`, `WORKFLOWS_TICK_SECRET`;
   - the GPU swap's webhook: `RUNPOD_WEBHOOK_TOKEN`;
   - NO provider key (PK1, 2026-10-30 — `docs/PROVIDER_KEYS.md`): Atlas Cloud, OpenRouter and RunPod (key + endpoint
     id) are each user's own, saved in Settings › Keys — `OPENROUTER_API_KEY`, `RUNPOD_API_KEY`, `RUNPOD_SWAP_ENDPOINT`
     are read nowhere;
   - the worker: `WORKFLOWS_WORKER` (`trigger`), `TRIGGER_SECRET_KEY` (Vercel); `TRIGGER_PROJECT_REF` +
     the copy's `TRIGGER_ACCESS_TOKEN` (the shell that deploys);
   - trending: `TRENDING_API_URL`, `TRENDING_API_KEY`, `TRENDING_WEBHOOK_SECRET`, `TRENDING_SOURCE`, optional
     `TRENDING_MAX_COPY_BYTES`; (CT12: Send to Content Tracker is open to every person connected to the CRM in Settings › Trend Hub; `CT_EXPORT_ACCOUNT_IDS` is no longer read);
   - payments (off): `PAYMENTS_ENABLED`, `NEXT_PUBLIC_PAYMENTS_ENABLED`, `NEXT_PUBLIC_BILLING_MODE`,
     `NOWPAYMENTS_API_KEY`, `NOWPAYMENTS_IPN_SECRET`.
   (`VERCEL_ENV` / `NODE_ENV` are the platform's. `.env.local.example` carries the names with comments.)
3. **The database** — a fresh Supabase project (Free to start, Pro on the limits), then the files of `supabase/` in the order they were written —
   NOT the filename order (it would put `phase-ab` before `phase-c`): `schema.sql` first; then the one-letter phases
   `phase-c`, `-f`, `-g`, `-k`, `-s`, `-m` (`-s` before `-m`: `model_items` references `import_items`), `-o`, `-r`, `-r2`, `-s2`, `-s3`, `-t2`, `-u`, `-v`, `-w`, `-x`, `-y`, `-z2` …
   `-z7`, `-z7b`; then the two-letter phases `phase-ab` … `phase-bq`, then `phase-br` (with the copy's domain as its
   default, or named on every `create_client` call), then `phase-bs` (the provider keys — PK1), then `phase-bt` (drops
   phase-bs's transitional `atlas_keys` view). Before the first run, check the order against Realstagram's live
   schema: a schema-only dump of Realstagram's `public` schema (Fable, Management API) diffed with the copy's after the
   replay is the gate. phase-ag's and phase-aq's data steps find nothing on a fresh project. Through the Management API a multi-statement file runs in one transaction, so `create index concurrently` is sent as `create index` (the same index on an empty table). Two things Realstagram's live schema got by hand, which no file carries: `profiles.credits` default **2000** (the ×100 rescale, `docs/CREDITS.md`) and the grant sweep (anon / authenticated without insert, update, delete; anon without select on most tables) — the fingerprint diff shows both; apply them to match. Expected leftovers in the diff: Supabase's own `_backup_profiles_pre_rescale` table and `rls_auto_enable()` on the old project, pg_net's patch version, the tick URL, the client-domain default. Replayed on the Ascensus Lab project 2026-10-30 this way (`scripts/schema-fingerprint.py`). Then: the Vault secret
   `workflows_tick_secret` (= `WORKFLOWS_TICK_SECRET`) and phase-ao's `cron.schedule` block again with the copy's URL
   (`https://www.ascensuslab.com/api/workflows/tick`); phase-bl's cron-log purge is already scheduled by its file.
4. **Storage** — two R2 buckets (the public one, `R2_BUCKET`, and the private `R2_BACKUP_BUCKET` with no public domain)
   and the public one's custom domain on a subdomain of the app's domain (`storage.ascensuslab.com` — the rule above);
   on that zone: Image Transformations, the Cache Rule, the nosniff rule; the bucket's CORS for PUT from the app's origin.
5. **Auth** — Resend SMTP in the copy's Supabase › Authentication (sender on the copy's domain), the Site URL and the
   redirect URLs = the copy's app URL (`/auth/callback`), sign-ups off. Accounts: `create_client(…, '<the copy's
   client domain>')`.
6. **The worker** — `TRIGGER_PROJECT_REF=<the copy's project> npm run trigger:deploy` with the copy's
   `TRIGGER_ACCESS_TOKEN`, after its env (step 2) is on Trigger.dev.
7. **Vercel** — the project on the copy's account, its domains (www + the apex redirecting to www), the region next to
   its Supabase, the crons from `vercel.json` (they come with the repo; `CRON_SECRET` signs them).
8. **The production check** — `design/showcase/prod-api-session-check.mjs` (`BASE=` picks the host; the sharp and
   ffmpeg routes 200, a storage-Origin POST 403). `design/` is never committed, so a clone does NOT have it: copy the file
   from Realstagram's folder into the copy's and change its three Realstagram lines first — `ROOT` (the folder whose
   `.env.local` it reads: the copy's, or it signs in on Realstagram's project), the default `EMAIL`, and the storage
   Origin of the 403 check (the copy's storage host). Then
   `BASE=https://www.ascensuslab.com EMAIL=<an account of the copy> node design/showcase/prod-api-session-check.mjs`.
