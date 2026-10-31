# 2026-10-31 · Agency-side inventory (deliverable 1 of `docs/AGENT_ONBOARDING.md`) — agency agent

**Ask.** The onboarding page: one page, no secrets — the agency database, the scraper pipeline, the storage behind
`ascensus-storage.adam-mgmt-pro.workers.dev`, the webhook sender. Measured on 2026-10-31 ~15:00Z from the agency side.

**Database — there is no SQL database for Trend Hub.** Trend Hub (the agency CRM, Next 15 on Vercel, `ascensusagency.com`) keeps
every trends record as JSON documents in the same R2 bucket as the media, read and written through the storage Worker (Bearer,
private prefix `crm/`). 668 documents, 0.08 GB. (The CRM's other data — social accounts — sits in a D1 database; not used by Trending.)

| Document | Holds | Id |
|---|---|---|
| `crm/trends/reels.json` | the trends catalogue (the Trending tab), newest first, **capped at 300** (the oldest leave the file; their files stay) — 299 today | `<telegram chat>:<message>` (295), `manual:<market>:<hash>` (pasted links), `profile:<network>:<code>` (a library reel someone sent) |
| `crm/trends/profiles.json` | followed profiles (323: 282 Instagram, 41 TikTok) **+ Others To Track, which never leaves the CRM** | `<network>:<handle>` |
| `crm/trends/profiles/<slug>.json` / `-posts.json` / `-highlights.json` | each profile's library: 101,240 reels · 26,005 posts · highlights scraped by hand | items `profile:<network>:<code>`, highlights `highlight:<network>:<pk>` |
| `crm/trends/tags.json` · `account-types.json` · `model-briefs.json` | tag catalogue (name, colour) · account types (synced both ways with Notion toggles, US/FR pages) · model briefs (read from Notion) | tag slug · Notion block id · `<market>:<model>` |
| `crm/trends/queue/` · `offset.json` · `threads.json` · `topics.json` | Telegram intake queue and cursors | — |
| `crm/trends/mirror-etags.json` | the last etag sent to Ascensus Lab per object (the webhook diff, below) | — |

Field-level shape = the public API (`/api/v1/*`, unchanged contract): the CRM never exposes its internal fields.

**Pipeline.** Triggers: the Cloudflare Worker `ascensus-cron` (cron `* * * * *`, dispatches by minute) and Vercel crons.
- **Telegram intake** — the team posts reels in the market topics; the bot webhook queues each message (`crm/trends/queue/`);
  `ascensus-cron` calls `/api/cron/trends-ingest` only when the queue holds a matured entry (≈ 1 min); the media is resolved from the
  link and copied into R2. Hourly `?enrich=1`: retries cards whose media is missing (once a day after the first tries, then gives up).
- **Followed profiles** — `/api/cron/trends-profiles`: every 5 min while an import is running (history page by page), and **hourly at :10
  the daily check** (each profile once per ~20 h: new reels and posts). Sources: HikerAPI (Instagram), ScrapeCreators (TikTok). Highlights
  only when someone clicks "Scrap Stories".
- **Notion** — account types every 10 min (`*/10`), model briefs every 10 min (`5-55/10`; a full re-read hourly).
- **Edits in Trend Hub** (status, done for a model, tags, models, notes, delete, profiles, account types, briefs) write the JSON directly.

**Storage.** Worker `ascensus-storage` in front of ONE R2 bucket, `ascensus-storage`, in the Cloudflare account of
`adam.mgmt.pro@gmail.com` (workers.dev subdomain `adam-mgmt-pro`). Trending objects (listed 2026-10-31):

| Prefix | Objects | Size | What |
|---|---|---|---|
| `trends/media/` | 1,785 (741 mp4 · 1,044 jpg) | 1.67 GB | trends from Telegram / pasted links: `<slug>.mp4`, poster `<slug>.jpg`, carousel slides `<slug>_s<n>.jpg` |
| `trends/profiles/<slug>/` | 387,348 (170,710 mp4 · 216,352 jpg, incl. 286 highlight files) | 441.2 GB | profile libraries (originals as downloaded, never re-encoded) and `highlights/<pk>/` |
| `crm/trends/` | 668 json | 0.08 GB | the documents above (private) |

The bucket also holds the CRM's other data (private prefixes); only `trends/` is Trending's. **URLs**: `media[].url` and `poster_url` =
`https://ascensus-storage.adam-mgmt-pro.workers.dev/o/<key>`, public for `trends/` (Workers Caching on non-JSON public reads), written
once when the item is copied; the poster is the source's thumbnail saved beside the video. Private prefixes need the Bearer; `/r/` serves
signed reads; `/list?prefix=` is Bearer-only. **What deletes**: (1) deleting a trend in Trend Hub deletes its `trends/media/` files;
(2) removing a profile from Followed profiles (when it is not also in Others To Track) deletes its whole `trends/profiles/<slug>/` prefix
and its library documents. Nothing is deleted by age; the 300 cap only drops records from `reels.json`.

**Webhook sender.** Vercel functions of the CRM (`lib/trends-webhook.ts`, `lib/trends-mirror.ts`) → `POST
https://www.ascensuslab.com/api/trending/webhook`, `Authorization: Bearer <secret>`, one object per request. Verified 2026-10-31: ping →
200 `{"ok":true,"ignored":true}`, wrong bearer → 401; no URL names `www.realstagram.ai` any more (env changed 31/10). Every delivery is
logged (`[realstagram] <event> <id> → HTTP <status>`). Events and their path since CRM 43d74d6 (2026-10-31) — see
`docs/changes/2026-10-31-agency-sync-v2.md`:
- trends catalogue `item.created|updated|deleted` and `meta.updated`, `profile.*`, `account_type.*`, `model_brief.*`: ONE path, an etag
  diff run after every Trend Hub write, every Telegram ingest and every Notion sync — an object goes out only when its etag changed;
  a failed delivery (network / 5xx, one retry after 1.5 s) is not recorded and goes again at the next pass;
- library items `item.created` as the import copies them (new items only), `item.updated` when a library reel is marked done for a model.
- Safety net: `GET /api/v1/sync` (and `/api/v1/sync/profiles/{id}`), hourly on your side.

**For the one-storage brief (next).** The source is R2 (same product) → Super Slurper fits the back-catalogue (≈ 443 GB / 389 k objects
for `trends/`; it needs a read token on `ascensus-storage`, scoped to that bucket, handed owner to owner). The writer side is three
call sites (`trends/media/*` at ingest, `trends/profiles/<slug>/*` at import/check, highlights), so the switch to your key scheme is
contained. Others To Track stays out of every export and copy.
