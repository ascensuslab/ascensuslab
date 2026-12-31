# Trending — the Ascensus feed inside Realstagram (as built, 2026-09-30; source rule + highlights 2026-10-03)

`/trending` shows the agency app's (Ascensus, Adam) "trending reels" queue and the profiles it follows, in the Stone
look, with one-click hand-offs into Bulk and the Studio. Plan, slice notes, patches and screenshots:
`opus5-changes/2026-09-30-trending/` (untracked). Walk: `design/showcase/trending-walk.mjs`.

## The agency API (server-to-server, `Authorization: Bearer TRENDING_API_KEY`)
Base `TRENDING_API_URL` (prod `https://ascensusagency.com`). Read-only key, one for Realstagram, revocable.
- `GET /api/v1/trending?type=reel|carousel&status=todo|done|all&country&network&tag&model&added_by&since&cursor&limit`
  → `{ items, next_cursor, total }` — the **"Trending reels" tab only** (Telegram picks; profile back-catalogues are NOT in
  it since Adam's fix). `model=X` filters by **assignment**. `not_done_by=` is accepted but does not filter yet.
  **The source rule (Adam, 2026-10-03):** /trending holds only team-submitted trends (Telegram topic, or added in Trends);
  a followed profile's own reels are ONLY in `/profiles/{handle}/reels` (90 `source: "profile"` reels left the feed that
  morning, no `item.deleted` sent). **`source` alone decides the tab, never the id prefix**: a profile reel posted in the
  Telegram topic stays `profile:<network>:<code>` but arrives (an `item.updated`) as `source: "telegram"`, `profile: null`,
  `added_by` = the submitter, `caption` = their note — a trend. The library keeps its own copy (live: the two cases
  `profile:instagram:Dd-ASSQDx3l` / `…Dd-HQT7ggIL`, note "do not reproduce", answer `source: "telegram"` from /trending and
  `source: "profile"` from `/profiles/ameliaaaa18xo/reels`). If `source` changes, the item belongs to the other tab.
- `GET /api/v1/trending/meta` → `{ countries, networks, tags, models, added_by }`.
- `GET /api/v1/trending/{id}` → `{ item }` | 404 (ids contain `:` — URL-encode; Telegram ids `-1004…:3098`, profile ids
  `profile:instagram:CODE`).
- `PATCH /api/v1/trending/{id}` `{ status: "todo" | "done" }` or `{ models_done: string[] }` (the latter assumed to replace
  the list — confirmation pending from Adam).
- `GET /api/v1/profiles` → `{ profiles: [{ handle, name, avatar_url, network, country, reel_count, post_count, last_check_at,
  status: "ready" | "downloading" }] }`; `GET /api/v1/profiles/{handle}/reels?network&cursor&limit` → `{ profile, items, next_cursor,
  total }` (404 = not followed).
- Item: `{ id, type, network ("instagram" | "tiktok" | "telegram" | …), country, status, source: "telegram" | "profile",
  profile: { handle } | null, author_handle (no "@"), original_url, caption | null, notes[], tags[], models: string[]
  (ASSIGNED to), models_done: string[] (DONE for), added_by: string, created_at, updated_at, media[], unavailable_reason }`;
  media `{ kind, url (direct public file on ascensus-storage.…workers.dev — no CORS), poster_url, width/height/bytes (null),
  duration_seconds, content_type }`. Items with `media: []` are skipped.
- Webhook (theirs → us): `POST https://www.realstagram.ai/api/trending/webhook`, `Authorization: Bearer
  TRENDING_WEBHOOK_SECRET`, `{ event: "item.created" | "item.updated" | "item.deleted", item }`. We ack `{ ok: true }`; since
  T1 (2026-10-14) every event is also written to the store ("Stored (T1)" below) — before, it stored nothing and the
  page's `since` poll (focus + every 3 min) was the only way changes arrived (the page still polls). Since E4 (2026-10-12) also
  `{ event: "profile.updated", profile }` (→ 200, one log line) and any unknown event → 200 `{ ok: true, ignored: true }` —
  "Profile models — E4" below. Since SY1 (2026-10-31, "The mirror (SY1)" below): items carry an `etag` (an `item.updated`
  whose etag we already hold writes nothing), and `profile.deleted { profile: { id, handle, network } }`,
  `account_type.updated { account_type }` / `account_type.deleted { account_type: { id } }`, `model_brief.updated
  { model_brief }` / `model_brief.deleted { model_brief: { id } }` are stored too.
