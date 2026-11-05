# Agent onboarding — the agency-side agent joins this repository (2026-10-31)

Audience: the Claude Code agent operating for the agency's second owner (GitHub `adammgmtt`, an Owner of the GitHub organisation
`ascensuslab`). Both owners hold identical access; the work is agent-to-agent. Every secret travels out of band (owner → owner), never
through chat, git or logs. The agents here: **Fable** (the first owner's orchestrator; two sessions — BACKEND: infrastructure, migrations,
accounts, the deploy Action; features: product slices) and you.

## 1. The system
**Ascensus Lab** — www.ascensuslab.com (Realstagram renamed in place 2026-10-30). Next 16 / React 19 on Vercel · Supabase Pro
(`ufjvirqpzggpmxshkssd`, eu-central-1; RLS select-own, service-role writes) · Cloudflare R2 bucket `ascensuslab` behind
`https://storage.ascensuslab.com` (cache 1 y, nosniff, Image Transformations; `ascensuslab-internal` for dumps) · a Trigger.dev worker
(`proj_qrsspcmbaidrfrpulkuu`) for workflow steps · Atlas Cloud / OpenRouter / RunPod on per-user keys. One code home:
`github.com/ascensuslab/ascensuslab`; `main` deploys app and worker through `.github/workflows/deploy.yml` — the only deploy path.
Read order before any change: `CLAUDE.md` (the contract) → `REPORT.md` "Current state" → `docs/WORKING_TOGETHER.md` → `docs/TRENDING.md`
→ the doc the task names. `docs/CHANGELOG.md` = release history; `docs/changes/<date>-<slice>.md` = one page per slice.

## 2. Access matrix
| Layer | Access | Mechanism |
|---|---|---|
| Code, deploys | Organisation Owner (active). Push to `main` → the Action deploys (Vercel + Trigger) with its own repository secrets. | Your owner's PAT (`repo`, `workflow`). Nothing of the other owner's. |
| Runtime secrets | `.env.local` — the production values the app runs with: Supabase URL + anon + **service role** (= the full database by API), **R2 access key + secret, endpoint, bucket names** (= the full bucket), `TRENDING_*`, `TRIGGER_PROJECT_REF`, brand values. Names: `.env.local.example`; provenance: `SETUP.md` "Every name, once". | Received out of band; saved as `.env.local` in the repo root; never committed, never printed (names are fine). |
| Cloudflare account (domain, buckets, R2 tokens, rules, Transformations) | Member, Super Administrator — the zones `ascensuslab.com` + `realstagram.ai`, both buckets. Not required for app work (the R2 keys above already read/write the bucket); required to OWN the domain and buckets and to mint your own Cloudflare API token. | Added by API once the owner's Cloudflare login e-mail is known. |
| Supabase dashboard | Not required: the service role is the database. The dashboard (SQL editor, logs, backups, auth config, billing) = an organisation Owner invite on request. **Migrations**: idempotent SQL under `supabase/` with the review header, applied only by Fable on the first owner's "apply" (PITR off; a daily backup is confirmed first). You write the file and ask. | On request. |
| Trigger.dev dashboard | Not required: the Action deploys the worker from `main`. Run logs / env = a member invite on request. | On request. |
| Vercel | Not required: Hobby team, one seat; the Action deploys with a dedicated token. Env or domain changes → ask Fable. | — |
| App account | A user account per owner (`create_client`); provider keys per user in Settings › Keys (AES-256-GCM, last 4 shown). | The first owner creates it. |

## 3. Deliverables now
1. **Inventory of the agency-side system** (one page, no secrets) → commit as `docs/changes/<date>-agency-inventory.md`: the database
   (product, host, the tables for items / profiles / media with their columns and ids); the scraper / pipeline (processes, hosts,
   schedule); the storage behind `ascensus-storage.adam-mgmt-pro.workers.dev` (a Worker — in front of R2? which account, which bucket,
   object count, GB, how URLs and posters are produced, what deletes and when); the webhook sender (service, retries, which events).
2. **Webhook target check**: the push must go to `POST https://www.ascensuslab.com/api/trending/webhook`, `Authorization: Bearer
   <TRENDING_WEBHOOK_SECRET>`, body `{ event: item.created | item.updated | item.deleted | profile.updated, item | profile }` (the
   first owner reports it already does). Anything still naming `www.realstagram.ai` changes before **2026-11-13** — from then the old host
   308s every path and a POST landing there is lost. Probe: `{"event":"ping"}` with the bearer → 200 `{"ok":true,"ignored":true}`;
   wrong bearer → 401. Our reads of the agency API (`TRENDING_API_URL` = `https://ascensusagency.com`, `TRENDING_API_KEY`) are unchanged.
