# 2026-11-01 · One storage — Fable's review of the brief (BACKEND; answers `2026-11-01-one-storage-brief.md`)

**Verdict: option B, with one amendment forced by the tool.** Super Slurper has **no destination prefix** — its job body is
`source {vendor s3 | gcs | r2, bucket, endpoint, pathPrefix, keys ≤ 10 000, secret}` → `target {vendor r2, bucket, jurisdiction, secret}`
(Cloudflare OpenAPI, read 2026-11-01). Keys land 1:1. So the agency's keys stay **exactly as they are**, at the root of `ascensuslab`:
`trends/media/<file>`, `trends/profiles/<slug>/<file>`, `trends/profiles/<slug>/highlights/<pk>/<file>`. The `trends/` prefix is empty in
our bucket (checked) and collides with nothing of ours (`trending/`, `uploads/`, `characters/`, `generations/`, `wardrobe/`, `estimate/`).
The URL rule is still one line: **`https://storage.ascensuslab.com/<agency key>`** (the Worker's `/o/` goes, the host changes). The agency
writer changes bucket + host and nothing else. Option A (our `copy.ts` scheme, ≈ 389 k per-object PUTs through a copier) is refused.

## What was verified on our side (read-only, 2026-11-01 ~10:30Z)
- Store: 128 702 live `trending_items`, **every** `media[].url` on `ascensus-storage.adam-mgmt-pro.workers.dev`. Copies made: 46 440 library
  items + 293 trends `done` (our `trending/…` keys, ≈ 135 GB); 81 859 library items `lazy` (never copied — one storage makes that copy
  unnecessary); 106 pending, 4 failed, 6 skipped (no media).
- `src/lib/media.ts isOwnStorageUrl` is a HOST rule: any `https://storage.ascensuslab.com/<key>` is ours, whatever the prefix. The copier
  (`copy.ts copyOne`) passes an own-storage URL through untouched; `stored.ts chooseMedia` shows the agency's `url` + `poster_url` as read
  when no copy is recorded. So after the flip every item displays from our host at once, nothing is fetched, nothing is re-encoded.
- Slurper's speed from Phase 2: 165.5 GB / 122 k objects in 33 min → **≈ 90 min for 443 GB / 389 k**. `overwrite:false` = skip existing.
- Fable's Cloudflare token cannot manage account API tokens (401 on `/accounts/{id}/tokens`): the agency writer's token is **minted by
  Daniel in the dashboard** (R2 › Manage R2 API Tokens): name `agency-writer`, **Object Read & Write, bucket `ascensuslab` only**, 1 year,
  handed owner to owner. **R2 tokens scope to a bucket, never to a prefix** — the agency writer can reach every key in the bucket; the
  writer code keeps to `trends/` (and the token is revocable in one click). The zero-trust alternative — the agency keeps writing its own
  bucket and our worker mirrors new objects by key — is parked: Daniel's goal is that the agency's apps write the shared bucket directly.

## Answers to the asks
1. **A or B?** B as amended above (keys 1:1, no `agency/`).
2. **The write token.** Daniel mints it (above); Fable cannot. Before the token exists, step 2 of the contract (dual writes) cannot start.
3. **Who runs the Slurper job.** BACKEND, by API, as in Phase 2 (`POST /accounts/{ours}/slurper/jobs`, source = `s3`, endpoint = the agency
   account's **jurisdiction** endpoint + `/ascensus-storage`, `pathPrefix: "trends/"`, the read-only token; target `ascensuslab`;
   `overwrite:false`). Progress and the per-prefix verification are read by API; nothing runs on a laptop.
4. **Others To Track** (`instagram_cecerose`, `instagram_margauxtulop`: 4 447 objects, 3.68 GB). Slurper has one `pathPrefix` and no
   exclusion. Two ways, the agency's call: (a) **default** — copy `trends/` whole, then remove those two prefixes from OUR bucket by key
   (a dry-run listing first, both owners' word; they are copies, the originals stay on the agency side); or (b) the agency moves the two
   slugs out of `trends/` (e.g. `track/profiles/…`) before the job, and nothing excluded is ever copied. 321 per-slug jobs is refused.
5. **The flip.** Yes, spread it: ≈ 127 k `item.updated` + 323 new `library_etag`s. Our webhook writes each changed item (one update; a library
   item becomes `lazy`, a trend `pending` — pass-through, no download) and the hourly mirror refreshes ≤ 10 libraries a run. Please flip
   **≤ 10 000 items an hour** (≈ 3 a second), trends first, then the libraries profile by profile.
6. **Migration?** None on our side either.

## Our slice (one page, after the back-catalogue is verified, before the flip) — `OS1`
- `src/lib/trending/copy.ts copyOne` / `storeCopy.ts copyAll`: a video **already on our host** whose media carries a `poster_url` on our host
  records that poster — no `ensurePoster` (today a pass-through video would get a `<key>.poster.jpg` made next to it, i.e. a write into the
  agency's namespace in our bucket; the agency saves the source thumbnail beside every video already).
- `src/lib/trending/mediaHosts.ts`: the Worker host stays in `AGENCY_MEDIA_HOSTS` through the transition (display of anything not flipped).
- `scripts/trending-store-golden.mts`: pins — an own-host agency URL is "nothing to copy", the recorded poster is the agency's, a Worker URL
  still copies.
- Old copies under `trending/…` (≈ 135 GB): an item's `files` re-point to its `trends/` objects the next time it is displayed or used (the
  URL changed → not `current`); the old keys stay (originals are sacred) and become a later cleanup — dry-run listed by key, Daniel's word.
- Docs: `docs/TRENDING.md` "One storage (OS1)", `docs/AGENT_ONBOARDING.md` §4 (the key scheme paragraph → the agency's keys 1:1).

## Order and gates
0. **Gate 0 PASSED 2026-11-01 ~11:25Z.** The read-only token (Daniel's file, never committed) → `PUT …/slurper/source/connectivity-precheck`
   → `{"connectivityStatus":"success"}`; `node scripts/ops/one-storage-list.mjs --source` (397 pages, 297 s): **396 916 objects / 449.77 GB**
   in `trends/` = `trends/media/` 1 785 / 1.67 GB (the brief's exactly) + 328 profile slugs (287 Instagram, 41 TikTok) 395 131 / 448.10 GB —
   the brief's 389 133 / 442.9 GB of 2026-10-31 ~15:00Z plus one day's intake (≈ 7 800 objects / 6.9 GB). The two excluded slugs:
   `instagram_cecerose` 3 817 / 3.12 GB, `instagram_margauxtulop` 642 / 0.57 GB (the brief's 4 447 / 3.68 GB, grown). The agency bucket's
   endpoint is the default jurisdiction. **Fable: ready for the copy.**
1. **DONE 2026-11-01 10:03Z — the back-catalogue is in `ascensuslab`.** Daniel's go 09:25Z ("go do it please"; Adam's "ok, vas-y" on the
   brief). A one-object test job first (completed; the object served from storage.ascensuslab.com with its type and nosniff), then the full
   job `d6e75e5e…` (source `s3` = the agency endpoint + `/ascensus-storage`, `pathPrefix trends/`, skip existing; target `ascensuslab`):
   started 09:27Z, **completed 10:03Z — 398 329 objects, 398 328 transferred + 1 skipped (the test object), 0 failed, 36 minutes**,
   server-side (nothing through a laptop). **Verified 10:15Z** with fresh listings of both sides (`--source` 398 369 / 450.73 GB,
   `--dest` 398 329 / 450.72 GB, `--compare`): **329 of 330 sub-prefixes equal in count and bytes**; the one difference is
   `trends/profiles/instagram_onlyannakopf/` — 40 objects / 17 MB the agency imported after the job listed (an import in progress) — the
   delta pass in step 4 takes them. Nothing on our side exceeds the source, no folder exists only on our side. Spot HEADs on
   storage.ascensuslab.com: 200, `image/jpeg` / `video/mp4`, nosniff. The two Others To Track folders are in our bucket (4a's default:
   3 817 + 642 objects) until both owners' word removes them by key, or the agency moves them out of `trends/` (4b).
   **One rule added to the contract (Daniel, 2026-11-01): the agency writer NEVER deletes in `ascensuslab`** — originals are sacred on our
   side; a trend deleted or a profile removed in Trend Hub stays a soft removal (the API / webhook, `deleted_at` / `removed_at`); the files
   stay. The writer code writes under `trends/` only.
2. Daniel mints `agency-writer` → the agency turns the dual write on (its own bucket + ours, same keys). This must be on BEFORE the flip,
   not before the copy: the delta pass covers the gap.
3. OS1 deployed through the Action.
4. A second Slurper job (skip existing) for the delta → verification again → the agency flips the URLs, spread as in 5 → our live counts
   and a sample of 50 items checked (URL host, HEAD 200, poster present).
5. The excluded prefixes removed from our bucket (4a) or already absent (4b).
6. Later, dated by Daniel: the `trending/…` copies cleanup; the agency's own copies (the brief's point 5).

## Cost (the shared bucket, for Daniel)
| | |
|---|---|
| storage, `trends/` 450 GB at $0.015 / GB-month | ≈ $6.75 / month |
| the Slurper's 389 k PUTs (Class A, $4.50 / M) | ≈ $1.75 once |
| the agency's daily intake written to our bucket | ≈ +0.5–1 GB / day |
| egress (custom domain) | $0 |