- The mirror's endpoints (SY1, 2026-10-31): `GET /api/v1/sync` → `{ generated_at, routes, meta: { etag }, trending: [{ id,
  status, updated_at, etag }], profiles: [{ id ("instagram:handle"), handle, network, updated_at, etag, library_etag }],
  account_types: [{ id, country, updated_at, etag }], model_briefs: [{ id, country, model, etag }] }` — everything that
  exists (105 KB on 2026-10-31: 299 · 323 · 217 · 8); `library_etag` appeared on its profiles ≈ 14:50Z that day (not on
  `/api/v1/profiles`). `GET /api/v1/model-briefs` → `{ model_briefs: [{ id ("FR:valentine"), country, model, brief, notes,
  account_types, other_good_accounts, synced_at, etag }] }`. `/api/v1/profiles` rows now also carry `id`, `added_at`,
  `added_by`, `auto_follow`, `state` (active | error | banned | private), `error`, `note` ({ text, by, at } | null), `etag`;
  every object's etag is the same value in `/sync` and in its own answer.

## Ours
- Env (never values): `TRENDING_API_URL`, `TRENDING_API_KEY`, `TRENDING_WEBHOOK_SECRET` — `.env.local` and Vercel prod +
  preview. With URL or key unset the source is the **mock** (`src/lib/trending/mock.ts`, built from the user's own storage;
  the head chip says "stand-in").
- `src/lib/trending/`: `types.ts`, `shape.ts` (defensive reader + query whitelist; `ITEM_ID_RE`; the source rule
  `inTrendingTab` / `inLibrary`; `readHighlights` / `highlightAsItem`), `source.ts`
  (`TrendingSource`: list · meta · get · getMany · profiles · profileReels · profilePosts · setStatus · setModelsDone; beside it
  `TrendingHighlightsSource.profileHighlights`; `getSource` → both), `agency.ts`
  (15 s timeout, `{error}` passthrough, one skip-summary log line per list), `copy.ts` (stream to
  `uploads/{user}/trending/{item}/{n}.{ext}`, HEAD-and-reuse, own-storage pass-through, `TRENDING_MAX_COPY_BYTES` 512 MB,
  DNS private-range check on every redirect hop ≤ 3), `errors.ts`, `format.ts`.
- Routes (session auth via `apiRoute.ts`): `GET /api/trending`, `GET /api/trending/meta`, `PATCH /api/trending/[id]`
  (`{status}` | `{models_done}`), `POST /api/trending/copy` (`{id, media}` or `{items:[{id, media}]}` ≤ 50 items / 60 files),
  `GET /api/trending/profiles`, `GET /api/trending/profiles/[handle]/reels`, `…/posts` and `…/highlights`, `POST
  /api/trending/copy { highlight, media }` (2026-10-03), `POST /api/trending/webhook` (no session; `src/middleware.ts` lets it
  through), `GET /api/trending/agency-names` (E4, 2026-10-12: the agency's model names for the character page's picker).
- Page `src/components/trending/` (+ `trending.css`, stone.css untouched): `TrendingPage` (scopes Trending · Profiles in
  the URL, the Model chip = the primary control, market seg on Profiles), `TrendingGrid` (4 per row, 3 on phone, day groups,
  done-by pill), `TrendingRail` (panel: media, Assigned / Done by rows, caption, tags, KV, the foot), `TrendingSelbar`
  (multi-select verbs), `TrendingDoneBy` (picker), `TrendingFilters`, `TrendingProfiles`, `useTrending` (fetch, cursor,
  poll, marks, the client-side Todo/Done split under a model), `icons.tsx` (network glyphs, the Ascensus Λ).
- Semantics (Daniel + Adam, 2026-09-30): "done" is per model. Model X selected → Todo = X ∉ `models_done`, Done = X ∈
  `models_done` or retired; "Done for X". All models → the agency's status; **Retire** = done for every model; "Done by…"
  picks several. A Send marks the sent items done for the chosen model only (nothing under All models); Copy caption marks
  nothing. Download n = ONE zip (copy to our storage first, then `zipFiles` + manifest.json).
- Hand-offs (existing helpers): `sendBulkSeed({ wan: { clips } })`, `sendBulkSeed({ swap: { photos } })`,
  `sendStudioCanvas(...)` — always our storage URLs (the copy route first). Bulk's seed replaces what is staged.
- Dock: item "Trending" with the Ascensus Λ tag (`Dock.tsx`), `AppShell.destOf` `/trending`.

## Profile posts (2026-10-02)
Adam's ask: a followed profile's feed posts (photos and carousels), shown apart from its reels. Plan / notes / patch:
`opus5-changes/2026-10-02-profile-posts/`; walk: `design/showcase/profile-posts-walk.mjs` (live feed, read-only).
- Agency: `GET /api/v1/profiles/{handle}/posts?network&cursor&limit` → `{ profile, items, next_cursor, total }` — the reels'
  page shape; items `type: "carousel"` (a single photo = a carousel of 1; a slide may be a video, with `poster_url`),
  `source: "profile"`, ids `profile:instagram:CODE` (`GET /api/v1/trending/{id}` resolves them), `created_at` = publication
  date (newest first), `updated_at` = when the agency copied it. A followed profile with no posts → 200 `items: []`; not
  followed → 404. `GET /api/v1/profiles` adds `post_count` (ours: 0 when absent). `/reels` is unchanged (reels only).
  The webhook's `item.created` now fires for every post — our handler only acks, no change.
- Ours: `TrendingSource.profilePosts` (agency: the reels' reader, one `library()` for both — each library keeps only its own
  type, anything else is skipped into the one summary log line, so posts and reels never mix; mock: the handle's carousels
  from your own pictures), route `GET /api/trending/profiles/[handle]/posts` (the reels route's twin: same whitelist,
  same answer + `source`).
- Page: a profile's crumb "Profiles › @handle · 257 reels · 225 posts", under it the seg **Reels 257 | Posts 225** with a
  hint ("Videos only." / "Photos and carousels."), then the grid; the library is `&kind=posts` in the URL (reels = the
  default, kept out; an unknown kind = reels). Cards: "257 reels · 225 posts · checked 45 min ago" (posts left out at 0).
  Posts use the Trending carousel path unchanged — tiles, panel, marks, multi-select, Download n, Load more — plus one
  addition shared by both tabs: a carousel's **video** slide goes to Bulk › Clips (the panel's "Send slide to Bulk ›
  Clips" in place of the canvas button while a video slide shows; the bar's clips verb counts carousel video slides —
  "Send n clips …").
- **[Superseded 2026-12-20 by LS1 — Done is gone, see the last section] Status (HD1, 2026-12-19 — Adam): All · To do · Done, All the default** (the Trending tab, a library, All content;
  `&status=todo|done`, All written as nothing). Done = done by hand (a Done mark / the mirror / retired — unchanged) OR
  **made**: the tile's ✦ badge shows (`lib/trending/made.ts` — the badge's own runs, `runsOf` over the whole post, with a
  finished output, `madeOutputs.ts`). A character chosen: made for her (the run's `characterId`); All characters:
  retired, any of our marks, or made for anyone. The server reads it beside the view (`lib/trending/madeServer.ts`, kept
  30 s per account; a failed read = nothing made) and answers `made` (id → characters) with the view and All content's
  pages, so the page's re-filter says the same. `docs/changes/2026-12-19-hub-all-done-hd1.md`.
- A library is grouped by month and has Trending's Todo · Done · All seg after the hint (`&status=done|all`, Todo the
  default). Adam's `/reels` and `/posts` ignore `status`, so the split is client-side over the loaded pages (All-models
  semantics: the agency's status + this browser's marks); Load more reads on until 50 matches or the end.

## The source rule (2026-10-03)
Adam's first message of the day (above, under the agency API). Ours, everywhere a list is decided:
- `shape.inTrendingTab(it)` = `source !== "profile"` (no source = a trend); `shape.inLibrary(it)` = `!source || source ===
  "profile"`. Nothing reads the id prefix for logic (audited: only comments and the MCP tool's example text mention it).
- Server: `agency.ts` `list()` leaves out `source: "profile"` (defensive — the live feed has none: 217 of 217 telegram on
  2026-10-03) and a library leaves out what the agency calls a trend, both into the one summary log line; `total` loses what
  was left out of the page. The id scan behind `get()` reads raw pages (it looks for an id, not a tab). `mock.ts` `list()`
  applies the same rule. The MCP `list_trending` tool gets it through `source.list()` (no change there).
- Client: `useTrending` applies the rule FIRST, before the marks — so a mark's "touched in this list" exception can't keep a
  flipped item on the wrong tab.
- State keyed by id: the server's 60 s `seen` cache (the copy route's / MCP's re-read by id) now keeps the copy with the
  NEWER `updated_at` (the same id answers differently per endpoint — /trending's trend copy is newer than /reels'). Local
  marks (`rs.trending.marks`) and this visit's done-by overrides apply only while newer than the item's `updated_at`, and a
  source flip arrives stamped — a done mark made before the flip doesn't carry over (walked: an older mark on
  `…Dd-ASSQDx3l` leaves it in Todo).
- Not covered: a trend that flips BACK to `source: "profile"` simply vanishes from /trending — the 3-min `since` poll can't
  see a removal (like a delete); the next reload / ↻ drops it. Storing webhook pushes would fix both.

## Highlights (2026-10-03)
Adam's second message: Instagram highlights of followed profiles, a **Highlights** tab next to Reels and Posts. Notes,
patch, live probe: `opus5-changes/2026-10-03-highlights/`; walk: `design/showcase/highlights-walk.mjs` (live, read-only
toward Adam; it lets the highlight copies through), shots `design/showcase/highlights/`.
- Agency: `GET /api/v1/profiles/{handle}/highlights?network=instagram` → `{ profile: {handle, network, country}, highlights:
  [{ id: "highlight:instagram:<n>", title, cover_url, original_url, scraped_at, scraped_by, media: [{ kind: "video" | "image",
  url, poster_url, duration_seconds, taken_at, content_type }] }], total }`. Media in story order (oldest first), files on his
  storage (they stay); videos MP4 with sound (Adam says 720×1280 — older stories come smaller, e.g. 640×1136, some silent),
  images full-size JPEG (`poster_url` / `duration_seconds` null). No cursor. A re-scrape keeps the id, swaps the media, moves
  `scraped_at`. **No webhook — ask when a profile is opened.** 404 = not followed (also for `network=tiktok`); none scraped →
  `highlights: []`. TikTok profiles have none. Live 2026-10-03: coral.sharon 3 (18 / 58 / 49 files, all titled
  "Highlights"), ameliaaaa18xo 1 (one video, "its here ;)"), the 14 others none.
- Ours: `profileHighlights(handle, { network?, maxAgeMs? })` (agency: fresh by default, every answer kept per handle +
  network; `readHighlights` skips a highlight with no readable file, `total` loses it; mock: lina.moves has three from your own
  files, mara.fit none). Route `GET /api/trending/profiles/[handle]/highlights?network` → `{ …, source }` (404 / 400 like the
  reels route). The interface method sits in `TrendingHighlightsSource` beside `TrendingSource` (the MCP golden's fake source,
  `scripts/mcp-read-golden.mts`, still type-checks untouched); `getSource()` returns both.
- Downloads go through OUR storage — the agency's host sends no CORS header to realstagram.ai (it reflects only
  `http://localhost:3005`, so a dev browser would hide a prod failure), Adam's `fetch → blob` recipe can't work in our
  browser: `POST /api/trending/copy { highlight: { handle, network?, id, scraped_at }, media: [n…] }` (1–20 indexes) re-reads the
  highlight (this server's answer ≤ 60 s old, else / on a mismatch fresh), copies via `copy.ts` as `highlightAsItem` (its id
  carries `scraped_at` digits → keys `uploads/{user}/trending/highlight_instagram_<n>_<stamp>/{i}.{ext}`, so a re-scrape never
  reuses an old copy), answers `{ files }`; not followed / the highlight gone → 404; **re-scraped since the page read it → 409**
  (the page toasts and reloads the highlights). Then the browser fetches OUR copy (`?cors=`) and saves it as
  **`{handle}-highlight-{title-slug}-{n}.mp4|.jpg`** (n = the story's place, 1-based). **"Download all" = ONE zip**
  `{handle}-highlight-{slug}-{date}.zip` (+ `manifest.json`: profile, highlight, each file's story / kind / taken_at) — the
  Selbar's path (Daniel 2026-09-30: no burst of downloads; Adam's 0.5 s spacing exists only for that burst): copies in chunks of 8
  ("Copying 8 of 58…"), a failed chunk retried file by file, a dead file skipped and counted in a toast.
- Page: the seg **Reels 257 | Posts 225 | Highlights 3** (`&kind=highlights`; the count = `total`, asked as soon as the profile
  opens, from any tab; the crumb adds "· 3 highlights", left out at 0), hint "Stories kept on the profile, in story order.", no
  Todo · Done · All there. One block per highlight (the day-group look): the cover (round, the ring in tokens), the title,
  "7 photos · 11 videos · scraped 46 min ago" (exact time + by whom on hover), **Download all** (its progress in place); then
  the stories as the grid's 9:16 tiles (4 / 3 on phone) — a video = its `poster_url` (plays muted on hover) with the ▶ + length
  badge, a photo the JPEG; **a ↓ on every tile, bottom-right, always visible** (30 px, 36 px on phone; a real button beside the
  tile's, not inside it) that saves that one file without opening anything; a click elsewhere opens **MediaLightbox** over the
  highlight (← →, strip, sound; picked over TrendingRail — props only, no change to either: `url: null` hides its own ↓, which
  would fetch the agency's file; our ↓ is in its top bar, the rail's Download and `D`; the rail: story n of m, kind + length,
  posted, scraped, Open on Instagram ↗). Empty: "No highlights from @h yet."; not followed: the error line + Retry; a **TikTok
  profile**: the item disabled ("Instagram only — TikTok profiles have no highlights" on hover), never asked, and by URL "Highlights
  are Instagram only.". The side panel on this tab says how it works.

## Profile models — E4 (Hairline, 2026-10-12; the agency's note: docs/TRENDING_PROFILE_MODELS_2026-10-12.md)
- **The names list** — `GET /api/trending/agency-names` (session) → `{ names, source, as_of, cached }` and the MCP's
  `list_agency_names` (+ which character carries each, and `not_on_agency_list`): the `/api/v1/trending/meta` `models` in the
  agency's spelling, sorted, a case repeat once, held **10 minutes** per source (`src/lib/trending/agencyNames.ts`). The
  character page's agency-names picker (U5) reads the route; `characters.agency_names` (phase-aq) is what the marks and
  `done_for` match on.
- **The webhook** — `profile.updated` `{ profile: { handle, network, models, … } }` (sent once, no retry, when a profile's
  models change) → 200 and one line `trending webhook: profile.updated <network>:<handle> models <n>`; a missing
  `profile.handle` → 400; any other unknown event → 200 `{ ok: true, ignored: true }` (the agency: "please ignore any unknown
  event value"). Nothing is stored.
- **`?since=` polling — not built, on purpose**: there is no stored copy of the profiles to refresh. A profile's `models`
  and a profile reel's `profile_models` are read LIVE (the profiles list, the reels page — U6's `namesOfReel`), so a change
  shows on the next read; the webhook is a log line only. If a stored copy comes (instant updates — "Open" below), the daily
  reconcile polls `GET /api/v1/profiles?since=<the latest updated_at stored>` then.

## Stored (T1, 2026-10-14)
Daniel: "we should automatically store them once they arrive". Decisions (Daniel, same day): **one shared copy per item**
(the feed is agency-wide — never a copy per user), **store everything** (trends, every followed profile's reels + posts +
highlights, the profiles), **originals are sacred** (a deleted item keeps its row and its files, hidden), **no visual
change** in this slice. Brief + notes + patch: `opus5-changes/2026-10-14-trending-store/`.
- **Tables** (`supabase/phase-az-trending-store.sql`; select for every signed-in user, writes service role only;
  `trending_sync` service role only):
  - `trending_items`: one row per agency id. It holds the reader's columns, `raw` (the agency's row as received), `media`
    (as read), `media_count` (0 = skipped, never listed) and `files` — our copies, one per media position: `[{ n, key,
    url, poster_url, bytes, content_type, src }]`. `src` is the agency URL the file was copied from. Then
    `copy_status` (pending → done | failed ≤ 3 attempts | skipped; `lazy` since CP1 — see "Copies on demand"),
    `deleted_at`, `first_seen_at`, `seen_at`.
  - `trending_profiles` (pk handle + network): the row as listed, plus `avatar_key` (our copy), `position` (the agency's
    order) and `stored_reels` / `stored_posts` (ours, counted by the walk, not displayed).
  - `trending_highlights`: the same `files` / `copy_status` as the items.
  - `trending_sync`: one row per walk (counts, errors, the resume `cursor`).
- **The writer** — `src/lib/trending/store.ts`. Every agency row is read with `shape.readItem` (`keepEmpty`: `media: []`
  becomes a skipped row) and mapped by `itemColumns`; `planItem` decides:
  - Newer-or-equal `agency_updated_at` wins. An older write only bumps `seen_at`, and existing rows are updated
    conditionally.
  - **TR-7 (2026-12-07): fewer writes.** The daily walk's incremental reads (and its incremental trends read) re-stamp
    an unchanged row's `seen_at` only when it is 7 days old (`SEEN_RESTAMP_MS`), or when the row is hidden or takes a
    handle; a read to the end (a full walk, the mirror's library refresh) stamps every row it lists, so its "no longer
    seen" count stays exact. A forced write (the mirror's refetch, a library read's new version) goes `UPDATE_BATCH`
    (100) rows a call as an upsert on id; a webhook's newer version stays one conditional UPDATE.
  - Unchanged `media[].url` → the copy stands. Changed → pending, copied under new key indexes; the old keys stay.
  - `profile_handle` is kept once known, so a profile reel re-posted on Telegram stays in its library.
  - Any read that returns an item clears `deleted_at`.
  - **KP1 (Adam, 2026-12-05): a newer version is MERGED, never a blank-out** — `media: []` (deleted / private / expired on
    its network) keeps the media we hold (`media`, `media_count`, `raw.media`; the copy stands), a null / missing stat keeps
    the last known number (`store.mergeStats`), and a body that is not an object never replaces `raw`.
  - `enqueueCopies` → `trending-copy` tasks of ≤ 25 ids, idempotencyKey = the chunk's hash + the hour, through
    `workflows/worker.ts triggerTask`. With no `TRIGGER_SECRET_KEY` it queues nothing, and the daily walk catches up.
- **The webhook** writes:
  - `item.created` / `item.updated` → upsert, plus the copy queued when pending (a trend's only since CP1).
  - `item.deleted` → `deleted_at`. With `profile.deleted`, the ONLY hides left (KP1): the CRM fires both only for a
    user's deletion (its Trend Hub card delete / profile "delete"; a profile gone private or banned on Instagram is only
    flagged there, never removed).
  - `profile.updated` → the profile row, merged over the stored agency row. A new profile's library comes with the next
    walk.
  - The answers and the log lines are unchanged. A failed write is logged and still a 200 (the agency never retries).
  - The logic is in `src/lib/trending/webhook.ts`.
  - SY1 (2026-10-31): the etag skip and six more events — "The mirror (SY1)" below.
- **The tasks** (Trigger.dev, docs/WORKER.md):
  - `trending-copy` (`src/trigger/trendingCopy.ts` → `storeCopy.ts copyStored`): 4 at once, 1800 s. It copies through
    `copy.ts` (byte for byte, the 512 MB cap, the DNS check, HEAD-and-reuse, immutable, a poster per video) to the shared
    keys. A failure → `failed` + the words; the next id goes on.
  - `trending-reconcile` (`src/trigger/trendingReconcile.ts` → `reconcile.ts`; one at a time) walks /trending since the
    newest stored trend, then /profiles, then each library until a page is already known (≤ 20 pages), then the
    highlights. It updates the counts, queues every pending copy and writes a sync row. `{ full: true }` = every library
    to the end + a COUNT of what the whole walk did not see (KP1: kept visible, `seen_at` = its last sighting); it resumes from `trending_sync.cursor`.
  - `trending-reconcile-daily`: schedule `0 5 * * *`, which triggers the walk.
- **Key layout** (bucket `realstagram`, every segment sanitized):
  - items: `trending/{network}/{id}/{n}.{ext}` (+ `.poster.jpg`)
  - highlights: `trending/highlights/{handle}/{id}.{scraped_at digits}/{n}.{ext}` and `…/cover.{ext}`
  - avatars: `trending/profiles/{network}/{handle}/avatar-{hash of its URL}.{ext}`
  - `GET /api/media/poster` does not make posters for `trending/` (it only serves the user folders); the copier makes them.
- **The read path** — `src/lib/trending/stored.ts` `storedSource()`, picked by `getSource` when `TRENDING_SOURCE=store`
  (default **agency**; the mock still answers with no agency configured).
  - Its `kind` stays `"agency"`.
  - List: the same whitelist as `readQuery`, a keyset cursor `k1.<base64url [created_at, id]>` in the agency's order
    (created desc, id asc), `total` = the count under the filters.
  - meta = the agency's when it answers, else the table's distinct values. The agency's answer is held 10 min per
    instance, and a read in flight is shared (MH1, `lib/trending/metaHold.ts`). A failure and the table fallback are never
    held. GET /api/trending/meta sends Server-Timing auth / held / agency / json.
  - Libraries answer as the library answers (source profile, the profile's current models).
  - Highlights come from the agency first (they are stored and their copies queued); the table when it fails.
  - Every media URL is **our copy when `files[n]` was copied from the item's current URL, else the agency's**.
  - setStatus / setModelsDone write through (the agency's PATCH first, then the row).
- **The copy route / `copy_trending_media` / the copy batch**: `copy.ts copyMany` asks the store first. A file it holds
  (same agency URL) is answered at once; any other file takes the old per-user path. In store mode every stored file is
  already our URL and passes through.
- **Backfill** (Fable, from the shell): `npm run trending:backfill` (`TRIGGER_SECRET_KEY` of the target environment) →
  `trending-reconcile { full: true }`; a re-run resumes. `-- --status` prints the last walks + the copy counts. Expect
  ≈ 17 000 items, ≈ 50–120 GB through the worker at 4 lanes: hours. The page shows our copy for what has landed.
- Golden: `npm run trending:store-golden` (pure; mapping, rules, keys, cursor, URL choice, webhook, the copier).

## Live (RT1, 2026-10-31)
Daniel: "Is there a reason the sync is not 100% instant?" The store already was (Adam's push → our row, median 3.8 s); the wait
was the page, which re-read every 3 minutes or on focus. "Okay, then let's do it." Brief, notes:
`opus5-changes/2026-10-31-trending-live/`; one page: `docs/changes/2026-10-31-trending-live.md`. No migration, no new env, no new
dependency.
- **The doorbell.** One public Supabase Realtime **Broadcast** topic, `trending:live`, event `changed`, payload
  `{ event: "item.created" | "item.deleted" | "walk", at }` (`src/lib/trending/liveTopic.ts`). It carries no data: a page that
  hears it reads through its own signed-in routes, exactly as on focus. No table, no publication, no RLS involved.
- **The sender** (`src/lib/trending/live.ts` `ringTrendingLive(admin, event)`): `admin.channel("trending:live").httpSend(…)`
  — realtime-js 2.110's REST delivery (`POST /realtime/v1/api/broadcast`, 202), never a socket. 3 s timeout; it never throws;
  a failure is one log line, `trending live: ring failed (<why>)`. Fable's probe (2026-10-31): sent in 312 ms, a
  publishable-key subscriber had it 240 ms later.
- **When it rings** (`webhook.ts`, after a successful write; the route rings in `after()`, so Adam's 200 never waits):
  - `item.created` of an item the Trending tab shows (`inTrendingTab`, with media) whose row is new or changed;
  - `item.deleted` when a row was marked;
  - `item.updated` **only when it creates the row** (a trend first seen through an update; Fable, at review) — the ≈ 36 000
    daily updates of known rows never ring (a ring each would reload every open tab every ~2 s all day; the poll keeps
    covering updates); never a library item (`source: "profile"`), never `profile.updated`; at most one ring per call.
  - The daily walk (`reconcile.ts`, step 8): one `walk` ring at its end when it stored ≥ 1 new trend.
- **The listener** (`useTrendingView.ts` since OP6, the Trending tab only — a profile's library never subscribes): one channel per page on
  the browser client; on a ring it runs the existing live merge (`since` = the newest loaded) with the 20 s gap waived,
  after a trailing debounce of **1.5 s** (a burst → one merge), held to **6 s** after a burst's first ring (a steady stream
  still merges); never two merges at once, never beside a reload or a Load more (it waits and asks again). The 3-minute /
  focus / visibility poll stays as the fallback — a tab whose socket died catches up there. realtime-js hands back the
  channel a client already holds for a topic, so the hook must stay the topic's one holder; `removeChannel` takes a
  channel off the client in the same tick, so a remount (StrictMode, a library and back) always gets a fresh one.
- **What a ring cannot do (as built).** The merge adds and replaces, it never removes, and the list answers no deleted row:
  an `item.deleted` ring re-reads but the deleted card stays until the next reload (filters, navigation) — as before RT1.
  Likewise a back-filled trend stamped older than the newest loaded item is not in a `since` answer. A public topic can be
  rung by anyone holding the publishable key; the worst it buys is one merge per open tab every 1.5–6 s.
- **Cost.** ≈ 580 trend creates a day + a few deletes + ≤ 1 walk ring ≈ 600 rings/day. Realtime bills each message sent and
  each delivered: 600 × (1 + open tabs) a day — 10 tabs open all day ≈ 6 600/day ≈ 200 000/month against the Pro plan's
  5 M included (≈ 4 %). Each open Trending tab holds one Realtime connection (500 included).
- **Why not `postgres_changes`.** `trending_items` would have to join the `supabase_realtime` publication (a migration), and
  every one of ≈ 36 000 updates a day would be a message per subscribed tab (10 tabs ≈ 11 M/month, over the 5 M), each
  authorized against RLS in the database, each carrying the row (`raw` included). The publication is untouched.
- Golden: `npm run trending:store-golden` (f/RT1 — the ring's rules, a ring that throws, a write that throws).

## The mirror (SY1, 2026-10-31)
The agency's contract (its agent, 2026-10-31): "Make Ascensus Lab an exact, self-healing mirror of Trend Hub (read-only) …
`GET /api/v1/sync` returns the COMPLETE list of what exists, with an etag per object … run it every hour … id missing or etag
different → refetch and overwrite; id on your side but not in the list → delete on your side; a profile whose etag changed →
refetch its library and REPLACE it; compare etags, never dates … VERIFY: after one reconciliation your counts equal the
lists." Daniel: "we can start working on what you said." Fable's answer (sent): **every deletion on our side is soft**; a
per-profile `library_etag` was requested (it arrived on `/sync` the same afternoon); model briefs are stored, no UI yet.
Brief + notes: `opus5-changes/2026-10-31-trending-mirror/`; one page: `docs/changes/2026-10-31-trending-mirror.md`;
migration `supabase/phase-bv-trending-mirror.sql`.
- **The run** — `src/lib/trending/mirror.ts` `mirror(admin, { dryRun?, full? }, deps)` (pure core, injectable `get` / `now` /
  `log` / `ring` / `enqueue`), one `trending_sync` row of kind `mirror` per run:
  1. `GET /api/v1/sync`. No `generated_at`, or one of the four lists missing → **abort**: the row says so, nothing else is
     written (an empty `trending` list is never read as "delete everything").
  2. **Trends.** Every listed id we lack, hold with no / another etag, hold deleted, or hold as a library row → read from
     the agency's **paged list first** (`GET /api/v1/trending?status=all&limit=100` + `next_cursor`, ≤ 10 pages — its items
     carry their etag) → `store.upsertItems` with **force** (the agency's current version: the date order is not
     consulted; an etag that now equals ours is counted unchanged, not written). Only the ids the pages lack and the
     rechecks go to `GET /api/v1/trending/{id}` — **≤ 8 a run, 2 at once**, the rest **deferred** to the next hour (count +
     ids + why in the cursor); the step issues nothing after **6 minutes** and the run goes on to steps 3–7. Ours not listed
     (`source <> 'profile'`, live) → **kept visible, counted** (KP1, 2026-12-05). One that also sits in a profile's library
     (`profile_handle`) is refetched by id instead: a library answer moves it back to its library, a 404 keeps it as it is. **A refetch that fails, is
     deferred, or whose list page failed is recorded and the row left as it is — never deleted because a fetch failed.**
  3. **Profiles.** One `GET /api/v1/profiles` → `store.planProfiles`: every field (the new ones in `readProfileExtras`) +
     etag + raw; `/sync`'s `library_etag` rides on the row. A profile neither `/sync` nor `/profiles` lists → **kept visible
     with its library and highlights, counted** (KP1); only the webhook's `profile.deleted` calls `store.removeProfiles`.
  4. **Libraries.** ≤ 60 dirty profiles a run (VL1, was 10), 3 at a time, the oldest `library_dirty_at` first, none started
     after 10 minutes. **Since VL1 one answer first:** `GET /api/v1/sync/profiles/{id}?full=1` (every Reel and post with its
     etag + the highlights) → `reconcile.ts readSyncLibrary` / `storeSyncLibrary` — the writer compares each item's etag, so
     only the new and changed ones are written; that answer failing → the walk below, as before. The walk: `/reels`
     and `/posts` to the end and `/highlights` through the daily walk's own code (`reconcile.ts walkLibrary` /
     `refreshHighlights` — factored out, both call them), and since KP1 **no replacement**: the library's items this refresh
     did not see and the highlights no longer listed stay visible (counted — `countUnseenLibrary`; a re-scraped highlight
     with no media keeps the media we hold). Success → `library_dirty_at`
     null (unless a writer marked it again during the refresh); a failure leaves it dirty for the next hour.
  5. **Account types.** One `GET /api/v1/account-types` → `planAccountTypes` / `writeAccountTypes` (etag; soft removal).
  6. **Model briefs.** One `GET /api/v1/model-briefs` → `trending_model_briefs` (raw + etag; `deleted_at`).
  7. The copies of the trends and highlights it left pending are queued (eager, as the webhook does; a library item stays
     lazy); one RT1 ring (`walk`) when ≥ 1 trend was created; one log line per collection — `trending mirror: trends 299
     listed · 12 fetched · 3 new · 9 changed · 98 deleted · 0 failed` …; `cursor` = every collection's counts + the guards.
  - **The guard, per collection** (trends, profiles, account types, model briefs): a list holding under half of what we
    hold live removes nothing that run; the words go into the row's `error`.
  - `dryRun`: the lists read, every plan computed and logged, **nothing written** (no row either), nothing refetched,
    queued or rung. `full`: every listed trend refetched whatever its etag (a repair run).
  - Each step stands alone: one that fails is recorded and the next goes on.
- **The etag rules** (`store.ts`):
  - `planItem`: a **changed** etag is a new version whatever the compared fields say; a **first** one (none stored) is a
    change only under force — else the first walk after phase-bv would rewrite every library item it reads.
  - `libraryDirty` (the walk's step 2, the webhook's `profile.updated` and the mirror all write through it): a profile new to
    us → dirty; else the etag that decides — `library_etag` once the incoming row carries the key **or one is stored**
    (`/profiles` and the webhook do not carry it, so a stored one keeps their profile etag from dirtying), else the
    profile's `etag` — dirties when the stored one exists and differs. **A first etag never dirties** (the first run after
    phase-bv would otherwise dirty all 323). A profile back from removed is dirty. An already dirty one keeps its older mark.
  - Before phase-bv, a write carrying its columns is refused (PGRST204 / 42703): `sy1Write` strips them and writes again,
    `sy1Read` reads without them — once per process, one log line. The webhook and the walks keep working through a deploy
    that lands before the migration; the account types keep to the uuid ids; the mirror task records and writes nothing
    (the sync log refuses kind `mirror`).
- **Tables** (phase-bv): `trending_items.etag`; `trending_profiles` + `etag`, `agency_id`, `added_at`, `added_by`,
  `auto_follow`, `state`, `error`, `note`, `library_etag`, `library_dirty_at`; `trending_account_types` + `etag`,
  `removed_at`, and its key **uuid → text**; NEW `trending_model_briefs` (service role only); `trending_sync.kind` + `mirror`.
- **The account types: 65 here vs 217 there.** Not a country filter: since the agency's CRM import, 152 of its 217 types
  (DE 31, IT 31, ES 30, NO 30, BR 30 — empty placeholders today: no accounts, no models, no Notion page) carry ids like
  `crm:DE:ce794d1a-cad`. phase-bd's key was a uuid and `readAccountType` skipped any other id (Fable's call 2026-10-16, when
  all 21 were uuids) — the table held exactly the uuid ones, US 34 + FR 31. The mirror stores all 217 (phase-bv's text key;
  the reader keeps a CRM id as sent, a uuid lower-cased); **the Account types section will list DE · IT · ES · NO · BR**
  (its country seg is data-driven). The comparison now ignores jsonb's key order (Postgres reorders an object's keys, so
  every type with accounts read as "changed" — 28 of 65 on 2026-10-31).
- **The webhook** (`webhook.ts`, the route wires the writers): items store `etag`; an `item.updated` carrying the etag we
  hold → nothing written, queued or rung, its one log line `… unchanged (etag)`; `profile.updated` stores the new fields +
  etag (the dirty rule); `profile.deleted` → `removeProfiles`; `account_type.updated / .deleted` → `upsertAccountType` /
  `removeAccountType`; `model_brief.updated / .deleted` → `upsertModelBrief` / `deleteModelBrief`. A known event with no id /
  handle → 400; unknown events keep the 200 ignored.
- **The readers** (verified): the Trending list, a library page, get / getMany hide `deleted_at`; the profiles list and a
  library's profile hide `removed_at`; the highlights read hides `removed_at`; `storedAccountTypes` (the section, the
  profiles' tags, the MCP's `list_account_types`) hides a removed type. Saved and the zip export read a pointer's row
  whatever its `deleted_at` — a saved reel the mirror hides from the feed stays in its folders, files included.
- **The tasks** (`src/trigger/trendingMirror.ts`, docs/WORKER.md): `trending-mirror` `{ dryRun?, full? }` (one at a time,
  small-2x, 900 s) and the schedule `trending-mirror-hourly` (`17 * * * *`, it triggers the task, idempotencyKey per hour).
  The 10-minute `trending-account-types` is retired (its file deleted).
- **From the shell** (`scripts/trending-mirror.mts`): `npm run trending:mirror -- --dry-run` — the plan against the live API
  and `.env.local`'s database, read-only (the client wrapped: any write throws); `-- --verify` — `/sync`'s list lengths
  beside our live counts; with no flag it triggers the task (`TRIGGER_SECRET_KEY` of the target environment).
- **The first run** (the dry run, 2026-10-31 ≈ 14:56Z, before phase-bv): trends 299 listed · 398 live here · 299 to fetch
  (no etag stored) · 99 to delete (stale, Sep 5–22, none in a library); profiles 323 · 0 new · 0 to remove · 0 dirty
  (library_etag decides); account types 217 · 152 new (the CRM ids) · 0 to remove; model briefs 8 new.
- **First run (2026-10-31 15:29Z) and the fix.** phase-bv applied 15:28Z, the slice deployed (7270185). The first real run
  (`run_06gp551bvrbrannl6p9om0ssa2`) **timed out at the task's 900 s having written nothing** (its sync row: no
  `finished_at`, no cursor; zero etags anywhere). Cause, measured by Fable: the agency's per-item `GET /api/v1/trending/{id}`
  takes **19–20 s per request** (raw and URL-encoded ids alike, 200 at the end) — past agency.ts' 15 s timeout, so every
  one of the 299 refetches failed, 4 at a time ≈ 19 min. The paged list is fast: `GET /api/v1/trending?status=all&limit=100`
  answers all 299 items **with their etag** in 3 pages, 1.4 s in all (reel 230, carousel 69); our DB reads were fine (the
  live-trends read 0.6 s, an index-only scan). The fix (step 2 above): the list first; per-id only for stragglers and
  rechecks, ≤ 8 a run, 2 at once, within a 6-minute budget for the step. The agency's ≈ 20 s per-id endpoint is reported to
  them. The cursor's `trends` holds `pages`, `found_in_list`, `per_id`, `deferred` (+ `deferred_ids`, `deferred_why`).
  The dry run after the fix (≈ 15:45Z, phase-bv applied): trends 299 listed · 398 live · 299 to fetch — 299 in the list
  (3 pages), 0 by id, 0 deferred · 99 to delete; profiles 323 · 323 first etag · 0 dirty; account types 217 · 152 new;
  model briefs 8 new; 7 agency GETs, 8 s.
