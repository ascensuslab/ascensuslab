# 2026-12-05 · KP1 · Keep vanished content: nothing we collected leaves the gallery by itself

**Ask (Adam, owner).** Any content we collected — reel, carousel, story, highlight, post, profile — that disappears from
Instagram / TikTok (deleted, private, story expired, account gone) must NEVER disappear from our gallery automatically. Only an
explicit user deletion may hide it (in the CRM: deleting the Trend Hub card or removing the profile, which the CRM signals with
`item.deleted` / `profile.deleted`). The last known stats and media are kept.

**What hid things automatically before (all soft: `deleted_at` / `removed_at`, read as hidden by `stored.ts`).**
1. The hourly mirror: a trend the CRM's `/sync` stopped listing → `deleted_at` (and a library-linked one whose recheck answered 404).
2. The mirror's library refresh and the daily full walk: library items not seen → `deleted_at` (`deleteUnseenLibrary`); the full
   walk's unseen trends → `deleted_at`; highlights no longer listed → `removed_at`.
3. `planProfiles` / `writeProfiles` (mirror step c, walk step 2): a profile no longer listed → `removed_at` + cascade.
4. `planItem`: a newer version replaced the whole row — `media: []` set `media_count` 0 (hidden by `gt(media_count, 0)`), a
   null stat erased the number, a non-object raw became `{}`.

**Decision.**
- 1–3: **counted, never hidden.** `planTrends.unlisted` / `trends.unlisted_kept`, `planProfiles.unlisted` /
  `writeProfiles → { unlisted_kept }`, `countUnseenLibrary` (replaces `deleteUnseenLibrary`, read-only count),
  `upsertHighlights → unlisted`, the walk's `unseen_kept`. `seen_at` (already written on every sighting) is the "last seen"
  marker — no migration, no UI change. A library-linked unlisted trend is still rechecked by id (a library answer moves it
  back); a 404 now keeps it (it is rechecked again next hour, within the ≤ 8 per-id GETs, after the stragglers).
- `item.deleted` (`markDeleted`) and `profile.deleted` (`removeProfiles` cascade) are **unchanged — the only hides left.**
- `planItem` **merges** over the row it updates (`keepKnown`): `media: []` keeps the held `media`, `media_count` and
  `raw.media` (the copy status stands; the `unavailable_reason` is still recorded); `raw.stats` = `mergeStats(held, new)` (a
  null / missing number keeps the held one; no stats at all keeps them all); a body that is not an object leaves `raw` out of
  the patch. A highlight re-scraped with no media keeps its media.

**What the CRM sends (pathlight-landing, read only).**
- `item.deleted`: only from `lib/trends-mirror.ts pushMirrorDiff` (etag diff of `listTrendReels`). Since 2026-11-19 the
  catalogue has no cap; the only removal is `deleteTrendReel` = `DELETE /api/trends` (a user deleting the card). Before
  2026-11-19 the 300-reel cap also dropped old cards and the diff announced them as deleted. `notifyRealstagramDeleted` has no
  caller.
- `profile.deleted`: the same diff over `listProfiles()` (Trends profiles). A profile leaves it only via the Trend Hub
  profile `delete` action (`removeFromTrends`, Trends admins). A profile gone private / banned on Instagram is flagged
  (`gone`) and stays listed. Risk: the payload carries no reason, so a future CRM path that drops a profile or a card for
  another reason would hide it here too — the CRM must keep firing these only for user deletions.

**The past (one-off, `npm run trending:unhide-kp1`, dry run by default, idempotent).** Production counts 2026-12-05:
A trends hidden 2 (both before 2026-11-19 — the cap era: user or cap, not distinguishable → left hidden, owner to decide);
B library items of a live profile 1 (only the unseen-refresh path → **cleared**, `--apply`); C library items of a removed
profile 1,357 (3 profiles removed: instagram:onlyannakopf, tiktok:jacklyn_ropes, instagram:natalielevinx — a CRM user
removal → left hidden); E/F highlights 0.

**Tests.** `trending:store-golden` (b/KP1 media kept, raw kept; l/KP1 stats merge; g/KP1 highlights kept; f item.deleted /
profile.deleted still hide) and `trending:mirror-golden` (c/d/e/f/j: X1, X3, p5, L2, H-old, old-q10, STALE stay visible;
i: removeProfiles still cascades) green. tsc + eslint clean on the touched files.

**Addendum (same day) — restore everything (Adam, owner: "restore everything in the Lab").** The script takes
`--include-pre-cap-trends` (A), `--include-removed-profiles` (C, D, F) or `--all`; dry run unless `--apply`, idempotent.
A restored profile gets `removed_at` AND `library_dirty_at` cleared: the CRM no longer follows it, so a dirty mark would
make the hourly mirror ask for its library, get a 404 and log "left dirty" every hour. Nothing re-marks it (only
`planProfiles` / `upsertProfile` do, i.e. for profiles the CRM lists or sends); the daily walk only walks the CRM's
`/api/v1/profiles` list; `profile.deleted` is a diff over that list, so it does not fire again for a profile already gone
from it; library items are never in the mirror's trend recheck (`readLiveTrends` skips `source = 'profile'`); a restored
trend the CRM no longer lists is counted only (a library-linked one's recheck 404 is kept, quietly). `stored.ts
profileHighlights`: the agency's 404 (not followed) no longer answers "not followed" — it falls through to the highlights
we hold (a profile we do not hold, or one removed, still answers null). The Lab has no delete of its own for trends,
profiles or highlights (only the CRM webhook hides), so no row was a Lab user's own deletion.
Production 2026-12-05: dry run A 2 · C 1,357 · D 3 · F 0 (= the counts above) → `--all --apply`: 3 profiles, 1,357
library items, 2 trends, 0 highlights visible again → dry run again: 0 left in every category.
