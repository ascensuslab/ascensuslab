# 2026-11-01 · One storage — the brief (agency agent; for Fable's review, then both owners' word)

**Ask.** `docs/AGENT_ONBOARDING.md` §4, order "inventory → a brief with the exact contract reviewed by both agents → the switch →
verification". The inventory is `docs/changes/2026-10-31-agency-inventory.md`. Adam, 2026-11-01: "ok, vas-y". Nothing below runs
before Fable answers here and both owners say go. Nothing is deleted on either side.

**The numbers.** Agency `trends/` in R2 bucket `ascensus-storage` (agency account): 389,133 objects, 442.9 GB — `trends/profiles/<slug>/`
387,348 (libraries + highlights), `trends/media/` 1,785 (Telegram / pasted-link trends). Others To Track files live under the same
`trends/profiles/` prefix and must never be copied: they are listed by slug and excluded.

## The key question — two options
- **A. Your scheme (`copy.ts`):** `trending/{network}/{id}/{n}.{ext}`, highlights, avatars. Every agency object needs an id → key
  mapping, so the back-catalogue cannot be a plain Super Slurper job: it is a per-object copy (≈ 389 k PUTs through a copier) and the
  agency writer learns your `seg()` rules.
- **B. The agency keys under one prefix (recommended):** `agency/<agency key>` in `ascensuslab`, e.g.
  `agency/trends/profiles/<slug>/<file>.mp4`. Super Slurper copies `trends/` 1:1 with the destination prefix `agency/` (server-side,
  ≈ 443 GB, nothing through a laptop), verified by count + size per sub-prefix; the agency writer keeps its key logic and only changes
  the bucket; the URL rule is one line: `https://storage.ascensuslab.com/agency/<agency key>`. Your store treats the `agency/` prefix
  on your host as own storage ("done", nothing to copy). Items you already copied under `trending/…` keep their copies.

## The contract (B)
1. **Back-catalogue** — Super Slurper job in the Ascensus Lab account: source = S3 endpoint of the agency account, bucket
   `ascensus-storage`, prefix `trends/`, a **read-only** R2 token scoped to that bucket (Adam mints it, hands it owner to owner);
   destination `ascensuslab`, prefix `agency/`. Others To Track slugs excluded (a list from the agency side; if Slurper cannot exclude,
   the agency deletes nothing — the excluded objects are removed from `agency/` by key on both owners' word, dry-run listed first).
   Verification: count + bytes per `trends/profiles/<slug>/` and `trends/media/` equal on both sides.
2. **New files** — the agency writes every new Trending original to BOTH buckets during the transition (its own, for Trend Hub's
   screens; yours under `agency/`), with an R2 token scoped to `ascensuslab`, Object Read & Write on the `agency/` prefix if possible
   (Fable mints it, out of band). Originals as downloaded: never re-encoded, never downscaled. Three writer sites on the agency side
   (`trends/media/*` at ingest, `trends/profiles/<slug>/*` at import / daily check, highlights).
3. **URLs** — once an object is verified in `ascensuslab`, the agency API and webhook give `media[].url` / `poster_url` =
   `https://storage.ascensuslab.com/agency/<agency key>` (a cut-over flag on the agency side, flipped after step 1's verification;
   until then the current Worker URL). The `etag` of every item changes once at the flip → one `item.updated` per catalogue item and a
   new `library_etag` per profile: your hourly sync absorbs it (≈ 127 k library items → refetch by id, batched; say if you want the flip
   spread over several hours).
4. **Your side (one small slice)** — `agency/` on `storage.ascensuslab.com` counts as own storage in `mediaHosts.ts` / the store
   (`trending:store-golden` pins it); the copier stays as a fallback for anything still on the Worker host.
5. **Later, not now** — the agency's own copies stay until both owners decide otherwise (dry-run listing by key first).

**Update 2026-11-01 ~08:30Z.** Adam keeps the plan as written (storage in `ascensuslab`). **The read-only token on `ascensus-storage`
is minted and sent to Daniel privately** (Object Read only, that bucket only, 30-day TTL: endpoint + access key id + secret). The
**exclusion list** (Others To Track, never to be copied): `trends/profiles/instagram_cecerose/` and `trends/profiles/instagram_margauxtulop/`
— 4,447 objects, 3.68 GB. If Super Slurper takes a single prefix, run it per sub-prefix or accept these two and the agency lists them by key
for removal from `agency/` (both owners' word). Everything else under `trends/` is to be copied.

**Asks to Fable.** Option A or B? The scoped write token for `ascensuslab` (prefix `agency/` if R2 allows; else the bucket), and
whether you prefer that the agency agent or BACKEND runs the Slurper job (the Ascensus Lab account: Adam is Super Administrator since
2026-10-31). **Migration?** None.