- **Limits, as built.** The library refresh takes ≤ 240 a day; if the agency's `library_etag` moved for every profile every
  day the queue would lag (the oldest first, nothing starves). A library too big to read within the run's budget stays dirty
  and is retried from the start. A forced refetch racing a webhook can write the older version — the next hour heals it.
- Golden: `npm run trending:mirror-golden` (the rules, a dry run, a real run, a second run, the guards, the library queue,
  library_etag, the aborts, the cascade, the writers before phase-bv, the list first + the per-id cap / budget / page
  limit / a failed page); `trending:store-golden` (f/SY1, i/SY1).

## Copies on demand (CP1, 2026-10-17)
The incident: the agency pushed ≈ 48 000 library items on 10-16. The webhook queued one `trending-copy` run **per item**
(23 874 runs, 33 h of worker time, $4.62), and Trigger.dev's free $5 ran out at 11:46 UTC. The rule since (Daniel's call,
from `opus5-changes/2026-10-17-background-research/REPORT.md` §3 + §5): **copy eagerly only what the feed shows; copy a
library's items when they are looked at or used.** Brief, notes and patch: `opus5-changes/2026-10-17-copies-on-demand/`;
migration `supabase/phase-bf-copies-on-demand.sql`.
- **Eager** (as in T1): trends (`source <> 'profile'`), highlights (stories + cover), avatars.
  - The webhook queues a copy only for a **trend** (`shape.inTrendingTab`) — still per item. Trends are a few hundred a
    day; the 1-minute debounce was not built (it needs a new task payload, a Trigger deploy and row claims).
  - The walk's step 6 is the net for trends.
- **On demand**: a library item (`source = 'profile'`) is written **`lazy`** (`store.ts dueStatus`). It is asked for —
  flipped to `pending` and queued (`store.ts askCopies`) — when:
  - its library page is displayed (`stored.ts` profileReels / profilePosts: the page's ≤ 48 items, not the look-ahead
    row);
  - it is read by id (`stored.ts` get / getMany): a selection, a Send, the Copy sheet, Do manually, and the MCP's
    `get_trending_item` and copy tools.
  - The ask runs after the answer (`next/server after()`), so it never blocks or fails the read. An id this server asked
    for is not asked again within an hour.
  - Until the copy lands, the item shows the agency's URL (`chooseMedia`).
  - **Used by the Copy sheet's run** (`copyRun.ts`, store mode): `storeCopy.copyStoredNow` makes the shared copy in
    place (a lazy row too) and marks the row `done`. `copyMany` then answers from that copy, with no per-user download.
    If it fails, the per-user copy runs as before.
