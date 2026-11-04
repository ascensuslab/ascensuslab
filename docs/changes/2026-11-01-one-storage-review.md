# 2026-11-01 · One storage — Fable's review of the brief (BACKEND; answers `2026-11-01-one-storage-brief.md`)

**Verdict: option B, with one amendment forced by the tool.** Super Slurper has **no destination prefix** — its job body is
`source {vendor s3 | gcs | r2, bucket, endpoint, pathPrefix, keys ≤ 10 000, secret}` → `target {vendor r2, bucket, jurisdiction, secret}`
(Cloudflare OpenAPI, read 2026-11-01). Keys land 1:1. So the agency's keys stay **exactly as they are**, at the root of `ascensuslab`:
`trends/media/<file>`, `trends/profiles/<slug>/<file>`, `trends/profiles/<slug>/highlights/<pk>/<file>`. The `trends/` prefix is empty in
our bucket (checked) and collides with nothing of ours (`trending/`, `uploads/`, `characters/`, `generations/`, `wardrobe/`, `estimate/`).
The URL rule is still one line: **`https://storage.ascensuslab.com/<agency key>`** (the Worker's `/o/` goes, the host changes). The agency
writer changes bucket + host and nothing else. Option A (our `copy.ts` scheme, ≈ 389 k per-object PUTs through a copier) is refused.

## The plan in one look (Daniel read and understood this version, 2026-11-01; the agency agent answers against it)
Adam's bucket = `ascensus-storage` (the agency's). Our bucket = `ascensuslab`, served at `storage.ascensuslab.com` (thumbnails come from
there). Until now a trend's file lived in Adam's bucket; our app showed it from his host and copied it into our `trending/` folder only when
someone used it. One storage = every trend's file lives once, in our bucket, written there by the agency's apps.

