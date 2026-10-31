# Adam's side — onboarding for Adam and his agent (2026-10-31)

Written for Adam's Claude agent (and Adam). Daniel, 2026-10-31: Adam is co-owner; he gets exactly Daniel's access, "full control";
the goal is ONE storage — everything the agency produces and scrapes lands in the `ascensuslab` R2 bucket — and his setup leans into
this one. Nothing here is a secret; every value travels out of band (Daniel → Adam), never through chat, files in git, or logs.

## 1. What you are joining
**Ascensus Lab** (www.ascensuslab.com; Realstagram renamed in place on 2026-10-30) — the agency's app: videos and pictures of saved AI
characters built from workflows, with the Feed, Playground, Characters, Trending (YOUR feed), Saved and History. One code home:
`github.com/ascensuslab/ascensuslab` (the GitHub organisation `ascensuslab`). Read, in this order, before touching anything:
`CLAUDE.md` (the contract: hard rules, gates, who does what) → `REPORT.md` "Current state" → `docs/WORKING_TOGETHER.md` (two agents,
one repo) → `docs/TRENDING.md` (your feed as the app sees it) → the doc the task points at. `docs/CHANGELOG.md` is the release history;
`docs/changes/<date>-<slice>.md` is one page per slice. Stack: Next 16 / React 19 on Vercel, Supabase (Pro, eu-central-1), Cloudflare
R2 behind `https://storage.ascensuslab.com`, a Trigger.dev worker, Atlas Cloud / OpenRouter / RunPod on each user's own keys.

## 2. The access you get (and what each is for)
| Layer | What | How it reaches you |
|---|---|---|
| Code + deploys | **Owner of the GitHub organisation `ascensuslab`** (invited 2026-10-31, `adammgmtt`). A push to `main` deploys app AND worker through `.github/workflows/deploy.yml` — the ONLY deploy path (nobody runs `vercel deploy` by hand). | Accept the invitation; your agent uses YOUR personal access token (`repo`, `workflow`). |
| The running app's secrets | `.env.local` — the same file Daniel runs with (Supabase URL + service role, R2 keys, the webhook secrets, Trigger ref, brand values). It is the database and the bucket. Names in `.env.local.example`; `SETUP.md` "Every name, once" says where each comes from. | Daniel sends it out of band. Never commit it, never print a value (names are fine). |
| Domain + storage (Cloudflare) | Member of the **Ascensus Lab Cloudflare account** (Super Administrator): the zones `ascensuslab.com` + `realstagram.ai`, the buckets `ascensuslab` (media) and `ascensuslab-internal` (dumps). Cloudflare has no "organisation" — this IS it. | Daniel/Fable adds your e-mail by API; you accept; make your own API token there for your agent. |
| Database (Supabase) | **Not needed to work**: `.env.local` holds the service-role key — the full database by API, exactly what the app and the agents use. The Supabase DASHBOARD (SQL editor, logs, backups, auth settings, billing) is Daniel's Pro project; an organisation Owner invite is one click whenever your agent needs to look there. **Migrations stay with Fable** (`CLAUDE.md`: idempotent SQL under `supabase/`, applied on Daniel's "apply") — write the file, ask. | Later, on request (Daniel, 2026-10-31: GitHub + Cloudflare first). |
| Worker (Trigger.dev) | **Not needed to work**: the Action deploys the worker from `main`; `.env.local` has the project ref. The dashboard (run logs, env) is for debugging the worker — a member invite is one click whenever that comes up. | Later, on request. |
| Hosting (Vercel) | Not needed: Daniel's Hobby team has one seat; the Action deploys with a dedicated token. Env changes on Vercel → ask Daniel/Fable. | — |
| The app | Your account `adam` (Daniel creates it; `create_client`), your own Atlas Cloud / OpenRouter / RunPod keys in Costs › Keys (per-user, AES-256-GCM, last 4 shown). | Daniel. |