- **The rules** (pure, in the store golden (j)):
  - `dueStatus` (trend → pending, library → lazy). It applies on insert, on a media change, and when a skipped row's
    files come back.
  - A lazy item re-posted as a trend → pending. An asked (pending) library item keeps its status.
  - `backfillStatus` = phase-bf's backfill (a pending library row → lazy).
  - `copyDemand`: what an ask queues. That is a lazy row, or a library row that is pending, or failed with attempts left.
    A trend is never asked for.
- **The walk (step 6)** queues the pending + failed (< 3) **trends**, the highlights and the avatars — never a library
  row. Its log line counts what it skipped: "skipped N lazy + M pending/failed library rows" (`copies_skipped` on the
  result).
- **The task** never copies a `lazy` row. A run queued before phase-bf finds its library rows lazy and skips them; only
  `copyStoredNow` copies a lazy row.
- **The cap**: `COPY_DAILY_CAP = 2000` trending-copy runs per UTC day (`store.ts`). `enqueueCopies` reserves ⌈n / 25⌉
  runs before it triggers (phase-bf's `trending_copy_reserve`: a `trending_sync` row of kind `copies` per day). Past the
  cap nothing is queued and one log line says so: "the daily copy cap is reached (2000 trending-copy runs per UTC day,
  … asked today) — k of n … tasks not queued". The first refusal of the day writes one `copy_cap` row with the words.
  The rows stay pending / lazy for the next ask or walk. Without the function, each process counts on its own.
- **Before phase-bf is applied**: the database refuses `lazy`. The writer then writes `pending` (one log line per
  process), and every reader treats a pending **library** row as lazy, so nothing is copied that was not asked for.
- Nothing deletes files; `copy_attempts` / `failed` are unchanged.
- **Not done here**: cancelling the ≈ 2 767 runs still queued on Trigger.dev. That is Fable's, through the API, on
  Daniel's word.