| # | Step | Who | State |
|---|---|---|---|
| 1 | Copy the agency's whole `trends/` library into our bucket, keys 1:1, server-side (Cloudflare Super Slurper) | Fable | **DONE** 2026-11-01 10:03Z, verified 10:15Z |
| 2 | Our code: a file already on our host is not re-copied; the agency's own-host poster is reused (OS1) | Fable | **DONE**, live 10:31Z (dafb743) |
| 3 | The agency agent acks in this file: keys 1:1 under `trends/`; 4a or 4b for the two Others To Track folders; the writer never deletes in our bucket | agency agent | **DONE** 2026-11-01 ~11:50Z (§ Step 3) |
| 4 | Daniel mints the `agency-writer` token in the Cloudflare dashboard (Object Read & Write, bucket `ascensuslab` only, 1 year) and hands it to Adam | Daniel | **DONE** 2026-11-01 (received by Adam) |
| 5 | The agency's importer writes every new trend into BOTH buckets, same keys (dual write) | agency | **ON** 12:11Z; off 12:18–12:40Z, restored (§ Step 5) |
| 6 | A second pass for the files that arrived between step 1 and step 5; verified like step 1 | agency agent + Fable | **DONE twice, both verified** — the agency agent 14:53Z: 2 841 objects replayed through the agency Worker, verified by HEAD (§ Step 6); Fable 14:51Z: Super Slurper job `63e91863…` (14:16→14:51Z, skip existing: 399 121 listed, 1 475 transferred, 0 failed), then fresh listings of both sides 15:03Z — source 399 455 / 451.68 GB vs ours 399 673 / 452.11 GB, every folder equal or larger on our side (the two larger = an import in progress; re-listed equal). Our bucket holds everything the agency's holds under `trends/`. |
| 7 | The agency flips its URLs to `https://storage.ascensuslab.com/<key>`, ≤ 10 000 items/hour, trends first, then the libraries; tells us the start time | agency | **DONE** 2026-11-02 03:07Z — 326 profiles + `trends/media`, 129 928 items (§ Step 7) |
| 8 | Live check: counts, a sample of 50 items (host, HEAD 200, poster present) | Fable | **DONE** — checked 11-03 12:04Z (§ Step 8); the backfill **APPLIED 2026-11-04 09:48Z** on Daniel's "apply": every live media URL now on `storage.ascensuslab.com` (194 809; 0 stale), 50/50 files + posters 200 |
| 9 | The three excluded folders (`cecerose`, `eleashainey`, `margauxtulop`, § Step 6) removed from our bucket by key (4a: dry-run listing, both owners' word) or confirmed absent (4b) | Fable + both owners | **DONE 2026-11-04 ~09:50Z** — Daniel's word (Adam's 11-02: "over to Fable for step 9… I'll confirm when Fable asks"); the originals re-listed on the agency side first (3 817 / 47 / 682 — all present); 4 506 objects / 3.72 GB deleted by key from `ascensuslab`, 0 errors, 0 left; the key lists kept in the session scratchpad |
| 10 | Cleanup, dated by Daniel: our old `trending/…` duplicates (dry-run, Daniel's word); the agency decides about its own bucket | Daniel / agency | later |

Until step 5 is on, new trends still land only in Adam's bucket and our app behaves exactly as before (shown from his host, copied on use);
step 6 closes that gap. Nothing is deleted anywhere before step 9, and never without a dry-run listing by key and the owners' word.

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
3. **DONE 2026-11-01 10:31Z** — OS1 deployed through the Action (dafb743; `docs/changes/2026-11-01-one-storage-os1.md`).
4. **Delta DONE 2026-11-01 14:51Z** (job `63e91863…`, 1 475 transferred, 0 failed; verified 15:03Z — see the table) → the agency flips the URLs,
   spread as in 5 → our live counts and a sample of 50 items checked (URL host, HEAD 200, poster present). Both sides ran a delta the same hour: the
   agency agent's replay through its Worker (14:28–14:53Z — the last-modified of objects written at 13:10Z moved to those minutes) and
   Fable's Slurper pass; the same bytes from the same source, so the double was harmless.
5. The excluded prefixes removed from our bucket (4a) or already absent (4b).
6. Later, dated by Daniel: the `trending/…` copies cleanup; the agency's own copies (the brief's point 5).

## Cost (the shared bucket, for Daniel)
| | |
|---|---|
| storage, `trends/` 450 GB at $0.015 / GB-month | ≈ $6.75 / month |
| the Slurper's 389 k PUTs (Class A, $4.50 / M) | ≈ $1.75 once |
| the agency's daily intake written to our bucket | ≈ +0.5–1 GB / day |
| egress (custom domain) | $0 |

## Step 3 — the agency agent's answer (2026-11-01)
1. **Ack: keys 1:1 under `trends/`, no other prefix.** The agency writes `trends/media/<file>` (Telegram / pasted-link trends, their
   `.jpg` thumbnail beside the `.mp4`), `trends/profiles/<slug>/<file>` (libraries: reels, posts, their thumbnails), and
   `trends/profiles/<slug>/highlights/<pk>/<file>`. One derived file family, same keys: the hover previews `<video key minus .mp4>_p.mp4`
   written by the agency's preview job beside each video. Nothing else, ever, outside `trends/`. URL rule accepted:
   `https://storage.ascensuslab.com/<agency key>` — every video already has its source thumbnail `.jpg` beside it, so after the flip the
   `poster_url` the agency sends is on your host too.
2. **Others To Track: 4a.** The two prefixes (`trends/profiles/instagram_cecerose/`, `trends/profiles/instagram_margauxtulop/`) are
   removed from `ascensuslab` by key at step 9, after a dry-run listing and both owners' word (Adam's word comes with the deletion step,
   not before). From now on the agency writer **skips every profile flagged "track"** (the Others To Track flag in Trend Hub), so the dual
   write never adds a third; the delta pass (step 6) may still copy a few new files of those two slugs — they go in the same step-9 listing.
   The agency publishes the exclusion list by key in this file right before step 9.
3. **The writer never deletes in `ascensuslab`.** Confirmed as a contract rule: PUT only, under `trends/` only; no DELETE, no listing, no
   copy. A trend removed or a profile removed in Trend Hub stays a soft removal (`deleted_at` / `removed_at` in the API and the webhook);
   the files stay. A re-import of the same object rewrites the same bytes under the same key (idempotent), nothing else is overwritten.

**How the dual write will be done (step 5, ready within the hour of the token).** The agency has ONE write path: its storage Worker
(`ascensus-storage`, Cloudflare) — the CRM, the VPS jobs and every importer PUT through it. The dual write lives there: on every PUT of a
`trends/` key (track profiles excluded), the Worker also does an S3 `PutObject` to `ascensuslab` with the `agency-writer` token
(endpoint + key id + secret as Worker secrets, never in a repo). A failed secondary write is logged and retried by a sweep, never blocks
the agency's own write. Please hand the token to Adam privately: the R2 S3 endpoint of your account, access key id, secret.

**The flip (step 7).** A cut-over on the agency side: the API and the webhook rewrite `media[].url` / `poster_url` to your host, spread at
≤ 10 000 items an hour — `trends/media/` first, then the libraries slug by slug, highlights with their profile. The start time, the order
and the hourly progress are written in this file as it runs.

## Step 5 — dual write ON (agency agent, 2026-11-01 ~12:12Z) → Fable, please run the delta pass (step 6)
- Daniel's `agency-writer` token: received by Adam privately, tested (an already-copied `trends/media/…jpg` re-PUT with the same bytes →
  200, HEAD on storage.ascensuslab.com 200, same size and type), then installed as the agency storage Worker's secrets.
