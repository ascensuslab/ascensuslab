# The 2026-10-30 stack = STAGING; the switch runbook lives elsewhere

**Read this first (2026-10-30 evening).** This file was written in the morning for a SEPARATE COPY of Realstagram on new accounts.
That evening Daniel decided otherwise: **Realstagram is renamed in place** (same Supabase Pro project, bucket, Vercel and Trigger
projects answer to ascensuslab.com) — the plan is `/Users/daniel/.claude/plans/swirling-stargazing-dusk.md` Part A, the
operational notes `docs/BRAND.md` "Switching in place", the house rules `CLAUDE.md`. Everything built from this file on
2026-10-30 is now the **staging stack**: Supabase Free `ycsjvrpgftelhpvbtwib` (schema replayed, fingerprint-matched, 3 accounts),
Vercel `prj_HwxVfOcEYK3jLXFh9OUUzVtQc6Qx` (→ `ascensuslab-staging`), Trigger `proj_iyuhbgjjrptbdeijujxd`, the buckets `ascensuslab`
+ `ascensuslab-internal` in the Cloudflare account `73a4…` (these two become PRODUCTION's in Phase 2 of the switch), the zones
ascensuslab.com + ascensusapp.com. Its values live in `.env.staging` + `.env.staging.fable`. The sections below are its record.

> **Switch status 2026-10-30:** Phase 0 done — `pk1` branch (0b54417) parks the key-store work, `realstagram-final` tags c717f79,
> Realstagram's tokens verified in `.env.fable`, `.env.local` = production's values + the Phase-1 brand lines, the rollback points
> noted (deployment dpl_2tU8…, Supabase daily backups, a fresh dump 2026-10-30). **PHASE 1 DONE 2026-10-30 ~18:15Z** (Daniel "go phase 1"): auth URLs, the seven env names, Git link off, the build on Vercel's
> builder (a local `vercel build` cannot read the "sensitive" NEXT_PUBLIC_SUPABASE_* values → the Action deploys with a remote build),
> the ascensuslab.com domains moved onto the production project, promoted = dpl_7e5qJ9qbwrsth9jTMQz9yFrv6mED (254e9aa), worker
> 20261030.1 with the brand env, the tick on the new URL, the old bucket's CORS + the new origins, projects renamed `ascensuslab` /
> `ascensuslab-staging`, prod check 7/7 signed in; www.realstagram.ai 308 → the new host for browser paths, serves the machine paths.
> The deploy Action's first run succeeded (50d0cb4 → dpl_4KUcVa9ApQFMMuFSYep5in61DPnE; the worker job skipped, nothing of the worker's
> changed). Open from Phase 1: Adam's feed push target (P1.11, when he is onboarded); the staging project's own buckets.
> **PHASE 2 STARTED 2026-10-30 18:30Z** on Daniel's standing go ("complete everything the full plan"): a read-only R2 token on the old
> account (`ascensuslab-migration-source`), the new bucket's full CORS + the two lifecycle rules, the bulk copy = **Cloudflare's Super Slurper**
> (dashboard, server-side; Daniel's two clicks: `realstagram` → `ascensuslab`, `realstagram-internal` → `ascensuslab-internal`, skip
> existing) — a first attempt streamed through Daniel's Mac at ~1.2 MB/s and was stopped after 5 GB (Daniel: use the right tool even
> if it costs a click); `scripts/ops/r2copy.mjs --verify-only` verifies the copy by counts and sizes per prefix. Then: the env flip (Vercel + worker), the
> 02-storage-host rewrite on production, the RunPod worker's R2 target, Phase 2b (e-mail domain), Phase 3.
> **PHASE 2 STORAGE DONE 2026-10-30 ~22:40Z** (Fable, under the standing word; Daniel was away then back): Super Slurper **by API**, not the
> dashboard — the public API's `r2` source only sees buckets of the calling account, so the cross-account copy is the `s3` vendor with the
> endpoint = the FULL bucket URL (what the dashboard's "R2 Bucket URL" field sends); a bucket-scoped token fails the target precheck, an
> account-level one passes; recipe in the memory `r2-cross-account-copy-super-slurper`. Jobs: `realstagram` → `ascensuslab` 122,354 objects,
> 120,523 copied + 1,831 skipped (the Mac's 5 GB), 0 failed, 21:19–22:05Z; verified by `r2copy.mjs --verify-only`: every one of the 122,314
> source objects present at the same size, 165.48 GB (characters 20.9 · generations 2.1 · trending 135.3 · uploads 7.1 · wardrobe 0.1 GB).
> `realstagram-internal`: the 861 small objects copied; the 72 large ones (LoRAs, zips, aws-backup — 28.4 GB, none referenced by the app)
> stalled in the first job (multipart uploads opened, no parts for an hour) → aborted and re-queued as two keys-only jobs that move at ~10 MB/s.
> The flip: Vercel (prod + preview) + the worker env → the new account (`CLOUDFLARE_ACCOUNT_ID`, the `ascensuslab-app` keys — its value rolled
> by API, `.env.staging` holds the STAGING token —, `R2_ENDPOINT`, `R2_BUCKET=ascensuslab`, `R2_BACKUP_BUCKET=ascensuslab-internal`,
> `CLOUDFLARE_R2_PUBLIC_URL` + `NEXT_PUBLIC_STORAGE_URL=https://storage.ascensuslab.com`); the Action run 41137549892 (app 22:21–22:23Z,
> worker 22:23–22:25Z); both RunPod swap templates (private epbh…, agency oqf9…) → the new bucket + host, `INPUT_URL_HOSTS` both hosts (RunPod's
> edge blocks the python-urllib User-Agent: 1010); **02-storage-host.sql APPLIED in batches** — the file's single transaction exceeds the
> Management API's ~100 s gateway limit (524, nothing written), so the same 24-column replace ran as short idempotent batches (2,000 ids a
> call, 65 calls on trending_items): 65,038 rows, every column left 0, vacuum analyze on the four big tables; checks: a character asset 200
> on the new host, its cdn-cgi thumb 200, prod-api-session-check 7/7, the nightly dump landed in `ascensuslab-internal` (`partial: true` —
> workflow_runs skipped by the route's budget, a follow-up). Delta Slurper pass started 22:37Z. Old bucket untouched (Phase 3).
> **Internal bucket complete 22:54Z** — Super Slurper stalled twice on the 72 large files (multipart uploads opened, no part moved for
> 10+ min, even in fresh keys-only jobs) → a 60-line Worker `r2relay` on the new account (workers.dev subdomain `ascensuslab`; S3 GET from the
> old bucket with the read-only token → R2 binding put; bytes never leave Cloudflare) copied 71 files / 28.39 GB in 5.8 min at ~80 MB/s,
> driven by `relay-drive.mjs` (lists both buckets, copies what is missing; under `backups/` only missing keys — the new bucket holds the
> fresher dumps). Verified: all 933 source objects present (the 10 `backups/2026-10-30/*` size differences = tonight's fresher dump; one
> 0-byte folder marker). The 147 incomplete multipart uploads left by the stopped copies were aborted. The Worker stays for Phase 3's
> verification passes, then is deleted. **PHASE 2b DONE ~23:01Z** (Daniel's pick): `NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN=clients.ascensuslab.com`
> on Vercel + the worker, Action run 41141647376, then `01-auth-client-domain.sql` within the minute — daniel, admin, poctest moved;
> sign-in check 7/7 on the new domain. The three provider env names (OPENROUTER_API_KEY, RUNPOD_API_KEY, RUNPOD_SWAP_ENDPOINT) left
> Vercel + the worker (PK1 reads none of them); Daniel's OpenRouter + RunPod keys still to be pasted in Costs › Keys.
> **Delta pass done 23:11Z**: 122,354 objects, all skipped (present), 0 transferred, 0 failed — nothing reached the old bucket during the
> window; the two post-flip check runs' trim files (22:37Z, 23:04Z) exist only in `ascensuslab`. The copy is final; the old bucket is now read-only history.
> **Speed after the move (Daniel 2026-10-30 night: "realstagram was loading faster for sure")**: the server is fine (TTFB 130–250 ms, DB
> idle, no bloat) — two real causes: (1) the EDGE CACHE is cold (the old host had months of cached thumbnails and clips; cached fetches on the
> new host are as fast — HIT, ~5 MB/s — only first fetches are slow); (2) the new bucket's location is **WEUR** (R2 picked it at creation,
> immutable) while the old is **EEUR**, nearer Daniel — cold origin fetches ~1.6 MB/s vs ~4 MB/s. Done: **Smart Tiered Cache + tiered caching ON**
> for the ascensuslab.com zone (one upper tier fetches from R2, every city fills from it; free), and a one-off warm-up (`warm.mjs`: the app's
> thumbnail variants — widths 200/400, avatars 64 — for the newest 600 trending items, the last 300 generations and the character assets,
> plus a 1 MB range of the newest 220 clips, which makes the edge cache each whole clip): 7,940 requests, 4,934 filled, 328 MB through the Mac.
> If the gap stays after a day of warm cache: a same-account Slurper copy into an EEUR bucket + the custom domain re-bound (~1 h) — Daniel's call.

> **PK1 LIVE 2026-10-30 20:24Z** = 143a4a1 (provider keys per user: OpenRouter · RunPod · Atlas; the app-spend cap retired): phase-bs APPLIED on
> production (4 key rows, 3 active Atlas; the transitional `atlas_keys` view), main fast-forwarded to the pk1 branch, the Action deployed the app
> AND the worker (both jobs green), prod check 7/7. Each account now saves its own OpenRouter and RunPod keys in Costs › Keys (the agency's
> RunPod endpoint is oqf9hrl5ft0ank); the three provider env names leave Vercel + Trigger once the keys are in. PV1 next on branch pv1.
> **PHASE 3 STARTED 2026-10-31 ~06:50Z** on Daniel's word ("Can we just start?" — a day after Phase 2, not a week; the gate read from the
> DB instead: 0 jobs in flight, 0 open runs, no MCP use since the flip). Done by API: `realstagram.ai` added to the Ascensus Lab account as a
> PENDING Free zone (DNS imported from the old zone's export, settings + Image Transformations + the storage cache/nosniff rules mirrored,
> DNSSEC off); the third verification pass found the main copy complete (122,314 / 165.48 GB, 0 to copy; the internal bucket lacks only
> four dump folders its retention pruned); the old account's $5 Images bundle cancelled at period end (2026-11-27; it held nothing).
> `storage.realstagram.ai` binds to the `ascensuslab` bucket only once the zone is active (`scripts/ops/phase3-landing.py bind`). WAITS
> ON DANIEL: the registrar move's two clicks (Start in the old account's Manage Domain › Configuration — transfer lock off first —, approve
> in the new account's Manage Domains › View Actions within 5 days). Then D+14 (2026-11-13): the whole old domain → 308, `LEGACY_APP_HOSTS`
> dropped, `r2relay` + the migration tokens deleted; the old buckets deleted only after a dry-run listing by key + his word; `r2_paid` ends.
> Log: `docs/changes/2026-10-31-phase3.md`.
> **THUMBNAILS — found 2026-10-31 ~07:15Z while checking the storage hosts:** the Ascensus Lab account has used up Cloudflare's FREE quota of
> 5,000 unique image transformations for the calendar month → every new thumbnail variant on `storage.ascensuslab.com/cdn-cgi/image/…` answers
> **429, error 9422** ("usage limit reached … upgrade to an Images Paid plan"); variants transformed earlier keep serving. The app's `<img>` fallback
> (`thumb.ts thumbFallback`) then loads the FULL ORIGINAL — this, more than the cold cache or the WEUR bucket, is the slowness Daniel felt on
> 2026-10-30. The old account never hit it because it had the **Images Paid plan** (`images_v2_stream_bundle_basic`, $5 / month: the 100k
> stored-images allowance + $0.50 per 1,000 unique transformations beyond the free 5,000). Fable's 2026-10-30 answer "no Images subscription
> needed on the new account" was WRONG. FIX = the Images Paid plan on the Ascensus Lab account — a purchase, so Daniel's word ("buy": Fable
> subscribes by API) or his click (dashboard → Ascensus Lab → Images → Plans). The free quota resets each calendar month; the app needs far more.
> **FIXED ~07:40Z:** Daniel bought the Images + Stream Starter Bundle ($5 / month; $1 per 2,000 unique transformations beyond 5,000) on the
> Ascensus Lab account; five never-requested thumbnail widths answer 200; the check is green on both storage hosts.
> **REGISTRATION MOVED 2026-10-31 ~08:09Z** (Daniel's two clicks: Start in the old account, approve in the new; Cloudflare wrote the new
> nameserver pair into the registration at once; auto-renew came on in the new account; a 30-day transfer-out lock runs to 2026-11-30). The zone
> went ACTIVE in the Ascensus Lab account at 08:17Z; the watcher bound **`storage.realstagram.ai` as the second custom domain of the `ascensuslab`
> bucket** (certificate active 08:19Z) — both storage hosts now serve the same objects with the cache + nosniff headers, so every old URL in a
> browser cache or an MCP text keeps resolving. The old account: zone `moved` (auto-deleted by Cloudflare after 14 days), no registrar domains,
> its bucket custom domain dead; it still holds the two old buckets (`r2_paid`) and the Images bundle ending 2026-11-27. www.realstagram.ai still
> 308s browser paths to the new host and serves the machine paths (DNS-only records to Vercel, unchanged by the move; Vercel's two domains stay
> verified). LEFT in Phase 3: the two old buckets (a dry-run listing by key, then Daniel's word — the only objects nowhere else are four old dump
> folders), D+14 = 2026-11-13 (the old domain → 308 for everything, `LEGACY_APP_HOSTS` dropped, `r2relay` + the migration tokens deleted).
> **Dry-run listing done 09:15Z** (`opus5-changes/2026-10-31-phase3/`): the main bucket is a perfect mirror (122,314 / 165.48 GB, 0 missing, 0
> differs); the internal bucket's 94 files that existed only there (old dumps, 55.8 MB) were archived into `ascensuslab-internal/archive/…`, sizes
> verified. **Daniel 09:35Z: "Delete old buckets"** → a 1-day expire-all lifecycle rule set on each old bucket (Cloudflare empties them server-side
> within about a day); the dead custom domain detached from the old main bucket. NEXT, 2026-11-01: confirm 0 objects, delete both buckets, remove
> the old `r2_paid`; the old account then bills nothing after the Images bundle closes on 2026-11-27.
> **DONE 11:20Z — the old buckets are deleted** (R2 ran the expire rule within 40 min; Daniel reaffirmed "delete … the data is not important, the
> website is"; the last 26 objects + both buckets deleted by API, `r2_paid` cancelled). The old account holds nothing and bills nothing after
> 2026-11-27. The website's offline backup: `/Volumes/SSD 1TB/Backups/ascensuslab/` (Daniel's external SSD; checksums verified; a README inside; the small files also in the SSD backup folder) (a git bundle of all history + tags, the Realstagram source zip at
> c717f79, the untracked design folders). What remains of Phase 3 is dated: 2026-11-13 (D+14).
> **LIVE CHECKS PASSED 07:42–07:58Z** (driven by Fable in Daniel's Chrome on his word — "Can you do them through the browser, please?" — on the
> admin account; ≈ $0.27 in all): Wan 3.0 text-to-video 480p 5 s on the Atlas key ($0.20; a Playground run through the engine, the clip in
> `ascensuslab` on the new host), Gemini 3.8 Flash on the OpenRouter key ($0.0018), a Studio face swap on the RunPod key + endpoint ($0.064; Prepare's
> prompt through OpenRouter $0.0083; the PNG in `ascensuslab`). Every provider path is live on the new stack.