- **Deploy order**: phase-bf, then Vercel (the webhook, the reads, the cap), then `npm run trigger:deploy` (the walk's
  filter, the task's lazy skip, the cap inside the walk). The new code tolerates a missing phase-bf.
  - **One trap**: until phase-bf **or** the Trigger deploy is in, the walk still deployed on Trigger.dev (the old step 6)
    re-queues every pending row at 05:00 UTC. That includes the ≈ 25 750 pending library rows, with no cap. Apply
    phase-bf (it moves them to lazy, which the old walk does not queue) or deploy the task before the next 05:00 UTC.

## One storage (OS1, 2026-11-01)
The agency's files live in OUR bucket under the agency's own keys; the copier becomes a pass-through. Decision:
`docs/changes/2026-11-01-one-storage-review.md` (Fable's review of the agency's brief `…-one-storage-brief.md`, option B as
amended); brief + notes + patch `opus5-changes/2026-11-01-one-storage-os1/`; log `docs/changes/2026-11-01-one-storage-os1.md`.
- **The key rule.** The agency's keys sit **1:1 under `trends/`** in `ascensuslab` (Super Slurper has no destination prefix):
  `trends/media/<file>` (Telegram / pasted-link trends), `trends/profiles/<slug>/<file>` (libraries),
  `trends/profiles/<slug>/highlights/<pk>/<file>`. `trends/` collides with nothing of ours (`trending/`, `uploads/`,
  `characters/`, `generations/`, `wardrobe/`, `estimate/`). The back-catalogue was copied server-side on 2026-11-01 (398 328
  objects / 450.7 GB, verified by count + bytes per sub-prefix); a delta pass runs before the flip.
- **The URL rule.** `https://storage.ascensuslab.com/<agency key>` — the Worker's `…workers.dev/o/<agency key>` loses its
  `/o/` and changes host. At the flip the agency API and webhook carry `media[].url` / `poster_url` on our host. Such a URL is
  **own storage by the host rule** (`media.ts isOwnStorageUrl`: any key on our storage base, whatever the prefix).
- **What the store does at the flip** (one `item.updated` per item, spread ≤ 10 000 items / h, trends first, then the libraries
  profile by profile; a new `library_etag` per profile for the mirror):
  - The writer (`store.ts planItem`): a changed `media[].url` → `pending` (a trend) / `lazy` (a library item), attempts 0.
  - The page shows our host **at once**: `stored.ts chooseMedia` finds no file copied from the new URL and shows the agency's
    `url` + `poster_url` as read — now ours.
  - A copy run (a trend's task, a library item asked for or used) **downloads nothing**: `copy.ts copyOne` passes an
    own-storage URL through (nothing fetched, nothing put); `files[n]` records the agency's key, its URL, the feed's bytes,
    `src` = that URL. The per-user path (the copy route, the MCP, the batch) answers the agency's file itself too (no per-user
    copy; `storedFiles` does not even ask the store for an item whose files are all ours). An avatar or a highlight cover on our
    host is never copied either (`storeCopy.ts` skips own-storage ones; the read shows them as they are) — unchanged.
  - **The poster rule** (`storeCopy.ts posterForStored`): a pass-through video whose `poster_url` is on our host records
    **that poster** (the source's thumbnail, saved by the agency beside the video) — no still made, nothing written into
    `trends/`. A pass-through video with a Worker-host or no poster gets the still as before (`ensurePoster`: a
    `<key>.poster.jpg` beside it, i.e. under `trends/`). A video still on the Worker host is copied to `trending/…` with its
    still, as before.
  - **Old copies under `trending/…`** (≈ 46 440 library items + 293 trends, ≈ 135 GB): the URL changed, so the row is not
    `current`; the next copy run re-points its `files` to the `trends/` key (a new index `n`, as any media change; nothing
    copied). The old keys stay (originals are sacred) — a later cleanup, dry-run listed by key, Daniel's word.
- **The Worker host is the transition's fallback.** `mediaHosts.ts AGENCY_MEDIA_HOSTS` keeps
  `ascensus-storage.adam-mgmt-pro.workers.dev`: anything not flipped yet still displays (`isDisplayableSourceUrl` = own
  storage or that host) and is still copied from it. It stays through the transition; taking it out is a later step, not
  part of OS1.
- **The contract rules (the agency writer).** It writes **under `trends/` only**, with the `agency-writer` R2 token (Object Read &
  Write, bucket `ascensuslab` only — R2 tokens scope to a bucket, never a prefix; minted by Daniel, one year, revocable in one
  click). It **never deletes in `ascensuslab`**: a trend deleted or a profile removed in Trend Hub stays a soft removal (the
  API / webhook: `deleted_at` / `removed_at`); the files stay. Originals as downloaded — never re-encoded, never downscaled.
  During the transition it writes both buckets (its own + ours, the same keys), on before the flip.
- **One exception to "originals stay": CL1, below.**
- **No migration.** Golden: `npm run trending:store-golden` (k) — the poster rule, the real copier's pass-through, the display
  hosts, the URL choice, an old `trending/…` copy re-pointed.

## Old files get small (CL1, 2026-12-31)
The owner, on the storage bill: "let's just go with 30 days", by itself every day. `trending-shrink-daily` (`src/lib/trending/shrink.ts`
the rule, `shrinkRun.ts` the work) makes a followed profile's files lighter **at the same address** once the post is over 30
days old (the date is read from the post's id):
- a reel `<post>.mp4` becomes its full-length 360p version, the `<post>_p.mp4` the agency's importer writes beside it; the
  `_p` file then goes (its absence = done);
- a carousel picture over 100 KB becomes a JPEG 640 px wide, always under 100 KB (its size = done).

**Kept in full quality:** a post saved by anyone, used in a run (`params.originals`), picked by the team (the Trending tab), or
shown in a tutorial. **Never touched:** covers, stills, a carousel's videos, highlights, `trends/media`, a reel with no `_p`.
If the keep list can't be read, or nothing is saved or picked, the run stops before touching a file. This is the only code
that writes under `trends/` or deletes from the public bucket. A post saved AFTER it got small stays small: its full quality
is on Instagram / TikTok only. Nothing in the database changes (an item's `bytes` keep the old number).
`npm run trending:shrink -- --list keys.csv` = the key list without changing anything; `npm run trending:shrink-golden`.

## The hub (H2, 2026-10-14) — Copy this reel, Queue (the outfit pick retired 2026-10-29, AN1) — the Copy sheet: one reel, from the lightbox
**RETIRED 2026-12-12/13 (CR1 + CR2; Bartolic's card pick "Remove it from the Lightbox": "you don't really have any
control if you just click Copy this Reel"):** the Lightbox has no `Copy this reel…`, no `c` key and no Copy sheet
(`CopySheet.tsx` deleted, CR1 #372); `Do manually in the Studio` is the one way out (desktop rail; the phone's bottom bar
in Copy's place). CR2 removed the server side: `POST /api/trending/copy-run` (the Queue) with its `GET ?id=` twin,
`POST /api/trending/copy-run/price`, `_lib/post.ts`, `src/lib/trending/copyRun.ts` (its `capOf` moved to
`studio/prepareView.ts` for Prepare), and `copyModel.ts`'s price / run-item / sheet words. What STAYS: the making part's
read `GET /api/trending/copy-run/context?id=` (For, Done, Retire, Details' Status), `trending_copies` (its rows, the
settle on a run's end, the `copies` field) and the activity words of old "Started a copy" events. What follows is the
history as built.
**Since SR3 (Studio round 11, 2026-10-31): the Copy sheet is ONE REEL, FROM THE LIGHTBOX** (`Copy this reel… ≈ $x`, 360 in
the rail, Queue → `POST /api/trending/copy-run` — all unchanged). A set on the Trending tab (and on Saved) goes through
the Studio panel instead (below, "The set bar and the Studio panel"); `Queue` for a set is retired (BRIEF decision 8) — on
the Trending tab, a profile's library (SR3 follow-up) and Saved. The sheet's set mode is REMOVED from `CopySheet.tsx` (the
rows, Remove from the set, Queue the first N, the queued-set line, the `page` placement for it; `copySheet.css`'s row rules),
and so are the set bar's `Copy n reels… ≈ $x`, `useSetPrice` and the `Queued` toast. The one-reel sheet renders byte for
byte as before. What follows describes the sheet as built in H2 (the set parts are history).
Spec: `design/handoff-trending-2026-10-14/CHANGES.md` §4 §5 §8 (direction A); plan `docs/TRENDING_HUB_PLAN.md`; brief +
notes + patch `opus5-changes/2026-10-14-trending-hub/h2/`. Pure model: `src/components/trending/copy/copyModel.ts`
(the copy table verbatim, the modes → the run item, the price, the states); golden `npm run trending:copy-golden`.
- **Tables** (`supabase/phase-ba-trending-hub.sql`, RLS select-own, service-role writes): `trending_copies` (one row per
  reel queued for a character: `run_id` = the batch's child run, `batch_id`, `outfit_mode` pick|own|none (`auto` is
  never written since AN1 — the check constraint still allows it), `outfit_id`, `pick_id` (never written since AN1),
  `note`, `status` queued → done | failed, `settled_at`) and `outfit_picks` (the retired pick's rows — nothing reads or
  writes it since AN1; the table stays, nothing dropped).
- **The outfit pick — Retired 2026-10-29 (AN1; Daniel: "We don't need the guessing of the outfits" — no outfit guessing;
  the outfit is picked by hand, the ★ default or None).** The Copy sheet's and the Studio's Auto mode, Try again, the reason
  line, the pick's cost line, the "waiting for the picks" state, `POST /api/trending/outfit-pick`, `outfitPick.ts`, the
  Costs line "Outfit picks" and the model-written wardrobe describe are gone; the app calls no model of that provider any
  more (no SDK, no key read — `npm run brand:golden`'s provider gate). The outfit is **Pick… · Own clothes · None**; the
  default (`copyModel.outfitNowOf`, the sheet's and the Studio's) is her **★ default outfit** when she has one (Pick… with
  it, "★ her default"), else **None**; a mode chosen stays, and Pick… with nothing to wear opens the Library. Queue sends
  `{ mode, outfit_id }` (a mode left out reads pick with an outfit_id, else none; `auto` is refused like any unknown mode).
  `wardrobe_items.description` is now only the line derived from an outfit's labels (docs/CHARACTERS_BULK_WAN.md
  "Wardrobe descriptions"); `profiles.agent_daily_cap_usd` capped the picks only and is read by nothing (the column stays).
  History of the pick: git before AN1, `opus5-changes/2026-10-14-trending-hub/h2/`.
- **`POST /api/trending/copy-run`** (REMOVED, CR2 2026-12-13; was `src/lib/trending/copyRun.ts`, copy-request.json's shape): `dryRun: true` = the
  price — the run route's own dry run of ONE run on the stand-in clip, folded per reel by the Run popover's maths
  (`estimateLines`; a reel over 14 s is priced on 14 s). Otherwise our copy of every reel, a reel over the clip cap
  trimmed to its first 14 s (`trimServer.trimClip`; the copy is kept), ONE `runWorkflowRoute` batch (`items` = one per
  reel, concurrency 8, note "Copied from Trending"), then one `trending_copies` row per reel (queued). The engine's
  refusals (spend guard, missing key, bad value) come back as they are. `GET ?id=` = a reel's making context (For,
  done marks, copies, Added by) — since SP-W5 2 and CR2 only at `GET /api/trending/copy-run/context?id=`.
- **The three outfit modes → the run item** `characters: [{ characterId, outfitId }]`: pick → the outfit's id (her ★
  default or the Library's); own clothes **and** none → `outfitId: null`. `character.ts` reads an ABSENT outfitId as the character's default outfit,
  so "None — no outfit reference" cannot be "no key"; the engine has no third state (Fable, H2).
- **Settle**: `runner.ts` (where a run reaches its terminal state) and `cancel.ts` call `settleTrendingCopy` (one lazy
  import each), guarded by the run's `params.note` = "Copied from Trending" — so no other run queries the table. done →
  the row flips (done / failed) and NOTHING else — Daniel, 2026-10-14 evening: "the mark Done can only be set manually, and done must be done for specific models only": the Done mark stays the user's (the For row's Done, per character), a settled copy reads `copied · run a41c` in Details and puts no mark on the tile;
  failed / cancelled → failed.
- **`POST /api/trending/mark`** `{ id, action: done|undo|retire|unretire, character_id? }` — the lightbox's For row:
  Done = our mark for the character (+ the mirror); **Retire = the agency's status done / todo** (a toggle).
- **The `copies` field** on GET /api/trending and the profile reels / posts routes (`copies.ts withCopies`):
  `[{ character_id, run_id, batch_id, status }]`, newest first; a failed read leaves it off.
- **The lightbox (Trending only)**: Details rows Platform · Region · Length · Added by · Posted · Status (`not made yet
  for X` · `queued · run a41c` · `done for X` · `failed · run a41c`), For with Done / Retire, black `Copy this reel… ≈ $x`
  (key `c`; both gone since CR1 2026-12-12 — Download original is the solid button again), Download original outline. The sheet opens over the rail (360 wide; the stage narrows, i off); Esc / the
  back chevron return to Details; the arrows keep it open and re-target it (the note is per reel; the default outfit
  follows the reel's For character). Phone: the bottom bar, the details sheet, the sheet at top 168; the strip stays (swiping is not drawn). The Feed
  lightbox is unchanged.
- **Collapse, don't close (H4, Daniel: "so I can go back and forth with that sidebar and look at the reel again without
  losing the input info"):** the sheet's inputs (workflow, character, outfit mode, the outfit picked by hand, each reel's
  mode / hand pick / note, the removed reels) live in a module store in `useCopyData.ts` (like the prices; an outfit mode
  not chosen is kept as null — the default rule),
  keyed `set:<the reel ids, sorted>` (one set at a time) or `one:<reel id>`; the sheet reads it on mount and writes every
  change. The newest entry gives the shared settings, each reel its own note — so a set whose reels changed keeps the
  shared settings and the notes of the reels still in it, and the lightbox moving to another reel keeps the shared
  settings and uses that reel's note. Cleared: after Queue (that key), Clear / leaving Select mode (every set key), the
  lightbox closing (every one key). The set sheet's × is now the **collapse glyph** (two chevrons pointing right, 14 px,
  `aria-label="Collapse"`, title "Collapse — your settings stay"); the set bar's `Copy {n} reels… ≈ $x` reopens it as
  left; Esc collapses too; the phone's `Cancel` reads `Collapse` (both sheets — the lightbox's keeps its inputs as well).
- **The sheet's second workflow (SD1, 2026-10-15):** the workflow menu lists **Video · Wan 3.0**, then **Video · Seedance 2.5**
  (`builtin:seedance`, docs/SEEDANCE25_PORT.md) — the system workflows that copy a reel (a clip + a characters list;
  `useCopyData.choicesOf`), then the owner's; its price line is the engine's dry run folded on the reels' seconds
  (an 11 s reel: `Seedance 2.5 · 11 s × $0.30` $3.31 · the Gemini lines ≈ $0.30 estimated, ≈ $0.13 measured); a reel over 30 s is
  trimmed to its first 30 s.

## The set bar and the Studio panel (SR3, Studio round 11, 2026-10-31)
Spec: the designer's round 11 — `design/2026-10-31-saturday-studio-brief/handoff/studio-round-11/` CHANGES §4 (screens 20–23),
`RULE-actions.md` (screen 40: "actions are buttons, not underlined text"); the brief
`opus5-changes/2026-10-31-studio-round-11/BRIEF.md` decisions 7, 8, 11, 13. Log: `docs/changes/2026-10-31-studio-round-11.md`
"SR3". Pure model `src/components/trending/panel/panelModel.ts` (the words, the set's shape, the lines, Open's address);
golden `npm run trending:ui-golden` (r).
- **The set bar** (Select mode on the Trending tab; `TrendingSelect` `ActionSetBar`, the right end of header row 1, gap 8):
  the **selection pill** (30 high, `--m-glass-2` + the `--m-edge-2` ring, radius 6): the select-all icon button (26 × 26,
  `aria-label` + title `Select all 225`) · `7 selected` (12.5/600 tabular; its title the set in words — `7 reels`; a filter
  hiding some: `7 selected · 1 hidden`) · × (`Clear the selection`, `--m-mute` — Clear = Done since SP1); the **tools pill**
  (30 × 26 icon buttons, 16 px, stroke 1.8, one icon set, hover `--m-glass-3`; tooltip = aria-label, full words with the
  count): **Save to a collection** (folder-plus → the folder picker) · **Download 7 originals** · **Copy 7 ids** (the tick
  and `Copied` for 1.4 s); **Do in the Studio** — the only black button (the Studio glyph, no price — nothing is paid until
  the Studio; title `Pick where they go: Wan 3.0, Seedance 2.5, Image or Carousel`; off at .4 when nothing can go) · **Done**
  (quiet, title `Leave Select mode`). Replaced: the underlined `Select all · Clear · Save to… · Copy ids` and `Copy n
  reels… ≈ $x` (+ `useSetPrice`, removed). **A profile's library** (SR3 follow-up) draws the same bar; its tools pill adds
  AR3's **Recreate** as an icon (the picture glyph; tooltip `Recreate 2 posts with Qwen`, off as `Recreate posts with Qwen`
  with no post) — it opens RecreateSheet as before (priced there, not on the bar); the phone gives it Copy ids' room.
- **Download n originals** (`useTrendingDownload`, new — the Trending tab had no set download): our copy of each reel's
  video / each post's every file (`POST /api/trending/copy { items }`, ≤ 8 items and ≤ 60 files a call; free, reused, byte
  for byte), then one file directly or a zip made in the browser (`zip.ts zipFiles`, `trending-originals-<date>.zip`); off +
  aria-busy while it runs; Select mode stays on. (DL1's server zip takes saved reels only.)
- **Known limit:** that zip is built in the browser's memory — about 1.2 GB at most (`zipFiles` refuses past it: "export
  fewer items at a time"); a large Select all (hundreds of reels) can hit it.
- **The phone (390, not drawn):** `PhoneActionBar` — the tools as 44 × 48 outline icon buttons + the black `Do in the Studio`
  (flex 1, 48, its glyph); the summary line keeps `{n} selected` · Select all · Done (Clear left the bar — it was Done).
- **The Studio panel** (`trending/panel/StudioPanel.tsx`, `panel.css`; `Do in the Studio` opens it): where the Copy sheet
  sat — right 0, top 48, bottom 0, 360 wide, over the grid (no reflow), on round 11's denser glass **`--m-panel-2`**
  (hairline.css, next to `--m-lift`: light rgba(250,250,252,.92) · dark rgba(34,34,40,.86); round 10's `--m-panel` stays the
  popovers') with `blur(40px) saturate(1.8)`.
  Header 64: the collapse glyph (`Collapse — your settings stay`) · `Do 7 in the Studio` over `7 reels from Trending` (a
  mixed set: `5 reels and 2 posts, from Trending`). **Where they go**: a 2 × 2 `radiogroup` — Wan 3.0 · Seedance 2.5 ·
  Image · Carousel, each the door's picture (`/studio/door/<mode>.webp`, 44 × 78, `--m-lift`), its name and one line;
  picked (`--m-glass-3`, a 2 px ink ring) / can be picked / greyed (`aria-disabled`, the picture at .35, the name
  `--m-faint`, the line says why). The rule (§4.3): a reel goes only to Wan 3.0, a photo (Saved's picture) to Image, a post
  to Carousel; Seedance takes none (it makes originals from templates); the kind with the most entries decides (ties: Wan
  3.0, Image, Carousel) and only its destination can be picked; the others say how many of the set are what. **For**: the
  Copy sheet's character chips (34 high, a 26 px avatar; default: the set's For character when shared, else the
  Character filter, else the last used, else the first). The line: `Opens Wan 3.0 with the 7 reels lined up in bulk. Her
  pictures, the outfit, a note and the settings are set there, each reel shows its price, and nothing runs until you press
  Run.` Footer: `Open 7 in the Studio →` (black, full width, 40; a part of the set: `Open 5 reels in the Studio`) +
  `Nothing is paid here. Each reel shows its price in the Studio.` No outfit, no price, no batch here.
- **Collapsed** (§4.4): a bar at right 16, bottom 16, 392 × 64 — expand (`Open the panel again`) · the destination's 27 × 48
  picture · `Wan 3.0 · 7 reels` over `for Elena/Valentine` · `Open in the Studio` (black, 34). The set bar stays usable.
  Esc collapses an open panel; Esc again leaves Select mode.
- **The picks persist** in the H4 store (`useCopyData` — `dest` added to `SheetInputs`, with `charPicked`) under the set's key
  (`set:<ids sorted>`): collapse and reopen, or change the set, and they are as left; **Open** clears that key, ends Select
  mode and goes — **Wan 3.0**: `/studio/wan?reels=<ids in the set's order>&for=<character>&src=trending` (the bulk — SR4;
  one reel: `/studio/wan?reel=<id>&for=` — the single screen); **Image / Carousel**: ONE photo / post
  (`/studio/image?photo=trending:<id>[#n]`, `/studio/carousel?photo=trending:<id>`) — a set of several opens the first
  this round (the line: `One post at a time for now: opens the first of the 3.`).
- **The phone:** the panel's body in the shell's bottom sheet (its Done reads `Collapse`; the picks stay); no collapsed bar.
- **The Trending tab picks posts too** (SR3 follow-up — the handoff's screen 22 is a mixed set from Trending): Select takes
  what a library takes (`recreateModel.libraryPick`: a reel with its video, a post whose slide 1 is a picture; a post opening
  on a video stays unpickable) — the hover box, the hold, the paint and Select all follow; a mixed set reads `5 reels and 2
  posts, from Trending` and Wan 3.0 leaves the posts out. Saved adds pictures and outputs (docs/SAVED.md).

## Account types (AT1, 2026-10-16)
The agency's spec, verbatim: `docs/agency/ACCOUNT_TYPES_SPEC_2026-10-16.md`. Brief, notes and patch:
`opus5-changes/2026-10-16-account-types/`. Built from the spec in Hairline, with no designer round (Daniel's call).
Read-only toward the agency.
- **What it is**: an account type is the agency's category of accounts used as inspiration ("viral seedance reels",
  "Biker girl"). Each holds its accounts and the models that use it. `GET /api/v1/account-types` answers the whole list
  (21 on 2026-10-16, all US). `/api/v1/profiles` now also sends `account_types: [{ id, name }]` on each profile.
- **Tables** (`supabase/phase-bd-account-types.sql`; select for signed-in users, writes service role only):
  - `trending_account_types`: pk = the agency's uuid (unchanged by a rename). It holds `position`, `models`,
    `notion_url`, `profiles` (as received), `links` (links_not_imported), the agency's stamps, `seen_at` and `raw`.
  - `trending_profiles.account_types` (jsonb, null = not sent).
  - `trending_sync` has a new kind, `account_types`.
- **Sync** (`src/lib/trending/accountTypes.ts`):
  - The answer is read defensively. A type without a uuid id is skipped with one log line, and a bad handle is dropped.
  - `planAccountTypes` upserts by id and **deletes the ids a full answer no longer carries** (the spec's rule). An answer
    without the list deletes nothing. **SY1 (2026-10-31): the delete is retired** — a type no longer listed gets
    `removed_at` (phase-bv), under the 50 % guard, and comes back when listed again; every reader leaves a removed type out.
  - Every sync writes one `trending_sync` row (counts, `cursor = { deleted, skipped, synced_at }`, the words on a failure).
  - The Trigger schedule `trending-account-types` (`src/trigger/trendingAccountTypes.ts`) runs every 10 minutes, one at a
    time. **RETIRED by SY1 (2026-10-31)**: the agency now pushes `account_type.updated / .deleted`, and the hourly mirror
    reconciles the whole list (the section's own refresh, below, stays).
  - The daily reconcile's profiles step stores `account_types` (`store.profileColumns`).
- **Refresh when opened**: `GET /api/trending/account-types` → `source.accountTypes()`.
  - Store source: `accountTypesFresh`. When the table's newest `seen_at` is older than 10 minutes, it syncs first. Only one
    sync runs per instance (a second caller joins it), none while another instance's unfinished sync is under 30 s old,
    and agency calls have a 15 s timeout. A failed sync answers the table as it is.
  - Agency source: reads live. Mock: a fixed list of 3.
- **Profiles' tags**: the stored `profiles()` joins the account-types table by network + handle, unioned with the ids
  `/profiles` named, and takes the names from the table. A rename or a delete therefore shows on the tags as fast as in the
  section. If the table is empty, `/profiles`' own list is used.
- **UI** (`TrendingAccountTypes.tsx`, `trendingModel.ts` "Account types"):
  - A third scope: Trending ∣ Profiles ∣ Account types (`?view=types`). The phone's second bar has the same three.
  - Meta: `{n} account types · {m} accounts` (the types counted once per name, the distinct accounts
    across them).
  - Filter row: Country `All ∣ US ∣ FR` (`country`), Model ▾ (`model` = the agency's spelling; one row per character when
    D14 maps it), the search (`q`, a name or an @handle, client-side) and the count. `type=<id>` shows one type, opened
    — any market's id does (merged by name, below) — with an Account type ▾ to change or clear it.
  - **One block per name (2026-12-21, `typeBlocksOf` / `mergeTypes`)**: Country = All shows each type once, with the
    accounts of every market (one listed in two markets = one card), each card
    with its market's flag after the @handle (the flag alone, no code); a country shows that market's accounts alone. Its All
    content follows: every market, or that one. A block opened stays open when the Country changes. No country headings.
  - Blocks start closed. The favorites come first, then the others by name (below).
    Header: chevron · name · `{n} accounts · {reels} reels` · model chips (our character's when mapped) · `Notion ↗`.
  - Cards look like the Profiles cards and add a status chip: ready = none; `downloading` and `not followed` are muted.
    `in_notion: false` adds a muted `removed`.
  - An account in `/profiles` takes its counts, avatar, name and status from there (the spec). A `not_followed` card is
    not clickable. Any other card opens the library, whose crumb goes back to Account types.
  - Profiles: tags on each card (and in a library's crumb). A tag opens `?view=types&country=<its market>&type=<id>`
    (that type alone, that market's accounts; Country = All adds the other markets'). An Account type ▾ filter (`account_type=<id>`) is on the
    row and in the phone sheet.
  - **One entry per name (2026-12-21, `lib/trending/typeChoices.ts`)**: the CRM keeps one record per market, each with its
    own id. Every Account type list merges them by name (trimmed, case aside); picking one filters across every market,
    Region / Country then narrows. The URL keeps one id (the choice's smallest); any market's id resolves to the choice.
    The CRM's feed `type=` merges the same way (same group or name). An id no loaded choice has filters alone, as before.
  - **Favorites first (2026-12-21, `compareTypes` in `typeChoices.ts` — the one order)**: the owners star and order their
    favorite types in the CRM; the Lab mirrors them, read-only (no star button here). Every list of account types shows the
    favorites first by `position`, with a small ★ (`FavStar.tsx`), then the others by name, case aside: Account type ▾
    (« Favorites » heading, a line under them), the phone's chips, the Account types view, the tags on
    a profile card and in a library's crumb. A merged name is a favorite when any market's record is.
    - `favorite: boolean` on the CRM's account type has **no column**: the row is stored whole in `raw`, and
      `ACCOUNT_TYPE_COLS` reads it back as `favorite:raw->favorite`. Absent or anything but `true` = not a favorite. A
      change of it counts as a change in `planAccountTypes`; the webhook writes it with the row.
    - A profile's `account_types` ref carries `favorite: true` + `position` only when its type is one (`favoriteOf`): the
      stored source joins them in `profileTypesOf` (no extra read). The live agency source reads `/api/v1/account-types`
      beside `/profiles`, holds it 10 minutes, and waits at most 1 s for it (late or failed → by name, no ★).
  - US1 (2026-12-17): Profiles has the same search box (`q=`, a profile's @handle or name, client-side — the strip's
    Search palette's rule) on the row and in the phone sheet; Enter opens the first card it leaves. The Studio's
    Trending (the Hub embedded) has it too, so a username is found there without leaving the Studio.
  - Empty states: "No account types yet" / "Nothing matches".
- **MCP**: `list_account_types {country?, model?, full?}` returns the table, compact.
- **Goldens**: `trending:store-golden` (i), `trending:ui-golden` (l), `mcp:read-golden` AT1. Walk:
  `design/showcase/hairline-at1-walk.mjs`.

## Do manually (M1, 2026-10-16 → ST1, 2026-10-17)
The lightbox's `Do manually in the Studio` (under Copy this reel…; the phone's details sheet) opens
`/studio?mode=video&reel=<id>&for=<character>` — it asks nothing (a carousel post → Carousel mode); see docs/STUDIO.md.
**PI1 (2026-10-28 — Daniel: "they must be done manually in studio by themselves"):** on a post the row opens the picture
you look at — `/studio?mode=carousel&photo=trending:<id>#<n>` (n 1-based; the Studio reads `media[n − 1]`; it opened slide 1
before). The lightbox item carries `post` ({ id, index 0-based, of } — every slide of a carousel, a single photo too), so
a post's FIRST slide and a single photo get the row too (they had none: the walk's first key has no `#`). A video slide:
no row (Carousel mode takes a picture). A highlight's story: as before.

## Saved (SV1, 2026-10-19)
`Save to…` in the lightbox (under Do manually) and on the set bar puts reels into the user's own folders — pointers to these
rows, nothing copied; a saved reel's tile wears a bookmark (the answers' `saved` count). The tab, the picker, the MCP: docs/SAVED.md.
**PI1 (2026-10-28):** on a post's slide Save to… offers **This picture** (default) · **Whole post** — a picture saves by
itself as `<id>#<n>` (1-based), its own pointer; the bookmark counts the folders holding the post or any picture of it.
Trending's grid picks whole posts (a profile's Posts; since SR3 the Trending tab too) and reels — a single picture is saved
from the lightbox.
Recreate keeps its slide-1 rule.

## Recreate (AR3, 2026-10-24)
Daniel: "when you go on profiles … a bunch of posts … select multiple … recreate images with Qwen in bulk … I won't really
be using this but it just needs to be an option." Brief + notes + patch: `opus5-changes/2026-10-24-adam-review/` (BRIEFS.md
"AR3", `ar3/`). No designer round — Hairline's own parts (the set bar, the Copy sheet's material). Walk:
`design/showcase/ar3-walk.mjs` (dry run only), shots `design/showcase/ar3/`.
**SR3 follow-up (2026-10-31):** the library's bar is the rule's (above, "The set bar and the Studio panel"): Recreate is an
icon in its tools pill (`Recreate 2 posts with Qwen`), `Copy … reels` and its price are gone (the set goes through the Studio
panel), and the Trending tab picks picture-first posts too. The bullets below are AR3 as built.
- **Select on a profile's Posts.** A library's Select mode now works on Reels AND Posts with ONE selection per library
  (Reels ↔ Posts keeps it; Highlights leaves the mode). A post is pickable when its slide 1 is a picture
  (`recreateModel.recreatable` — a post opening on a video, or with no media, is dimmed); the Trending tab's rule is
  unchanged (reels only). Copy … reels and its price take the set's reels only; Save to… and Copy ids take the whole set.
- **Select by the box** (VT2, 2026-10-25 — Daniel's change A; docs/HAIRLINE_2026-10.md §10): the Select button is gone
  (the filter row and the phone's bar); on the desktop a tile the view could pick shows Select mode's checkbox on hover (the
  region code moves over) — a click on the box enters the mode with it picked, the picture still opens; the phone enters by
  the hold. Done sits at the set bar's right end (the phone: the summary line's), Esc and Clear leave too.
  The Sound toggle is gone: reels play at the app's one volume (`src/lib/ui/volume.ts`), set by the sound button in the
  floating control (shape · − · + · sound; the phone: Filter · sound) — the header holds no tools any more.
- **Press and hold** (HS1, 2026-10-25 — `src/lib/ui/useHold.ts`): 450 ms held still on a tile the view's Select could pick
  (the Trending tab: a reel; a library's Reels / Posts: a reel or a picture-first post; Saved: a reel) enters Select mode
  with it picked; in the mode a hold is a click (a toggle). A carousel on the Trending tab / a video-first post: no hold
  (its release is its ordinary click). Highlights and Profiles have no mode: no hold. A touch press that moves > 8 px:
  nothing (a scroll).
- **Drag to keep selecting; the empty set leaves the mode** (SP1, 2026-10-25 — `src/lib/ui/useHold.ts` `usePaint`): a
  MOUSE press on a pickable tile's picture (or its box) that moves past 8 px paints — the first tile takes the opposite of
  its state (out of the mode: the mode on with it, as the hold), every pickable tile whose picture the pointer then enters
  takes the same (never toggled back, each once; a carousel on the Trending tab / a video-first post skipped), the
  release ends it, its click swallowed (no lightbox). Touch: unchanged. The mode is on only while something is picked:
  unpicking the last tile (a click on its box, a paint, Clear — the phone's too — the Copy sheet's last ×) ends it at
  once (the set bar goes, the hover boxes are back); Select all keeps it. Walk: `design/showcase/sp1-walk.mjs`.
- **The verb `Recreate {n} with Qwen…`** (n = the posts in the set): on the Posts tab it is the black one (Copy … reels
  drops to an underlined text verb); on the Reels tab an underlined text verb before the black Copy. Reels are never
  recreated: a mixed set says `1 reel skipped`; reels alone → disabled, "reels go through Video". With no skip, the verb
  shows the price. The phone: the Posts tab's action bar = Clear · Save · the black Recreate (the words under it).
- **The sheet** (`RecreateSheet.tsx`, the Copy sheet's `page` placement — 440 under the strip; the phone at top 56): the
  posts (slide 1 of each, ≤ 50 a run — the copy route's batch), ONE character (radio chips; default = the posts' shared
  For character → the Character filter → the last used → the first with a face), her pictures for Qwen 2.1 shown, not
  picked (the character step's own rule — `pickAsset` for the qwen21-bfs consumer: the ★ unless a picture is tagged for
  images / Qwen 2.1; Face · Body · Expressions; a character with no face → "Qwen 2.1 needs a face picture…", Run off),
  Steps 80 · Batch 1 fixed (shown, not editable), the prompt written per post by Gemini 3.8 Flash (nothing to type — a
  result's Open in the Studio edits one), the price, Run. AR1's per-role picker is NOT inline (it lives in the Studio,
  AR2's zone); she keeps the post's clothes (`outfitId: null`, the Studio's "None").
- **The price**: the run route's dry run of ONE run (`builtin:image` on a stand-in photo, 80 / 1) folded × n by the Run
  popover's maths — `Qwen 2.1 · n × $0.064` + `Gemini 3.8 Flash · n × $x`, "estimated" (both the app's; QP1 quotes model
  steps only). The engine prices the writer at its 8192-token ceiling ($0.0307 a post on 2026-10-24), so the estimate
  sits above the measured ≈ $0.003–0.004.
- **Run** = two calls from the page: `POST /api/trending/copy { items: [{ id, media: [0] }] }` (slide 1 of each onto our
  storage — the store's copy when it landed, else the per-user copy; the run route takes only our pictures), then ONE
  `POST /api/workflows/builtin:image/run { inputs: { characterId, refAssets: { face, body, expressions }, outfitId: null,
  steps: 80, batch: 1 }, items: [{ photo }…], characterId, concurrency: min(3, n), note: "Recreated from Trending" }` —
  no `prompt` (the writer runs per item). One batch, n children. Then the sheet closes, the mode ends, a toast
  ("2 pictures running · follow them in History" + Open History).
- **Marks**: none. The copy path (`copy-run`) sets no Done mark either (Daniel 2026-10-14: Done is set by hand only) —
  and no `trending_copies` row is written (those are the reel copies' settle records, guarded by their own note).
- **The Feed**: a bulk Image run's swap rows now join their batch (`jobsView.groupRuns` — a swap row whose child run has
  a parent; until AR3 every swap row stood alone): the pictures together at the newest one's place, in item order, the
  batch's ids (`ab3c/p-001`…), a "Run ab3c" section By run — the carousel group's rule. History lists the batch with its
  items as any bulk run (no change there).
- **MCP**: unchanged (`run_workflow builtin:image` with `items` already does this).
- Goldens: `trending:ui` (n) · `feed:ui` (q) · `workflows:routes` AR3.

## Agency voices (VO1, 2026-11-01)
The agency CRM's model voices (cloned per model; they never leave its account) — contract
`docs/changes/2026-11-02-agency-voices.md`, brief + notes `opus5-changes/2026-11-01-agency-voices/`, log
`docs/changes/2026-11-01-agency-voices-vo1.md`.
- **The endpoint (theirs):** `GET /api/v1/voices` with the trending bearer → `{ voices: [{ model, market, voice_id, voice_name,
  tags, note, sample_url, updated_at }], tones, max_chars }` — one row per voice (a model may have several; `tags` / `note` say
  when to use each); `sample_url` = a clean ~5 s MP3 on the agency's media host (`…workers.dev/o/voiceovers/samples/<voice_id>.mp3`,
  public, stable). 3 voices on 2026-11-01: Anna ("Anna Lush"), Elena, Valentine ("Valentine v2").
- **The reader** (`src/lib/trending/agencyVoices.ts`): `readVoices` checks every row (strings, `tags` an array of strings,
  `note` a string or null, `sample_url` https on the agency's media host or our storage — `isPlayableSample`); a row that
  fails (or repeats a model + voice_id) is skipped into ONE line `agency voices: skipped N of M (…)`. `voicesForNames(voices,
  agency_names)` = the voices whose `model` is one of a character's agency names (case aside, trimmed), the listing's order.
  The module imports nothing of `agency.ts` (the Characters page imports its pure parts); the fetch restates agency.ts's 15 s
  and error words; the bearer is read inside the call only.
- **The hour cache:** `agencyVoices()` reads the listing at most once per `AGENCY_VOICES_TTL_MS` = 1 h per server instance
  (the contract: the agency makes each sample lazily, one call per voice the first time); callers that arrive while a read
  is out share it; a failed read is never kept; the agency not configured → `{ voices: [], source: "mock" }`, no call.
- **Ours:** `GET /api/trending/voices` (session) → `{ voices, as_of, cached, source }`, `Cache-Control: private, max-age=300`;
  the agency's failures → 502 / 504 as `agency-names`. Nothing on the server fetches a sample (display only: the browser plays it).
- **The Characters page:** `useAgencyVoices()` — one GET per page mount; a failure = no voices (no toast). A character's Voice
  section shows one tile per matching voice (`voice_name`, the `note` when given, a native `<audio controls preload="none">`
  only for a sample on an allowed host — since CH1, 2026-11-05, a waveform player instead: `docs/CHARACTERS_BULK_WAN.md` "The
  Character page (CH1)") under "Voice from the agency — the sample, as the agent and the video workflows will
  use it"; no match → D7's empty "Add a voice" tile, unchanged. The cards' chip: "Voice" (one) / "Voice · 2" (several) /
  "No voice". The phone stacks the tiles.
- **Parked — VO2** (the Seedance templates round; `docs/TO_IMPLEMENT.md`): "Her voice" (the sample into Seedance's `@Audio 1`
  slot) and "Say this…" (`POST /api/v1/voices/speak`), an MCP `speak_as`. No `/speak` call anywhere in VO1; no MCP tool.
- **Golden:** `characters:ui-golden` (a) + (k).

## Trend Hub both ways (TH2, 2026-11-01)
Adam (the agency's contract `docs/changes/2026-11-01-trend-hub-two-way.md`, live on the CRM): "modify one, the other shows exactly
the same". Daniel: "go". Trend Hub stays the single source: an edit made here is sent to Trend Hub's own routes **as the person who
made it**, and comes back by the mirror (the `item.*` webhook within seconds, `/api/v1/sync` hourly). Brief + notes + patch:
`opus5-changes/2026-11-01-trend-hub-two-way/`; one page: `docs/changes/2026-11-01-trend-hub-two-way-th2.md`; migration
`supabase/phase-bw-agency-connections.sql`. No new env name, no MCP change (92 tools).
- **The connection** (`src/lib/trending/hubOauth.ts`): OAuth 2.1, authorization code + PKCE S256, the PUBLIC client `ascensuslab`,
  scope `trends`, resource `<CRM>/api/trends`; the CRM = `TRENDING_API_URL`'s origin. Settings › Trend Hub › "Connect my CRM account"
  (ST1, 2026-11-05 — on Costs before) → `GET /api/agency/oauth/start?return=/settings%23hub` (session; none → 302 `/login?next=/settings`) → a fresh verifier + state sealed into ONE cookie `rs_hub_oauth`
  (httpOnly, SameSite=Lax, Path=/api/agency/oauth, 10 minutes, Secure in production; `encryptKey` of `{ state, verifier, returnTo,
  at, uid }` — the callback saves only for the user who started) → the CRM's `/oauth/authorize` → its sign-in + consent → back to the FIXED callback
  `https://www.ascensuslab.com/api/agency/oauth/callback?code&state&iss` (`${BRAND.appUrl}/api/agency/oauth/callback`). The callback
  checks the session (none → 302 `/login?next=/settings` — ST1; `/credits` before), the cookie (single use — cleared on every answer), `state` = the cookie's,
  `iss` = the CRM's origin, the CRM's own `error` (`access_denied` = no « Ascensus Lab » switch on the person's CRM account), then
  exchanges the code (`POST /api/mcp/oauth/token`, form) and saves the pair (a pair it cannot save is revoked at the CRM) →
  `/settings?hub=connected | denied | failed#hub` (ST1, 2026-11-05: the box is on Settings; the default `returnTo` is
  `/settings#hub` — a sign-in started on Costs before the deploy still comes back to its sealed `/credits?hub=…#hub`, which Costs sends on to
  `/settings?hub=…#hub`: `costsModel.settingsRedirectOf`).
  `returnTo` is a same-origin PATH only (`safeReturnTo`). **The CRM refuses any other callback: the dance cannot be completed from a
  dev server** (a dev callback is Adam's to register).
- **The middleware.** Start (Settings' link — Costs' before ST1) and the callback (back from the CRM) are top-level GETs; without a session the
  middleware's JSON 401 would be a dead end, so they are the two "browser-navigation /api paths"
  (`crossSite.isBrowserNavigationApiPath`) that reach their route without a session — each route checks it itself (none → 302
  `/login?next=/settings`). Neither is a machine path: the cross-site rule and the legacy-host redirect still apply.
- **The tokens** (`src/lib/trending/hubConnections.ts`; table `agency_connections`, phase-bw — one row per user, RLS on, zero
  policies, service role only): both tokens encrypted with the key secret (`src/lib/secretBox.ts` — the provider keys' cipher, moved
  out of `providerKeyStore.ts` unchanged); never in the browser, a log line or an error. Connecting again OVERWRITES the row and revokes
  nothing (Fable, 2026-11-01: until Adam says whether the CRM's revoke cascades to every token of the person for our client, a
  revoke could kill the new pair — the old refresh token dies by the CRM's 30-day idle limit); the CRM is asked to revoke only on
  an explicit Disconnect (best effort, then the row is deleted) and for a fresh pair the callback could not save. A row whose ciphertext does not
  open under this server's key secret (the dev server shares the production database) reads as not connected HERE and is never
  touched from here.
- **Refresh with rotation, safely.** `withHubToken(admin, userId, fn)` refreshes FIRST when under 60 s is left. The contract: the
  old refresh token dies with a refresh and REUSING it revokes the connection — so it is sent once only: one refresh per person per
  server instance (shared), and across instances a lease (`updated_at` set 20 s ahead while the row still holds the token read; the
  others poll ≤ 10 s for the new pair); the new pair is written by compare-and-set (`… where refresh_ciphertext = <old>`) — 0 rows →
  re-read and use the winner's pair. A refresh answered `invalid_grant` / 400 / 401 → `revoked_at` + `last_error` → not connected;
  the CRM down → 502 / 504, nothing revoked. A call answered 401 → one refresh + one retry; a 401 after a fresh token (the person
  switched off in the CRM) → revoked. `last_used_at` after a call that went through.
- **The writer** — `POST /api/trending/hub { path, method?, body }` (session; the cross-site rule) → ONE call to Trend Hub with the
  person's bearer, the body as sent, the answer as the CRM's. The allow-list (`src/lib/trending/hubCalls.ts`, pure): the four paths
  of the contract §2 and exactly their actions (POST), PUT only on `/api/trends` (add by link: `{ links, team?, note? }`),
  `list: "track"` never, ≤ 16 KB, `ids` ≤ 200, `id` / `typeId` / `model` / `market` strings ≤ 200; an unknown field is not refused
  (the CRM validates) → else 400 "Not a Trend Hub call this app makes." The mapping (`src/lib/trending/hub.ts`): no live connection →
  **428** `{ error: "Connect your CRM account on Settings to edit Trend Hub.", code: "no_hub_connection" }` (ST1; "on Costs" before); the CRM's 4xx → the same
  status with its own words (≤ 300); its 5xx → 502, a timeout (15 s) → 504, unreachable → 502 (agency.ts's words); not configured →
  503. One audit line per call: `trend hub: <user id> <path> <action> → <status>`. The first UI on it is **Add** in Trending (reels view; `AddTrendsDialog.tsx`, 2026-11-27): paste links → the PUT above; not connected → the dialog says so with "Open Settings". The other TH3 surfaces are still to come.
- **Today's two edits as the person** (`POST /api/trending/mark` → `hub.ts markTrend`): with a live connection, Retire / Unretire →
  `/api/trends { action: "done" | "undone", id }` and Done / Undo for a character → `{ action: "doneModel", id, model: <the
  character's agency name, as marks.ts resolves it>, done }`; OUR `source_marks` are written as today. Not connected — or the
  connection gone between the check and the call — **exactly today's path** (the app key's PATCH through `getSource`), never a 428
  here. The answer gains `via: "hub" | "app"`. Trend Hub's refusal: Retire answers its status + words; Done keeps our mark and says it
  in `agency` (as today). In store mode the row's `status` / `models_done` are written right after Trend Hub's yes — the same
  write-through today's path makes (`stored.ts`), so the lightbox's re-read shows the change at once; the webhook's version (a new
  etag) overwrites it within seconds and the hourly mirror heals a lost one. The MCP's `mark_done` / `mark_trending` keep the app's
  path (a follow-up — `docs/TO_IMPLEMENT.md`).
- **Settings** (`src/components/costs/HubConnectBox.tsx`, under the Claude connector; `/settings#hub` — ST1, 2026-11-05: on Costs,
  `/credits#hub`, before; since SR1, 2026-12-15, the Trend Hub CARD in Settings › Connections — its words: `docs/SETTINGS.md`
  "Connections"; the text below is ST1's box): "Trend Hub" · one line of state
  (Not connected / Connected since <date> · as the account you signed in with / The connection expired — connect again) · "Connect my
  CRM account" (a plain link, a full navigation) or "Disconnect" · "Edits you make on Trending are sent to Trend Hub under your name.
  Only CRM accounts with the Ascensus Lab switch can connect." After the sign-in, one line: "Connected." / "Trend Hub said no: your CRM
  account has no Ascensus Lab access — ask Adam." / "The connection failed — try again." (the query leaves the URL). The 428 words for
  the edit surfaces: `trendingModel.ts` `TR_COPY.hubConnect` + `hubRefusalToast`, `useCopyData.ts` `toastHubRefusal` (the toast's
  action "Settings" opens `/settings#hub`).
- **Linked automatically** (HA1, 2026-11-28 — Adam; `src/lib/trending/hubAuto.ts`, `docs/changes/2026-11-28-hub-auto-link.md`):
  a signed-in person's top-level page load in a browser with no `rs_hub_auto` cookie goes once through the same trip silently —
  the middleware 302s to `/api/agency/oauth/start?silent=1&return=<path+query>` (a document load only: never /api, the auth pages,
  /_next, a file, an RSC fetch or a prefetch; no database call), the start adds OIDC `prompt=none` + `login_hint=<the PERSON's Lab
  email>` to the authorize URL, and the CRM answers at once, never with a screen: a code (→ saved exactly as a button connect, back to
  the page with no notice), `login_required` (no CRM session in this browser, or its email ≠ the hint), `access_denied` (no CRM account
  / no Trend Hub / the switch off) or `interaction_required`. `rs_hub_auto` (Path=/, httpOnly, SameSite=Lax, Secure in production):
  `connected` 30 days (also after a button connect) · `tried` 1 day (set on every try, so nothing loops; also `login_required` and a
  start that could not try — not configured, not the callback's host, no email) · `tried` 7 days (any other CRM answer or failure) ·
  `off` 365 days (Disconnect — never relinked automatically in that browser; the button still works; also a client account,
  `@clients.ascensuslab.com` case-blind, sent straight back from the start: its email never travels to the CRM). The email match is the CRM's:
  its token answer carries no email. Server-to-server linking on the email alone stays refused (2026-11-01). Golden: `hub:golden` M.
- **Who can connect** (the CRM's per-member « Ascensus Lab » switch, Team › access): on by default for Adam and the Managers. Daniel's
  CRM account is a Specialist — Adam switches it on. Switched off later → the next call 401 → revoked → connect again. The CRM records
  the edit under the person's name where it keeps one (done by, note by …) and the webhook brings it here. Since HA1 (2026-11-28) a
  person whose Lab email has such a CRM account, signed in to the CRM in the same browser, is linked on their next page load without
  a click; the Settings box says so ("Linked automatically when your Lab email has a CRM account with the Ascensus Lab switch (not
  after a Disconnect).").
- Golden: `npm run hub:golden` (the cipher, PKCE, the URL, the way back, the tokens' rules on a fake table, the mapping, the
  allow-list, the mark route's choice, the Settings box, the words, the routes, the migration; M — HA1: the auto-link's rules, the
  middleware on a signed session, start / callback / Disconnect driven offline); `hardening:golden` (C, TH2: the callback through the
  middleware; HA1: no session → /login, never the start).

## Engagement (EN1, 2026-12-05)
The agency CRM sends `stats` on every item (API, `/sync`, `item.*` webhooks; refreshed hourly for an item's first 10 days):
views, likes, comments, shares, saves, followers, `posted_at`, `engagement_rate` ((likes + comments + shares + saves) / views),
`measured_at` — each nullable. **No column:** it lives in `trending_items.raw` and comes back through `shape.readItem`
(`readStats`; `TrendingItem.stats`). The writer reads `stats:raw->stats` and counts new numbers as a change (`planItem`); the
CRM must change the item's etag with them. The page: a tile line (views · likes · comments), the lightbox's Info rows (Views …
Posted, each only when known), and a Sort (Newest · Most views · Most likes · Best engagement, `?sort=`, Trending + a library's
Reels / Posts; no number → last). `docs/changes/2026-12-05-trending-engagement.md`.

## Open
Adam: confirm the `models_done` PATCH contract; make `not_done_by` filter (ours is behind `NOT_DONE_BY_FILTER = false`);
CORS on the media host (then zips go direct, no copy); profiles "mark as posted" per model.
Ours: the page reading the store's pushes instantly (T1 stores them; the page still polls); a Studio › Video single-clip hand-off.
Highlights: titles repeat (coral.sharon's three are all "Highlights") → file / zip names repeat across blocks (the browser numbers
them) — Daniel's call whether to add the highlight's id; a highlight's stories as a Bulk hand-off (not asked).

## OFM tile preview, Trending sort, posted window (OF1, 2026-12-05)
`?tile=ofm` (Trending, a library, Saved; only in the URL — the pages keep it on every rewrite) draws the OFM-style tile:
everything on the 9:16 media — « 1 day ago » top-left, Mute / Download / Open original + the select box top-right, views ·
likes · comments stacked bottom-right, « ↗ 661x » (the CRM's `stats.viral_multiplier`; Best engagement → the rate) and the
network « @handle » bottom-left, the sound line under them (`stats.sound`). `TrendingStats` carries `viral_multiplier`,
`author_median_views`, `sound` only when sent. Sort gains Trending (the multiplier; while none is sent, views per hour since
posting — its tooltip says so); a Posted window (Past day / week / month / All time, `?window=`) on `stats.posted_at`, else
the day it was added. `docs/changes/2026-12-05-trending-ofm-tile-preview.md`.

## Underperforming (TU1, 2026-12-05)
A multiplier below 1 reads « ↘ 0.4x » (two decimals below 0.1; never « 1x » under 1) on the `--m-red` tint, tooltip « Views ÷
this account's usual views — below its usual reach » (mix and `?tile=ofm`). Sort « Underperforming » (after Trending,
`?sort=underperforming`): the multiplier low to high, none last, no fallback. `docs/changes/2026-12-05-trending-underperforming.md`.
**TB3 (2026-12-05):** Underperforming and Best engagement removed (an old `?sort=underperforming|engagement` reads as
Trending). The Sort = Newest · Trending · Most views · Most likes. Trending ranks by `trendingScore` = m × clamp(√(e ÷ E),
0.7, 1.3) — the multiplier nudged by the reel's engagement against the list's median. The badge shows m in its TB2 tier
colour; its tooltip is the tier's short label (« Viral · top performer » …); the Sort's hint « Hottest reels first ».

## Mix tile preview (MX1, 2026-12-05)
`?tile=mix` (same places as `?tile=ofm`, same URL-only flag — `tileFlagOf`): EN1's tile unchanged (region + who added it,
length, network glyph, @handle + Open original under the media) minus the numbers line under it; OF1's stacked views ·
likes · comments bottom-right on the media (Done / Queued under them) and OF1's « ↗ 661x » top-left under the region row
(Best engagement → the rate; none → nothing), our character's chip under it. `docs/changes/2026-12-05-trending-mix-tile-preview.md`.
**MX1b (2026-12-05, validated by Adam): the mix tile is the default** (Trending, a profile's Reels / Posts, Saved; not the
Studio's right side) — `?tile=ofm` stays a preview, `?tile=mix` a no-op alias. OG1's ✦ use badge: on the mix tile the corner
under the numbers column (the column moves up), on the OFM tile top-right under the icons — never over a number.
AM2 (2026-12-14): its number = the finished generations the click shows (`docs/changes/2026-12-14-am2-made-outputs.md`).

## All content — the feed route (TH-AC1, 2026-12-06; the CRM's order since TH-AC1b, 2026-12-06)
Followed profiles › All content: every Reels (or every post) of the followed profiles of a market, ONE list in one order,
page by page. The ORDER comes from the CRM's `GET /api/v1/profiles/feed`; the page's items from the Lab's store. Pure side
`src/lib/trending/feed.ts`; the CRM client `agency.ts agencyFeed`; the store's page `stored.ts feed`; the route
`src/app/api/trending/profiles/feed/route.ts`; the UI reads it.
- **Why the CRM** (TH-AC1b): TH-AC1 ordered the whole list in the store (every row of up to 100 handles a read,
  `in(...)` + order + 1 000 at a time, `raw->stats` from each) — in production (500 profiles, ~133k Reels, ~34k posts) it
  hit Supabase's statement timeout (57014, ~8.8 s) and was reverted. The CRM already orders that list for its own All
  content (same index / sort / cache, warm ≈ 0.5 s, cold up to ≈ 6.3 s), so the Lab asks it for one page at a time.
- **`GET /api/trending/profiles/feed`** (session auth, as the per-profile routes) `?country` (2 letters | `all`, default all)
  `&network` (`instagram` | `tiktok` | `all`, default all) `&kind` (`reels` | `posts`, default reels) `&sort` (reels:
  `trending_now` | `trending` | `newest` | `views` | `likes` | `oldest`; posts: `newest` | `likes` | `oldest`; default
  newest) `&period` (`30` | `90` | `365` | `all` — posted within, default all) `&cursor` `&limit` (1–100, default 48; out
  of range clamped). A value that is present but not offered → 400; no agency configured → 503; the CRM's failures as the
  agency source's (401 / 403 → 502 "refused our key", a 503 is asked once more after ≤ 3 s (RT1, every agency read), then it and the others → 502 with its words, > 15 s → 504); `maxDuration` 30 s.
- **The CRM call** (`crmFeedSearch`): `team` = the country (`all` = every market), `platform` = the network, `kind`, `sort`
  (Newest = the CRM's `latest`, the others the same name), `period`, `offset` (our cursor's), `limit`. Its items are read
  by the libraries' reader (`readItems` "library", the kind's type) + `profile_handle` / `profile_network` from its
  `profile: { handle, network }`; the Reels it has no video for (`media: []`, `unavailable_reason: "link_only"`) are
  dropped as the libraries do, so `total` (the CRM's) can be slightly above what the pages list. `next_offset` → our
  cursor `f1.` + base64url `[offset, kind, sort]` (null at the end; another kind / sort's cursor reads as offset 0).
  `sorted` = the CRM's (`latest` → newest). Multiplier = the CRM's `stats.viral_multiplier` (its library multiplier,
  1 decimal; null for posts).
- **Answer** `{ items, next_cursor, total, sorted, profiles, source }`. Each item = the per-profile reels / posts routes' item
  (after `withCopies` + `withSaved`: `copies`, `saved`; `status`, `models_done`, `profile`, `profile_models` for To do / Done
  per character — `reelRowsOf` / `statusOfRow`; a reel's ↗ / ↘ multiplier in `stats.viral_multiplier`) + `profile_handle` +
  `profile_network` (whose library it is listed under). `profiles` = this page's profiles by `"<network>:<handle>"` →
  `{ handle, network, name, avatar_url, country }` (the CRM's `/api/v1/profiles` object read by `readProfile`; `avatar_url`
  our copy when the store has one).
- **Store** (`stored.ts feed`): the CRM's page, then in parallel the page's rows by id (`rowsInOrder` → `itemOut` as a
  library's page: our media / copies, the To do / Done marks, the profile's current `models`) and the page's profiles
  (`trending_profiles`: avatar copy, models) — **1 CRM call + 2 store reads a page**, no cache, no whole-list read. Items
  keep the CRM's order and the CRM's `stats` (the numbers it ordered by). An id the store doesn't hold yet (the mirror's
  lag), or holds with no readable file, = the CRM's item as read. The rows read ask for their copies (`askFor`), as a
  library. **Agency** (no store) answers the CRM's page as it is. **Mock** composes it from its per-profile libraries
  (`composeFeed` / `planFeed`, read whole; `period` as the CRM's). No migration.
- **The UI** (`TrendingContent.tsx`, `useAllContent` in `useTrending.ts`, the pure side in `trendingModel.ts`): the tab's
  switch « 👤 Profiles · N » ∣ « 🎞 All content » — a pushed view each (`view=profiles` ∣ `view=content&network&country
  [&kind][&status]&character[&sort][&window]`), the side kept in localStorage `rs.trending.followed` (the Profiles tab
  opens on it); network + Region carried both ways. The grid is a library's (TrendingReels `library`): the server's order
  stands when `sorted` is the Sort asked, Status / Character / Posted filter the loaded items (Posted asks the CRM's
  `period=30` for every window but All time, so the pages aren't sparse — Past day / Past week are cut here, Past month
  is a no-op here); read on by itself to 300
  items (48, then 100 a page) and while the filters leave < 48, more on scroll. A card's chip (face · glyph · @handle) →
  that profile's library (`network` named; kind / status / character / Sort / window carried, Oldest → its default),
  « ← All content » back (the list stays loaded, the scroll is put back). 503 → « All content isn't available on this
  server. ». No highlights; Select / Download / Recreate as a library.
- Golden: `npm run trending:feed-golden` (the query, the selection, the order across profiles with their own multipliers,
  collab reels, the cursor, the page out, the mock's composition; TH-AC1b: the CRM's query, its page read — link-only
  dropped, `next_offset` ↔ cursor —, the store's page — the CRM's order, store rows first, the CRM's item when missing;
  the UI's URL, sort names, period, page merge, chip → library).

## A profile's library: the CRM's live order and stats (VL1, 2026-12-20)
A profile's Reels / posts (`stored.ts library()`, `libraryIndex`, `libraryItems`) take their stats — so their order — from
the CRM's `GET /api/v1/sync/profiles/{id}?full=1`, one call for the whole library, kept 60 s per profile (`libraryLive.ts`),
waited for ≤ 8 s; an item only the CRM holds is answered from its card; the CRM failing / slow = the store alone. Media,
copies and marks stay the store's. Detail: `docs/changes/2026-12-20-library-views-live-vl1.md`.

## « Trending now » (TH-AC2, 2026-12-06)
Adam: the CRM's sort (pathlight `1a9361b`, `lib/trends-profiles-browse.ts`), in a library (Reels / Posts) and in All
content (Reels). The Trending tab's Sort is unchanged (Newest · Trending · Most views · Most likes).
- **Score** = the Trending score worn by the reel's age: `trendingNowScore(score, postedAt, now) = score ÷ (1 + age ÷ 14 d)²`,
  age = max(0, now − posted) in days (a date to come = 0; an unknown date reads as 0 ms, as the CRM), posted =
  `stats.posted_at`, else the day it was added; `score` = `trendingScore` (m × clamp(√(e ÷ E), 0.7, 1.3)). Wear: ×1.15 at
  1 day, ×4 at 14 days, ×10 at 30 days, ×730 at a year — a 3-day 3x passes a 1-year 200x. No multiplier → last, newest
  first; no multiplier anywhere in the list → views per hour since posting, as Trending. One function,
  `src/lib/trending/libraryViral.ts` (`TRENDING_NOW_SCALE_DAYS`, `TRENDING_NOW_POWER`), used by the server's order
  (`order.ts orderIds`, sort `trending_now`) and the page's (`trendingModel.ts sortRows`, when the source did not order).
- **Wire**: `?sort=trending_now` on `/api/trending/profiles/[handle]/reels` and `/posts` (posts as `trending`: the
  carousels carry no library multiplier, so the views-per-hour fallback or a multiplier the mirror sent) and on the feed
  route for Reels (Posts → 400, as `trending`). The answer's `sorted: "trending_now"`; the page keeps that order.
- **Menus** (a library's SortDrop / SortChips with `lib`, All content's): « Trending now » first, then « Trending (all
  time) » (the value `trending`, still the default — never written in the URL), Newest, Most views, Most likes (+ Oldest in
  All content). `?sort=trending_now` on the Trending tab reads as Trending. Hint « Hottest reels right now ».
- Golden: `trending:library-viral-golden` (the score, the server order) and `trending:feed-golden` (the route, the order
  across profiles, the menus, the URL, the client = the server). `docs/changes/2026-12-06-th-ac2-trending-now.md`.

## The Trending tab's Sort = the CRM's Trend Hub (TS1, 2026-12-07)
Adam: same sorts, same words, same order as the agency CRM's Trend Hub. The Trending tab's Sort (SortDrop / SortChips,
`SORT_ORDER`): **Trending now** (`sort=trending_now`) · **Trending (all time)** (`sort=trending`) ·
**Latest** (`sort=latest`: posted on the network, `stats.posted_at` else the day it was added, newest first) · **Recently
added** (`newest`: added to the Hub, `agency_created_at` / `created_at`, newest first — the old « Newest »; the tab's
default since RA1, 2026-12-12 — `TR_DEFAULT_SORT`, never written; `docs/changes/2026-12-12-trending-recently-added-ra1.md`) · **Most
viewed** (`views`) · **Most liked** (`likes`). No « Best engagement » (TB3) and no « Oldest first ». Old URLs read as before
(`engagement|underperforming` → Trending). Each row has a one-line hint (`SORT_TIP`). The list route (`shape.readQuery`)
now takes `trending_now` and `latest`; the stored source orders the whole list (`order.ts orderIds`, `latest` added).
A library keeps its menu (Newest, no Latest — `?sort=latest` there reads as its default); « Most viewed » / « Most liked »
are its words too. `docs/changes/2026-12-07-trending-sort-crm-ts1.md`.

## The tab's view on the server (OP6, 2026-12-07 — Bartolic: « Load on scroll »)
The Trending tab's filters, per-character Status, counts and choices are computed on the SERVER, with the page's own pure
functions (`trendingModel.ts` reelRowsOf · filterRows · todoCount · countsOf · regionsOf · topTags · addedChoices — no
second copy of a rule), so the browser no longer has to read the whole kind (pages of 50 up to 1,000) to show them.
- `GET /api/trending/view?<the page's own query: trSearch>&limit` (`src/lib/trending/view.ts` readView) → `{ ids, truncated,
  items, summary, asOf, source, sorted }`: `ids` = every tile the filters leave, in order (≤ 5,000); `items` = the first
  `limit` (60, ≤ 100) full, as `GET /api/trending` answers them (copies, saved counts); `summary` = `total` (the kind, every
  Status), `shown`, `todo` (To do · N), `tracked` / `recreated`, `countries` (the page adds the meta's), `tags` (top 40),
  `added` (Added by), `other` (the other kind's count); `asOf` = the newest updated_at (the poll's `since`).
- `GET /api/trending/view/items?ids=a,b,…` (≤ 100) → `{ items }` in that order — the next tiles. A GET: the account's event
  log notes every POST.
- The kind whole: the stored source's `index` (`stored.ts`: one light read — `LIGHT_KEYS`, each a `raw->key` path, never
  `raw` whole or `files`; rebuilt by `lightItemRow` and read by the one reader, `itemOut`; today's filters and
  `order.ts` order); any other source (the agency, the mock) is read page by page up to 1,000 as before. The account's
  characters (not retired, newest first) and done marks (newest 5,000) are read with the service role, scoped to the
  account — the same rows the browser read under row security (`acting_account_id()`).
- Nothing is cached (the light read is ~5 ms in the database, a few hundred rows): a mark shows the moment it lands.
- Proof: `npm run trending:view-golden` (360 fixture items, every kind × sort × Status × character × filter set: the view =
  the page's computation over full items) and `scripts/trending-view-parity.mts <account>` (the live store, read-only, via
  the Management API: 1,152 combinations, 0 differences on 12-07). `docs/changes/2026-12-07-op6-trending-view.md`.
- PR 2 (the tab, `useTrendingView.ts` + pure `viewModel.ts`): 60 tiles at open, 100 more as the scroller nears its end,
  the Lightbox steps within 4 of the held end, or Select mode starts (it reads them all: Select all and « 1 hidden » stay
  exact). A filter click keeps the last tiles (dimmed, re-filtered at once) until the answer. The live merge re-asks the
  view with `since` (the answer's `changed` = the kind's ids updated after it — the held ones are read again in place);
  tiles keep their places, a new one goes at the end.
- PR 3 (2026-12-07, a followed profile's library): the same routes and hook. The page's library query (libSearch;
  `last` instead of `character` when the URL names none — the server then takes the profile's own For character, else
  the last used, the page's rule, and says which in `character`) → `libraryViewOf` over stored.ts `libraryIndex` (the
  library's rows as LIGHT_COLS, the same order and multipliers as its pages, kept 30 s for the item reads);
  `/view/items?ids=…&<the library query>` → `libraryItems` (the profile's name and models, a reel's multiplier; an id the
  library does not hold is left out). The page no longer reads 1,000 by itself (PROFILE_CAP and the hook's SCAN_PAGES
  are gone): a library past 1,000 now counts and splits its whole length. No poll, as before (`live: false`).

## The Lab follows Trend Hub's §8 changes (LS1, 2026-12-20 — contract `handoffs/ascensus-lab-mirror.md` §8; CRM f55406aa)

The Lab's Trending stays a read-only mirror of the CRM's Trend Hub. What moved with it:

- **All content per account type.** An opened account type (Account types tab) has a View switch: **Accounts · N** (as
  before) and **🎞 All content** → `/trending?view=content&country=<the Country chosen, if any>&account_type=<id>`: the CRM feed's
  `GET /api/v1/profiles/feed?type=<id>` (`feed.ts` `FeedQuery.type`, `crmFeedSearch`; the mock filters the profiles'
  `account_types`). The page shows a crumb « ← Account types / <name> · All content »; the phone pushes the same strip.
  The global All content has an **Account type ▾** filter (`TypeDrop`, moved to `TrendingFilter.tsx`; the phone sheet's
  Account type chips). `account_type` is carried both ways by the Profiles ⇄ All content switch, like the network and
  Region. Type ids: the agency's uuid (lower-cased) or a CRM id (`crm:DE:<hex>`) — `typeIdParam` / feed.ts `TYPE_ID_RE`.
- **Done is gone (DONE-GONE, §8e).** No All · To do · Done tabs (HD1 above is superseded), no Done marks on tiles, no
  Done / Retire in the lightbox or the Copy sheet, no Status row in Details. Nothing writes done back: `/api/trending/mark`
  and `markDone.ts` deleted; `TrendingSource.setStatus / setModelsDone`, hub.ts `markTrend` / `storedRowWriter`,
  `useCopyData.markReel` removed; the hub-call allow-list lost `done` / `undone` / `doneModel`. The URL's `status` is
  ignored (always All). Incoming `status` / `models_done` stay in the types and the store (no column dropped). Left in
  place, unused by the page: the internal `TrStatus`, `isDoneFor` / `statusOfRow` / `todoCount` (the Saved page's
  `remadeOf` still reads `isDoneFor`), the server view's todo counts, `source_marks` (read-only).
- **The "Posted" window is gone** (Trending, a library, All content): no WindowDrop / WindowChips; `window=` is no longer
  read. `trSearch` / `libSearch` still write a `win` they are given (none of the pages sets one).
- **detectModels** left the hub-call allow-list. **The account-type order is ONE order shared by every market**
  (`setOrder`; `position` comments fixed). Since 2026-12-21 only the favorites follow it, the others go by name.
- **AI suggestions in account types.** A member (and a profile's `account_types` entry) may carry `via: "ai" | "human"`
  and `pending: boolean` (`TypeFiling`, `readFiling` in shape.ts, read by `readAccountTypeProfile` / `readTypeRefs` /
  `profileTypesOf`). `pending: true` shows the CRM's violet **✨ AI** chip (« Sorted by AI, not confirmed yet ») on the
  account card and the profile card's type tag. Absent = human / confirmed. No migration: both are jsonb.
- **Nothing public.** A followed profile with status ready, `state` active, 0 reels and 0 posts shows the CRM's muted
  line « No public Reels or posts on this Instagram account — check the handle » (TikTok: « No public videos or photo
  posts on this TikTok account — check the handle »), the CRM's hint on hover. `state` and `models_by` are read from the
  profile (shape.ts `readProfile`); `models_by` is carried, not shown.
- Goldens: `trending:ui-golden`, `trending:feed-golden` (type checks), `trending:copy-golden`, `trending:view-golden`,
  `hub:golden`, `hardening:golden`, `team:golden` repinned. `docs/changes/2026-12-20-lab-mirror-sync-ls1.md`.