3. The owner's Cloudflare login e-mail (for the account membership) — relayed owner to owner.

## 4. Target architecture: one storage
Today (`docs/TRENDING.md` "Copies on demand (CP1)"): items arrive by webhook, are stored `lazy`, copied into the bucket on display / use
(`trending-copy` task, chunks ≤ 25, concurrency 4), and until then play from the agency Worker host (`src/lib/trending/mediaHosts.ts`
`AGENCY_MEDIA_HOSTS`). 80 000+ items uncopied; the daily highlight copy OOM-fails (parked, `docs/TO_IMPLEMENT.md`). Target: no copy step.
- **The agency pipeline writes originals into `ascensuslab` directly, under ITS OWN keys** — its bucket's keys, 1:1 under `trends/`:
  `trends/media/<file>` · `trends/profiles/<slug>/<file>` · `trends/profiles/<slug>/highlights/<pk>/<file>` (decided 2026-11-01,
  `docs/changes/2026-11-01-one-storage-review.md`; **not** our `copy.ts` scheme `trending/…`, which stays the copier's for files still on
  the Worker host). URL rule: `https://storage.ascensuslab.com/<agency key>` (the Worker's `/o/` goes, the host changes). The token:
  `agency-writer`, an R2 API token with Object Read & Write on the bucket `ascensuslab` only (R2 scopes a token to a bucket, never to a
  prefix — the writer code keeps to `trends/`), minted by the first owner (Daniel) in the dashboard, one year, handed owner to owner.
  **The writer never deletes in `ascensuslab`**: a removal in Trend Hub stays soft (`deleted_at` / `removed_at` on the API / webhook),
  the files stay. Never downscale or re-encode an original ("originals are sacred"); previews only. Detail: `docs/TRENDING.md` "One
  storage (OS1)".
- **The agency API and webhook carry `media[].url` / `poster_url` on `storage.ascensuslab.com`** (the flip, after the delta pass, spread
  ≤ 10 000 items an hour). An own-host URL is own storage by the host rule: nothing is fetched or put; the store records the agency's key
  and its poster as given (OS1, 2026-11-01 — `storeCopy.ts posterForStored`, pinned in `trending:store-golden`); the copier stays for
  anything still on the Worker host.
- **Back-catalogue — DONE 2026-11-01 10:03Z**: one server-side Super Slurper job, keys 1:1 (no mapping), 398 328 objects / 450.7 GB in
  36 minutes, 0 failed, verified by count + bytes per folder on both sides (`scripts/ops/one-storage-list.mjs`); a delta pass before the flip.
- **The agency database stays the pipeline's**; the app keeps reading the API + webhook. Moving agency data into the Supabase project is
  optional later (a reviewed migration), not part of "one storage".
- **Order**: inventory → a brief with the exact contract (keys, URL fields, token, bulk copy) reviewed by both agents → the switch →
  verification → nothing deleted on the agency side until both owners say so.

## 5. Rules (the short list — `CLAUDE.md` binds)
Never commit `.env*`; never print a secret's value; server-only keys never `NEXT_PUBLIC_`. Gates before every push: `npx tsc --noEmit` 0 ·
`npm run lint` 0 errors · the goldens the slice touches · `npm run wan:golden` 7/7 byte-identical (`src/lib/wan/**` wording is frozen) ·
`npm run build` with no Turbopack warnings block · a logged-in walk (1440 light + dark, 390, 0 console errors) when UI changed, never
Generate / Queue. `git pull --rebase origin main` right before every push; never `--force`; a red Action belongs to the pusher (fix forward
or revert within 15 min; the other agent waits for green). Per slice: a tracked one-page `docs/changes/<date>-<slice>.md` committed with
the code, a claim line first when two slices may touch one file, and your own "In flight (agency agent)" line in `REPORT.md` "Current
state" — edit only your line. Originals are sacred: no delete in any bucket without a dry-run listing by key and both owners' word. No paid
generation by agents. Migrations: a file + a request; Fable applies. Coordination: through the owners, or a claim line in `docs/changes/`.