## 0. Already done (2026-10-30)
- The clone, no remote (`git remote -v` is empty until step 2).
- `.env.local`: the brand (section 1), bucket names, `WORKFLOWS_WORKER=trigger`, payments off, and five random secrets
  generated locally: `ATLAS_KEY_SECRET`, `CRON_SECRET`, `WORKFLOWS_TICK_SECRET`, `RUNPOD_WEBHOOK_TOKEN`,
  `TRENDING_WEBHOOK_SECRET`. Twelve names wait for the accounts below.
- `.env.fable`: the agent's token names, all empty.
- `supabase/REFERENCE_SCHEMA_FINGERPRINT_realstagram_c717f79.txt`: Realstagram's live schema (tables, columns,
  constraints, indexes, functions, triggers, policies, grants, cron jobs, enums — no data) on 2026-10-30, made by
  `scripts/schema-fingerprint.py`. After the replay in step 3, run the script against the new project and diff.

## 1. Cloudflare — the domain, DNS, storage (Free plan; the domain ≈ $10 / year; R2 by use)
1. Account on Daniel's e-mail → **Manage Account › Members**: invite Adam as **Super Administrator**.
2. **Domain Registration › Register**: `ascensuslab.com`. The zone appears with it; keep the Free plan.
3. **R2**: enable (a payment method is required; the free allowance covers the first weeks). Two buckets, location
   EU: `ascensuslab` (public files) and `ascensuslab-internal` (backups, private — no public access, no domain).