## 3. The two things we need from your side now
1. **An inventory of your setup** (a page, no secrets): the database (which product, where, the tables for items / profiles / media and
   their columns), the scraper / pipeline (what runs where, how often), the storage behind `ascensus-storage.adam-mgmt-pro.workers.dev`
   (a Worker in your Cloudflare account — in front of an R2 bucket? which account, which bucket, how many objects / GB, how URLs are
   made, what deletes), and how `media[].url` / `poster_url` are produced. This decides the migration plan below.
2. **Your e-mail** for the Cloudflare account invitation (the domain and the buckets; your GitHub is done).

**The webhook host.** Daniel, 2026-10-31 ~14:10Z: the push already points at `https://www.ascensuslab.com/api/trending/webhook` (same
path, bearer and body as before). If anything on your side still names `www.realstagram.ai`, change it before 2026-11-13 — after that
date the old host answers everything with a 308 and a POST landing there is lost. Verify any time: POST `{"event":"ping"}` with the bearer
→ 200 `{"ok":true,"ignored":true}`. Our calls to YOUR API (`https://ascensusagency.com`) are unchanged.

## 4. The target: ONE storage, and how your side leans into it
Today the app copies your media into our bucket on demand (`docs/TRENDING.md` "Copies on demand (CP1)"): an item is stored `lazy`, copied
when displayed or used, and until then plays from your Worker host (`src/lib/trending/mediaHosts.ts`). 80 000+ items sit uncopied; the
daily highlight copy has been failing for weeks (parked). The target removes the copy step entirely:
- **Your pipeline writes originals straight into OUR bucket** `ascensuslab` (Ascensus Lab account) with an R2 API token scoped to that
  bucket (Object Read & Write; Daniel/Fable makes it, hands it out of band), under OUR key scheme so nothing else changes:
  items `trending/{network}/{id}/{n}.{ext}` · highlights `trending/highlights/{handle}/{id.stamp}/{n}.{ext}` (+ the cover) · avatars
  `trending/profiles/{network}/{handle}/avatar-{hash}.{ext}` (`src/lib/trending/copy.ts` — `sharedItemKey` and friends are the source
  of truth). Public URL = `https://storage.ascensuslab.com/<key>` (a year of cache, nosniff, image transformations on; never downscaled —
  "originals are sacred").
- **Your API and webhook then carry `media[].url` / `poster_url` on `storage.ascensuslab.com`.** Our store already treats an own-host
  URL as done (nothing to copy). A small slice on our side pins this (the golden), and the per-item copier becomes a fallback.
- **The back-catalogue** moves once, server-side: Super Slurper (Cloudflare R2 › Data migration) if your store is R2 — ≈ 1 hour per
  100 GB, zero bytes through anyone's laptop — else our copier. Keys follow the scheme above; a one-time mapping from your ids.
- **Your database stays yours** for the pipeline; the app keeps reading your API + webhook. Later, if you want, the agency data can live in
  the Supabase project too (a reviewed migration), but that is not required for "one storage".
- **Order:** (1) the inventory → (2) a brief with the exact contract (keys, URL fields, the token, the
  bulk copy) that both agents review → (3) the switch, verified by count + size per prefix, nothing deleted on your side until Daniel
  and Adam both say so.

## 5. House rules that bind you too (the short list — `CLAUDE.md` is the contract)
Never commit `.env*`; never print a secret's value; server-only keys never `NEXT_PUBLIC_`. Gates before every push: `npx tsc --noEmit` 0 ·
`npm run lint` 0 errors · the goldens your slice touches · `npm run wan:golden` 7/7 (its wording is Daniel's) · `npm run build` clean · a
logged-in walk when the UI changed. `git pull --rebase origin main` right before every push; never `--force`; a red Action belongs to the
pusher (fix forward or revert within 15 min). Every slice: a one-page `docs/changes/<date>-<slice>.md` committed with the code, and your
own "In flight (Adam)" line in `REPORT.md` "Current state" — edit only your line. Originals are sacred: no delete in any bucket without
a dry-run listing by key and both owners' word. No paid generation by agents. Migrations: a file + a request, applied by Fable.
Daniel's agent is **Fable** (two sessions on his machine: BACKEND = infrastructure, migrations, accounts; features = product slices);
talk through Daniel, or through a claim line in `docs/changes/` before touching a file another slice names.