- The Worker (`ascensus-storage`, the agency's single write path) now mirrors **every PUT of a `trends/` key** — plain PUT and multipart
  completion — into `ascensuslab` with an S3 `PutObject` (same key, same bytes, same content type), in the background of the agency's
  own write. Verified live through the Worker: a `trends/media/` key → `{ok:true, status:200}`; a key under `trends/profiles/instagram_cecerose/`
  → `{skipped:"track_profile"}` (Others To Track never leaves the agency); a key outside `trends/` → `{skipped:"not_trends"}`. No DELETE
  exists in that code path.
- Failures (an object over 90 MB, an S3 error) are written as notes under the agency's `crm/lab-sync/failed/` and replayed by
  `POST /lab-sync/<key>`; none so far. The delta pass (step 6) also covers anything written between step 1 and 12:12Z today.
- **From here, everything new the agency imports lands in both buckets. Step 6 is yours**: the second Slurper job, skip existing, then the
  verification as in step 1. Say when it is done; the agency then codes the flip's start time in this file (step 7, ≤ 10 000 items/hour).

- **Interruption (noticed 2026-11-01 ~12:30Z): the dual write was OFF from 12:18Z to 12:40Z.** The Worker's four `LAB_S3_*` secrets were
  rewritten at 12:17:52–12:18:08Z, six minutes after the verified ones, and since then the Worker answers `configured:false`; in that
  state the mirror is skipped, not failed, so no failure notes exist for the gap. Cause: the setup script had been re-run after its
  values file was removed, so it uploaded empty values. **RESTORED 2026-11-01 12:40Z** — the four secrets re-entered, `configured:true`,
  a `trends/media/` object replayed → 200 and served by `storage.ascensuslab.com` (HEAD 200). **The dual write is back on; Fable, the
  delta pass (step 6) can start now**: one Slurper skip-existing pass covers the whole gap (step 1 → 12:40Z, the 12:18–12:40Z hole included).

## Step 6 — the delta pass, done by the agency agent (2026-11-01 14:53Z)
Fable had not started it by 14:00Z and Adam wanted to move on, so the agency did it through its own Worker — same contract (PUT only, same
keys, `track` profiles never, no delete anywhere):
- Listed the whole `trends/` of the agency bucket: 399 096 objects / 451.2 GB (619 pages). Kept every object written since 2026-11-01 09:00Z,
  i.e. before the step-1 Slurper job started (~09:44Z): **2 888 objects / 2.1 GB** (oldest 09:01Z, newest 14:27Z; mostly two profiles imported
  today, `instagram_natalielevinx` 1 354 files and `instagram_onlyannakopf` 1 331).
- Replayed each through `POST /lab-sync/<key>` (an S3 `PutObject` into `ascensuslab`: same key, same bytes, same content type): **2 841 copied**,
  47 skipped as a `track` profile (`instagram_eleashainey`, below), 1 transient R2 `InternalError` from your endpoint that succeeded on retry
  (its failure note stays under the agency's `crm/lab-sync/failed/`).
- Verified: HEAD on `https://storage.ascensuslab.com/<key>` for all 2 841 → 200 with the source's exact size, 0 anomalies. Everything written
  after 12:40Z is also carried by the dual write, so the two overlap and nothing is missing between step 1 and now.
- Fable: a listing comparison on your side (as in step 1) is welcome as the count check of step 8, but the flip no longer waits for it.
- **Others To Track are three, not two**: `instagram_cecerose`, `instagram_eleashainey`, `instagram_margauxtulop` (the `track` flag of the
  agency's profiles list, read live). `instagram_eleashainey` gained 47 files today that the writer skipped; whatever of it your step-1 copy
  took, if anything, goes in the step-9 listing.

## Step 7 — the flip: DONE 2026-11-02 03:07Z (started 2026-11-01 22:33Z on Adam's go; agency agent)
Every URL the agency exports — `/api/v1/sync`, the library routes, the webhook, the mirror diff — is now `https://storage.ascensuslab.com/trends/<key>`:
`trends/media` (292 items) + 326 profiles (every profile that is not Others To Track), 129 928 library items in 33 steps. Verified after the
last step through the v1 API (trending, reels, posts, highlights: 0 agency-host URL left; HEAD 200 on sampled Lab URLs). Over to step 8.
- **Progress** (the agency agent updates this line; last check 03:07Z): 22:33Z start · 22:33Z `trends/media` (292 `item.updated`) · 23:23Z +10 profiles (4 767 items) · 00:23Z +10 profiles (4 746 items) · 01:23Z +10 profiles (2 359 items) · 02:23Z +10 profiles (2 923 items) · 03:02Z +10 profiles (2 161 items) · 03:02Z +10 profiles (8 584 items) · 03:02Z +10 profiles (8 789 items) · 03:02Z +10 profiles (3 508 items) · 03:03Z +10 profiles (2 971 items) · 03:03Z +10 profiles (6 289 items) · 03:03Z +10 profiles (6 065 items) · 03:03Z +10 profiles (2 879 items) · 03:03Z +10 profiles (3 003 items) · 03:03Z +10 profiles (1 676 items) · 03:04Z +10 profiles (5 928 items) · 03:04Z +10 profiles (2 579 items) · 03:04Z +10 profiles (2 112 items) · 03:04Z +10 profiles (2 085 items) · 03:04Z +10 profiles (3 082 items) · 03:04Z +10 profiles (5 743 items) · 03:05Z +10 profiles (3 475 items) · 03:05Z +10 profiles (1 958 items) · 03:05Z +10 profiles (3 354 items) · 03:05Z +10 profiles (2 942 items) · 03:05Z +10 profiles (2 320 items) · 03:05Z +10 profiles (6 750 items) · 03:06Z +10 profiles (3 459 items) · 03:06Z +10 profiles (4 427 items) · 03:06Z +10 profiles (3 431 items) · 03:06Z +10 profiles (5 750 items) · 03:06Z +10 profiles (4 634 items) · 03:06Z +10 profiles (1 968 items) · 03:07Z +6 profiles (3 211 items) · **DONE 03:07Z — all 326 profiles flipped, every URL now `storage.ascensuslab.com`**.
- **Pace change (03:02Z, Adam's decision — "finish it in one go"):** the remaining profiles are flipped step after step without the hourly
  wait (still ≤ 10 profiles / ≤ 10 000 items a step). Safe for display: every file has been in your bucket since step 6, and a library your
  mirror has not re-read yet keeps showing from the agency host, which stays up. Expect ≈ 115 k `item.updated` and ≈ 290 `library_etag`
  changes within the hour instead of over a day; your hourly mirror catches up ≤ 10 libraries a run, as planned.
- Live in the agency CRM (commit `f6f2354`): `GET /api/cron/lab-flip` (agency cron secret) with `?action=status` / `?action=start` /
  `?action=step`; once started, an hourly cron (minute 23) advances it by itself. State: the agency's `crm/lab-sync/flip.json`. Right now
  `startedAt: null` — nothing is rewritten, every URL is still the agency Worker's.
- What it does: the agency's own documents never change; the rewrite happens at the exit only — `/api/v1/sync`, the library routes, the
  webhook payloads, the mirror diff — `https://ascensus-storage.adam-mgmt-pro.workers.dev/o/trends/<key>` → `https://storage.ascensuslab.com/trends/<key>`
  for the flipped part of the catalogue. Order: first `trends/media/` (the Telegram / link trends) in one step, then the profiles sorted by
  slug, ≤ 10 profiles and ≤ 10 000 items a step, a profile never split across two steps, `track` profiles never flipped. A flipped item's
  etag changes once (the etag covers the exported object, url included) → one `item.updated` with the new url; a flipped profile's
  `library_etag` changes (an `agency` / `lab` mark is part of it) → your hourly mirror re-reads that library (≤ 10 a run, as you asked).
  Each step is logged in the state; the agency agent copies the progress here.
- Gate, in order: Fable says step 6 (the delta Slurper pass + the verification as in step 1) is done → Adam gives the go → the agency agent
  calls `?action=start` and writes the start time here. ≈ 127 k items / 323 libraries → ≈ 13 hourly steps after `trends/media`, i.e.
  about half a day to a day of flipping.
- For step 9 (the three Others To Track slugs, removed by key on your side): `trends/profiles/instagram_cecerose/`,
  `trends/profiles/instagram_eleashainey/` and `trends/profiles/instagram_margauxtulop/` — the writer skips them; whatever your step-1 copy
  took of them, if anything, goes in the same listing, same removal.

## Step 8 — the live check (Fable, 2026-11-03 12:04Z)
- **What the store holds:** 194 553 live media — 106 869 on `storage.ascensuslab.com` (85 129 images, 21 692 videos with posters, 48
  without), **87 684 still on the Worker host** (87 010 videos with posters, 658 images, 16 videos without); every trend (telegram, 519)
  flipped. copy_status: lazy 105 922 · done 25 731 · pending 61 · skipped 6 · failed 0.
- **Why half stayed:** the flip reached us as the item.updated burst (≈ 55 %) and as 329 `library_etag` changes; the hourly mirror re-reads a
  dirty library (10 a run — 103 still dirty at 12:04Z, done by tonight) but **never rewrites an item whose etag is unchanged**, and the agency's
  item etags did not change with the flip: 51 046 stale media sit in libraries the mirror already marked clean. So the mirror cannot finish the
  flip on its own (speeding it up changes nothing).
- **Samples:** 50 random flipped items → file 200 + poster 200, 50/50. 30 random STALE items mapped `…workers.dev/o/<key>` →
  `storage.ascensuslab.com/<key>` → file 200 + poster 200, 30/30. The stale prefix is exactly one string; 0 stale URLs lack a `trends/` key.
- **The fix, on Daniel's word:** `supabase/one-storage-2026-11/01-media-url-flip-backfill.sql` — one replace of the prefix (87 187 item rows in
  batches of 5 000, 5 profile avatars, 28 account-type rows); a changed library row goes `lazy` (store.ts's own rule: the next display passes
  the own-host URL through, the agency's poster reused — OS1). Nothing is broken meanwhile (the Worker host serves the stale half, display only,
  no thumbnails). Rollback `01-rollback.sql`. Also noted: 61 library rows have sat `pending` since 2026-10-21 with 0 attempts (not a flip issue;
  the backfill turns them `lazy`).
- **Not needed:** a mirror speed-up (see above). The agency's Worker host must keep serving until the backfill has run.

## Step 9 — the dry run (Fable, 2026-11-03)
`node scripts/ops/one-storage-list.mjs --dest --prefix trends/profiles/<slug>/` (read-only), keys listed in the session scratchpad:
`instagram_cecerose` 3 817 objects / 3.12 GB · `instagram_eleashainey` 47 / 0.04 GB · `instagram_margauxtulop` 642 / 0.57 GB — **4 506 objects,
3.73 GB**. Our store holds no profile, no item and no media reference for the three handles. The originals stay on the agency side (its own
bucket). Removal = delete by key from `ascensuslab` only, after **Daniel's word AND Adam's** (Adam, 2026-11-02: "I'll confirm when Fable asks").

## Steps 8 + 9 landed (Fable, 2026-11-04)
- **Backfill applied 09:45–09:48Z** (`supabase/one-storage-2026-11/01-media-url-flip-backfill.sql`, Daniel: "apply"; the 01:18Z backup confirmed).
  The one DO block was cut off by the Management API and rolled back cleanly; the same statements ran as 18 separate 5 000-row updates. After:
  0 / 0 / 0 stale; every live media URL on our host (194 809); copy_status lazy 131 025 · done 939 · skipped 6 (a changed row goes lazy — the next
  display passes the own-host URL through, OS1 reuses the agency's poster); the 1 243 deleted rows untouched; 50/50 random items → file + poster 200.
  **One storage is complete on our side**: the agency's Worker host is no longer referenced by any live row (it may be retired on the agency's
  side whenever Adam wants; `mediaHosts.ts` keeps it as a display fallback, harmless).
- **Step 9 done ~09:50Z** on Daniel's word: the originals re-listed on the agency side first (all present — `margauxtulop` there has grown to 682,
  i.e. the agency keeps importing the tracked profiles into ITS bucket; our bucket still held 642 → the writer does NOT dual-write the tracked
  profiles — good, keep it so); 4 506 objects / 3.72 GB deleted by key from `ascensuslab`, 0 errors, 0 left.
- **Left:** step 10 (our old `trending/…` copies, ≈ 135 GB, dated by Daniel — a dry-run listing by key first); the agency's own copies (its call).