4. `ascensuslab` › **Settings › Custom Domains**: `storage.ascensuslab.com` (Cloudflare writes the DNS record). It must be
   a subdomain of the app's domain — the cross-site rule depends on it (`docs/BRAND.md`).
5. `ascensuslab` › **Settings › CORS policy**: allowed origins `https://www.ascensuslab.com` and `http://localhost:3005`,
   methods `GET, PUT, HEAD`, allowed headers `*`, max age 3600 (the browser uploads with presigned PUTs).
6. **R2 › Manage R2 API Tokens › Create**: name `ascensuslab-app`, permission **Object Read & Write**, scoped to the two
   buckets, no expiry → `.env.local` `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`. The R2 overview
   shows the **account id** → `CLOUDFLARE_ACCOUNT_ID`, and `R2_ENDPOINT=https://<account id>.r2.cloudflarestorage.com`.
7. Zone `ascensuslab.com` › **Images › Transformations**: enable for the zone (the thumbnails; off = originals load).
   Caching › Cache Rules and Rules › Transform Rules: the storage host's rules are described in `docs/INSTANT.md`
   (edge + browser TTL a year, 404 one minute, other errors not cached; `X-Content-Type-Options: nosniff`) — the agent
   can add them with the token from 8.
8. **My Profile › API Tokens › Create** (for the agent): permissions `Account › Workers R2 Storage › Edit`,
   `Zone › Zone › Read`, `Zone › Cache Rules › Edit`, `Zone › DNS › Edit`, zone resource = `ascensuslab.com` →
   `.env.fable` `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`.
9. DNS records come later: Vercel's (step 4) and Resend's (step 6).

## 2. GitHub — the repository (Daniel's personal account `workordie`, $0 for now)
> **MOVED 2026-10-31 ~13:45Z (Fable, by API, on Daniel's word):** the repository now lives in the GitHub ORGANISATION `ascensuslab`
> (`github.com/ascensuslab/ascensuslab`; Free plan; Daniel = `workordie` its owner; made by Daniel at 13:38Z, "My personal account").
> `POST /repos/workordie/ascensuslab/transfer` → 202, landed in 5 s; the 4 Actions secrets + the variable, Actions enabled, the
> collaborators and the old URL's redirect verified; this folder's remote re-pointed. Why: Adam contributes from his OWN GitHub account as
> an organisation Owner (the goal of 2026-10-31). Deploy path proven from the new home: run 41207336726 (dispatch, 13:54Z). `adammgmtt` invited as
> Owner 13:55Z (the test-account rehearsal skipped on Daniel's word). Log: `docs/changes/2026-10-31-github-org.md`. The steps below are the 2026-10-30 history.
Why personal: Vercel's Hobby plan deploys a user's private repository but NOT a private repository owned by a GitHub
organization (that needs Vercel Pro), and on Hobby only the team owner's commits deploy. Realstagram runs exactly this way.
1. **New repository** under `workordie`: `ascensuslab`, **private**, empty (no README).
2. **Settings › Collaborators**: add Adam (a personal repo gives a collaborator write access; ownership comes with the
   organization, section 12).
3. From this folder:
   ```
   git remote add origin git@github.com:workordie/ascensuslab.git
   git push -u origin main
   ```
4. Commits that must deploy are authored `DanielBartolic <daniel.bartolic@gmail.com>` (the Hobby rule — Adam's commits
   deploy only after section 12).

## 3. Supabase — the database and sign-in (Free for now — Daniel, 2026-10-30; Pro $25 / month when one of the three limits nears)
1. **New organization** (plan **Free** for now) → **Team**: invite Adam as **Owner**. The Free plan's three catches, each a
   click to Pro with no downtime: (a) the database is **read-only at 500 MB** (Realstagram reached 490 MB in two months, most
   of it the trending store — watch Settings › Usage); (b) a project **pauses after 7 days without API activity** and the app
   is down until someone unpauses it in the dashboard (the app's own nightly crons and the tick keep it active in practice);
   (c) **no Supabase backups** on Free — the app's `/api/cron/backup` dumps the tables to the private R2 bucket every night,
   so there is a backup, just not a dashboard restore. Compute is the shared Nano; two Free projects per organization.
2. **New project** `ascensuslab`, region **eu-central-1 (Frankfurt)** — the same region the Vercel functions get in step
   4. The database password: generate, keep in a password manager; the app never needs it.
3. **Project Settings › API** → `.env.local` `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (anon / public),
   `SUPABASE_SERVICE_ROLE_KEY` (service_role — server only).
   **JWT signing keys (OP9 M1, 2026-12-12):** the production project's PUBLIC signing keys are committed in
   `src/lib/supabase/jwks.ts`, so the session check needs no key fetch. When a signing key is **revoked** (Authentication ›
   JWT signing keys), remove it from that file in the same hour: a key listed there keeps verifying until it is removed.
   A new project (this one) has no entry there and fetches its keys as before; a rotation's new key needs no change.
4. **Account › Access Tokens** (your profile, not the project): a personal token → `.env.fable` `SUPABASE_ACCESS_TOKEN`
   (the agent replays the schema with it, reads backups, applies later migrations on an owner's word).
5. **Authentication › URL Configuration**: Site URL `https://www.ascensuslab.com`; Redirect URLs
   `https://www.ascensuslab.com/auth/callback` and `http://localhost:3005/auth/callback`.
   **Authentication › Sign In / Providers › Email**: turn OFF "Allow new users to sign up" (invite-only).
   **Authentication › Emails › SMTP Settings** (after step 6): host `smtp.resend.com`, port `465`, user `resend`,
   password = the Resend API key, sender `noreply@ascensuslab.com`, sender name `Ascensus Lab`.
6. The agent then (docs/BRAND.md step 3): replays `supabase/*.sql` in the written order (NOT filename order), creates the
   Vault secret `workflows_tick_secret` with the value of `WORKFLOWS_TICK_SECRET` from `.env.local`, runs phase-ao's
   `cron.schedule` block with `https://www.ascensuslab.com/api/workflows/tick`, runs phase-br with
   `clients.ascensuslab.com` as the default, diffs the fingerprint (section 0), and makes the first accounts:
   `select create_client('daniel', '<pw>', 2000, 'clients.ascensuslab.com');  -- 2000 credits = 20 generations (docs/CREDITS.md)` (Adam too, and one test account for the
   agent — its password goes to `.env.fable` `WAN_PASS`). Backups: the app's nightly dump to R2 (Free); Supabase's daily
   backups come with Pro; PITR is a later add-on.

## 4. Vercel — hosting (Daniel's Hobby account, $0 for now; Pro $20 / month comes with section 12)
A second project in Daniel's existing Hobby team (`danielbartolics-projects`, the one Realstagram is on). Hobby has no
members, so Adam has no Vercel access until section 12. Vercel's GitHub App is already installed for `workordie`; it
only needs this repository added.
1. **Add New › Project › Import** `workordie/ascensuslab` (if the repo is not listed: Adjust GitHub App Permissions →
   add the repository). Framework Next.js (detected). **Before the first deploy** open "Environment Variables" and add
   EVERY name of `.env.local` except `TRIGGER_PROJECT_REF` (a CLI-only value) — Production AND Preview (`NEXT_PUBLIC_*`
   are baked in at build time; a build without them says Realstagram). Then Deploy.
2. **Settings › Functions › Function Region**: `fra1` (Frankfurt). Fluid compute on (default).
3. **Settings › Domains**: add `www.ascensuslab.com` (primary) and `ascensuslab.com` → "Redirect to www". Vercel shows the
   two DNS records; create them in Cloudflare (step 1 zone) as **DNS only (grey cloud)**: `www` CNAME
   `cname.vercel-dns.com`, apex `A` to the address Vercel shows.
4. The two crons (`vercel.json`: backup 03:30, reconcile 04:00 UTC) come with the repo; `CRON_SECRET` signs them.
5. The agent's token: Realstagram's `VERCEL_TOKEN` is an account token and already reaches this team — the copy's agent
   gets its OWN token anyway (**Account Settings › Tokens**, no expiry) → `.env.fable` `VERCEL_TOKEN`, with the project
   id of `ascensuslab` (never Realstagram's `prj_SxaydcANZEEnS63wNd97PdlQKVf5`).

**Cloudflare instead of Vercel (and Trigger.dev)?** Researched 2026-10-30 — `docs/CLOUDFLARE_HOST.md`: yes, with one media
container for the six ffmpeg / sharp modules; Workers Paid $5 + ≈ $6 of container instead of Vercel Pro $20 + Trigger Hobby
$10 later, and no organization-repo condition. A 3–5 agent-day slice with its own order and gates — after the copy runs on
the known stack. Section 12 (Vercel Pro) is then the path NOT taken.

## 5. Trigger.dev — the worker that runs workflow steps (Free; Hobby $10 / month is the first upgrade)
1. **New organization** `ascensuslab`; invite Adam (Members) if the plan allows a second member.
2. **New project** `ascensuslab` (v4). **Project › Settings** shows the project ref `proj_…` →
   `.env.local` `TRIGGER_PROJECT_REF`.
3. **API keys › Production › Secret key** (`tr_prod_…`) → `.env.local` `TRIGGER_SECRET_KEY` (goes to Vercel too) and
   `.env.fable` `TRIGGER_SECRET_KEY_PROD`.
4. **Account › Personal Access Tokens**: one token → `.env.fable` `TRIGGER_ACCESS_TOKEN` (the agent deploys with it:
   `npm run trigger:deploy`, which reads `TRIGGER_PROJECT_REF`).
5. **Project › Environment variables › Production** — the worker reads its own env, set these (values from `.env.local`):
   `NEXT_PUBLIC_BRAND_NAME`, `NEXT_PUBLIC_BRAND_SLUG`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_STORAGE_URL`,
   `NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET`, `CLOUDFLARE_R2_PUBLIC_URL`,
   `OPENROUTER_API_KEY`, `ATLAS_KEY_SECRET`, `ATLAS_WEBHOOK_BASE_URL`, `RUNPOD_API_KEY`, `RUNPOD_SWAP_ENDPOINT`,
   `RUNPOD_WEBHOOK_TOKEN`, `TRENDING_API_URL`, `TRENDING_API_KEY`, `PAYMENTS_ENABLED`, and `FFMPEG_BIN=/usr/bin/ffmpeg`
   (the binary the build's ffmpeg extension installs; `FFMPEG_PATH` / `FFPROBE_PATH` are set by the extension itself).
   The agent can set them through the dashboard or the CLI once it has the token. Then it deploys the worker.

## 6. Resend — the sign-in e-mails (Free) — SKIPPED (Daniel, 2026-10-30: "it will just be an internal tool and we wont really need any emails being sent")
**The staging copy still has no SMTP** (EM1, 2026-11-05: production's Supabase Auth sends over Resend — sender "Ascensus Lab"
<noreply@ascensuslab.com>, `docs/TEAM.md` "Emails (EM1, EM2)"; on the copy Forgot your password and the first sign-in's "choose your
password" email fall back to Supabase's built-in mailer, a handful an hour — test them on production with generated links instead).
**EM2 (2026-11-05): the copy has no `RESEND_API_KEY`** (the app's own emails, three since EM4 — production's key is Fable's, on Vercel + `.env.local`),
so Costs › Members › Add to the team (and `npm run login:make`) answer **503 "Email is not set up on this server."** there, before anything is written; a copy that
wants it sets its own sending-only key (and `MAIL_FROM` for a sender on a domain verified in its Resend). No SMTP on the copy: accounts are made by hand (`create_client`) with synthetic `@clients.ascensuslab.com` addresses that receive nothing, so no e-mail is ever needed; a forgotten password is reset in the database by the agent (`update auth.users set encrypted_password = extensions.crypt('<new>', extensions.gen_salt('bf')) where email = …`). Supabase's built-in mailer stays as is. Revisit only if real-e-mail accounts are ever wanted. The steps below are kept for that day.
1. Account on Daniel's e-mail; **Team**: add Adam if the Free plan allows a second member (the plan page says; Pro, $20,
   if it must be both).
2. **Domains › Add**: `ascensuslab.com`, region EU. Resend lists DNS records (DKIM TXT, an MX + SPF TXT on a `send`
   subdomain, optional DMARC) → create them in the Cloudflare zone, DNS only → Verify.
3. **API Keys › Create**: `supabase-auth`, permission "Sending access", domain `ascensuslab.com`. The key is used in ONE
   place: Supabase › Authentication › SMTP password (step 3.5). No env variable reads it.
   (Supabase's built-in mailer is for development only — rate-limited, not for users.)

## 7. OpenRouter — every LLM call: Prompt enhance, Describe, the llm node (prepaid credits)
1. Sign in → **Organizations › Create** `Ascensus Lab`; invite Adam as **Admin**. Credits bought in the organization
   context go into one pool every organization key draws from; only admins see billing.
2. **Credits**: buy $20 (Realstagram spends ≈ $18 / month on Gemini 3.8 Flash). **Keys › Create** (in the organization):
   `ascensuslab-app`, a credit limit (e.g. $50 / month) → `.env.local` `OPENROUTER_API_KEY`.

## 8. RunPod — the GPU swap endpoint (the agency account, prepaid; already exists)
1. Adam: **Settings › Team**: invite Daniel. The qwen21-bfs endpoint `oqf9hrl5ft0ank` (image `diobrando0/qwen21-bfs:v3`,
   public on Docker Hub) already runs on this account — the copy uses it (`RUNPOD_SWAP_ENDPOINT`, prefilled) or gets a
   twin endpoint from the same template.
2. **Settings › API Keys › Create**: `ascensuslab-app`, restricted to Serverless read/write → `.env.local`
   `RUNPOD_API_KEY`. `RUNPOD_WEBHOOK_TOKEN` is the app's own (generated); nothing to set on RunPod.
3. Docker Hub is optional: images are pushed from Daniel's Docker; the worker image is public.

## 9. Atlas Cloud — the Wan 3.0 videos (nothing to create)
Bring-your-own-key: every user pastes their own Atlas key in the app (Costs › Connect); it is stored encrypted with
`ATLAS_KEY_SECRET`. No server-side key, no account for the app.

## 10. The agency trending feed (Adam's API — `docs/TRENDING.md`)
From Adam: the feed's base URL and an API key for this app → `.env.local` `TRENDING_API_URL`, `TRENDING_API_KEY`.
The agency's push for the copy: `POST https://www.ascensuslab.com/api/trending/webhook`, signed with the value of
`TRENDING_WEBHOOK_SECRET` from `.env.local` (hand it over out of band, not through an agent). After the backfill
(`npm run trending:backfill` on the copy's Trigger.dev project) set `TRENDING_SOURCE=store` on Vercel (production).

## 11. Then — the copy's own build agent (Claude Code in this folder)
1. First task: rewrite `CLAUDE.md` and the head of `REPORT.md` for Ascensus Lab (they are Realstagram's today: Daniel's
   rules, Realstagram's hosts and history). `docs/BRAND.md` → "Making a copy" is its technical list.
2. Then, in order: push (step 2.3) · the schema replay + fingerprint diff + the Vault secret + the tick cron + the first
   accounts (step 3.6) · the Trigger.dev env + `npm run trigger:deploy` (step 5) · Vercel env check + first deploy
   (step 4) · the production check (`docs/BRAND.md` step 8 — `design/` is not in the clone; copy
   `prod-api-session-check.mjs` from Realstagram's `design/showcase/` and change its three Realstagram lines) · the
   storage rules (step 1.7).
3. Not in the clone (untracked in Realstagram): `design/` (walk scripts, screenshots), `.claude/` (the agent's settings),
   `opus5-changes/` (slice logs). Gates and goldens are in the repo (`npm run brand:golden` proves the brand override —
   52 checks — and `npx tsc --noEmit`, `npm run lint`, `npm run build`, the goldens in `package.json`).
4. Local dev: `npx next dev -p 3005` with `.env.local`; `npm run trigger:dev` runs the worker locally with
   `TRIGGER_SECRET_KEY` of the Development environment (a different key than production).

## 12. Later — the move to an organization (when Adam needs to own, commit and deploy)
Everything else (Cloudflare, Supabase, Trigger.dev, Resend, OpenRouter, RunPod) is already shared; only GitHub and Vercel
move, and nothing is rebuilt:
1. **GitHub**: create the organization (Free; both Owners; 2FA required), then the repo's **Settings › General › Danger
   Zone › Transfer ownership** → the organization. History, branches, settings and collaborators move; GitHub redirects
   the old URL. Each clone: `git remote set-url origin git@github.com:<org>/ascensuslab.git`.
2. **Vercel**: **Create Team** (Pro, $20 / month, one seat; Adam as a free Viewer, or a Member at +$20 if he deploys).
   The `ascensuslab` project's **Settings › General › Transfer** → the new team: env variables, domains, crons and the
   deployment history come along; the DNS does not change. Then **Settings › Git**: disconnect, and connect
   `<org>/ascensuslab` after installing the Vercel GitHub App on the organization (that repo only). One redeploy.
3. The agent's `VERCEL_TOKEN` is re-made with the new team in scope; `.env.local` / Trigger.dev / Supabase: untouched.
Half an hour, no downtime: the running deployment keeps serving until the first deploy from the new link.

## Every name, once (where it comes from → where it goes)
| Name | From | Vercel | Trigger.dev | Local |
|---|---|---|---|---|
| `NEXT_PUBLIC_BRAND_NAME` `_SLUG` `_APP_URL` `_STORAGE_URL` `_CLIENT_EMAIL_DOMAIN` | the brand (set) | ✓ | ✓ | `.env.local` |
| `APP_URL`, `ATLAS_WEBHOOK_BASE_URL`, `CLOUDFLARE_R2_PUBLIC_URL` | = the hosts above (set) | ✓ | `ATLAS_WEBHOOK_BASE_URL`, `CLOUDFLARE_R2_PUBLIC_URL` | `.env.local` |
| `CLOUDFLARE_ACCOUNT_ID`, `R2_ENDPOINT` | Cloudflare › R2 overview | ✓ | `R2_ENDPOINT` | `.env.local` |
| `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY` | Cloudflare › R2 API token | ✓ | ✓ | `.env.local` |
| `R2_BUCKET`, `R2_BACKUP_BUCKET` | the bucket names (set) | ✓ | `R2_BUCKET` | `.env.local` |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase › Settings › API | ✓ | URL + service role | `.env.local` |
| `TRIGGER_SECRET_KEY`, `WORKFLOWS_WORKER=trigger` | Trigger.dev › API keys (prod) | ✓ (production) | — | `.env.local` |
| `TRIGGER_PROJECT_REF` | Trigger.dev › project settings | — | — | `.env.local` (CLI) |
| `OPENROUTER_API_KEY` | OpenRouter › the organization's key | ✓ | ✓ | `.env.local` |
| `RUNPOD_API_KEY`, `RUNPOD_SWAP_ENDPOINT` | RunPod (agency) | ✓ | ✓ | `.env.local` |
| `RUNPOD_WEBHOOK_TOKEN`, `ATLAS_KEY_SECRET`, `CRON_SECRET`, `WORKFLOWS_TICK_SECRET`, `TRENDING_WEBHOOK_SECRET` | generated (done) | ✓ | `RUNPOD_WEBHOOK_TOKEN`, `ATLAS_KEY_SECRET` | `.env.local` |
| `TRENDING_API_URL`, `TRENDING_API_KEY`, later `TRENDING_SOURCE=store` | Adam's feed | ✓ | URL + key | `.env.local` |
| `CT_EXPORT_ACCOUNT_IDS` (optional; CT7c) | the agency's Lab account ids (Send to Content Tracker allow-list) | ✓ | — | `.env.local` |
| `CT_EXPORT_API_KEY` (optional; CT8) | the agency CRM's Content Tracker relay key (unset = `TRENDING_API_KEY`) | ✓ | — | `.env.local` |
| `PAYMENTS_ENABLED=false`, `NEXT_PUBLIC_PAYMENTS_ENABLED=false`, `NEXT_PUBLIC_BILLING_MODE=usd`, `NOWPAYMENTS_*` (empty) | payments off (set) | ✓ | `PAYMENTS_ENABLED` | `.env.local` |
| `FFMPEG_BIN=/usr/bin/ffmpeg` | the worker image | — | ✓ | — |
| Resend API key | Resend | — | — | Supabase › Auth › SMTP password only |
| `workflows_tick_secret` (Vault) | = `WORKFLOWS_TICK_SECRET` | — | — | Supabase Vault |
| `SUPABASE_ACCESS_TOKEN`, `CLOUDFLARE_API_TOKEN` (+ account id), `VERCEL_TOKEN`, `TRIGGER_ACCESS_TOKEN`, `TRIGGER_SECRET_KEY_PROD`, `WAN_PASS` | each account's token page | — | — | `.env.fable` (the agent only) |

Day 1 (Daniel, 2026-10-30: the domain is the only purchase for now): the domain ≈ $10 / year; Supabase Free, Vercel Hobby,
Trigger.dev Free, Resend Free, the Cloudflare zone Free, R2's free 10 GB (a card on file is required to enable R2; above
10 GB $0.015 / GB-month, egress free). The first spending comes with the first generations: OpenRouter credits ($5–10 covers
weeks of Prompt enhance) and each user's own Atlas key; the agency's RunPod balance for swaps. Later, on the limits: Supabase
Pro $25, Trigger.dev Hobby $10, and section 12's Vercel Pro $20 (or the Cloudflare host instead).
