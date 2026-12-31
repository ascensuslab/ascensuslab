# Instant — the media + data rules (2026-10-06)

Daniel's rule, 2026-10-06: **"everything needs to be instant"**, and it must hold for every feature added after
today. These are the rules; the mechanisms below make them cheap to keep. Contract first; "As built" at the end.

## 1. The rules (every feature, every surface)
1. **A grid never opens a video.** A tile is a still — the poster through `thumbUrl` — until the user hovers or
   opens it. The one component is `VideoStill` (`src/components/ui/VideoStill.tsx`). Never a bare
   `<video preload="metadata">` in a list, a rail, a strip or a chip.
2. **Every video on our storage has a poster sibling**: `<key>.poster.jpg` (`src/lib/poster.ts` —
   `posterKeyOf`, `posterUrlOf`). Whoever writes the video makes the poster: a server writer calls
   `ensurePoster()` (`src/lib/posterServer.ts`) right after its put; the browser's `uploadFile()` captures and
   uploads it for every video; `GET /api/media/poster?src=` is the safety net for anything that slipped.
3. **Every object the server writes is immutable**: `Cache-Control: public, max-age=31536000, immutable` — keys are
   unique (ids, timestamps) and never rewritten. The R2 helper and every server-side put set it; presigned PUTs
   (the browser's uploads, the MCP agent's) carry none — a signed header would have to be sent by the client —
   the Cloudflare Cache Rule on the storage host covers those (and every object from before today).
4. **Pictures go through `thumbUrl`** (64 / 200 / 400) everywhere a picture is small (CF1: each is made once and kept, `small/…`). Originals only for drag
   payloads, downloads, lightbox stages and generation inputs (originals are sacred, never re-encoded).
5. **Lists are fetched once.** `fetchCharacters()` / `fetchWardrobe()` dedupe in flight, answer from the last
   value at once and revalidate (`src/lib/clientCache.ts`); writers invalidate. A new hook calls the same
   fetcher and gets this for free. The Studio feed paints from its last snapshot and reconciles.
6. **Functions run next to the database**: Vercel `fra1` (Supabase `eu-central-1`, R2 `EEUR`).
7. **No page waits on a sweep**: `/api/reconcile` and its kind run after the first paint, never before it.

## 2. Why (measured on prod 2026-10-06, the Studio with 227 items, Daniel's account)
- Functions in `iad1`, the database in Frankfurt: `/api/characters` 0.9–1.6 s for 2 KB (called ×4 on one load),
  `/api/wardrobe` 1.6 s, `/api/account/atlas-key` ×3, `/auth/v1/user` ×7, the feed select ×6 (≈ 360 KB each:
  100 rows × prompt + params).
- Tiles drew their first frame from the mp4 (`<video preload="auto" src="…#t=0.5">` → canvas), six at a time:
  each a range request to an uncached R2 object (`cf-cache-status: DYNAMIC`; 1 MB ≈ 1.0 s, a 6.5 MB clip 2.2 s),
  and on one load two of them answered **503** (= a black tile). A full GET does fill the edge (HIT afterwards);
  range requests on a cold object never do.
- Pictures were already instant: a Cloudflare transform answers in ≈ 35 ms at 10–20 KB.

## 3. Mechanism

### Poster, server side — `src/lib/posterServer.ts`
`ensurePoster(videoUrl: string): Promise<{ url: string; made: boolean } | null>` — the video must be on our
storage (`isOwnStorageUrl`) with a video extension; HEAD the sibling key → exists: `{ url, made: false }`;
else ffmpeg reads the video **by URL** (`-protocol_whitelist file,http,https,tcp,tls`, the demuxer forced from
the extension as `wan/media.ts` does, `-ss 0.5 -i <url> -frames:v 1 -vf "scale='min(720,iw)':-2" -q:v 3 -f image2
pipe:1`, 20 s timeout) → `PutObject` `image/jpeg`, immutable → `{ url, made: true }`. **Never throws**: any failure
logs one line and returns null — a missing poster is never a failed job. Callers:
- `wanSettle.ts` (Wan + upscale rows): after the mirror, before the flip; the flip never waits on a failure.
- `trimServer.ts`: after the trimmed clip's put.
- `trending/copy.ts`: after a video copy.
- `GET /api/media/poster?src=<own-storage video url>` (`src/app/api/media/poster/route.ts`): 401 no user ·
  400 not ours / not a video · 403 when the key's second segment is not the caller's user id (`uploads/{user}`,
  `characters/{user}`, `generations/{user}`, `wardrobe/{user}` all carry it there) · 502 when ffmpeg could not ·
  else **302 to `<poster>?v=<unix seconds>`** (the query defeats the edge's 3-minute cached 404 of the bare URL).
  `maxDuration = 60`; traced with ffmpeg in `next.config.ts` — as are `/api/webhooks/atlas`, `/api/reconcile`,
  `/api/cron/reconcile` (the settle now spawns ffmpeg there).

### Poster, browser side — `src/lib/uploadClient.ts`
`uploadFile(file)` on a `video/*` file: after the PUT, capture the frame at 0.5 s (a `<video>` on the blob URL,
`seeked` → canvas, longest edge 720, JPEG quality 0.82) → `POST /api/upload/presign { posterFor: <publicUrl> }`
→ PUT the JPEG. Awaited (well under a second), but a failure only logs: the video URL is returned either way (the
on-demand route covers it). The presign route's `posterFor`: an own-storage video URL whose key's second segment
is the caller's user id → key `posterKeyOf(videoKey)`, `image/jpeg`, ≤ 2 MB, immutable; no scope with it.
`src/lib/mcp/presign.ts` (the agent's uploads) stays as it is — the on-demand route covers them.

### `VideoStill` — `src/components/ui/VideoStill.tsx`
```
<VideoStill src={videoUrl} poster={explicitOrUndefined} thumbWidth={400} className hoverPlay onReady at />
```
- the still: `<img src={thumbUrl(poster ?? posterUrlOf(src), thumbWidth)} loading="lazy" decoding="async">`
- its error chain, each step once: the transform URL → `thumbFallback` (the bare poster) → the ensure route
  (`fetch(posterEnsureUrl(src), { redirect: "follow" })` → `res.url`) → the legacy probe
  (`<video preload="metadata" muted playsInline src="…#t=0.5">`, the pre-2026-10-06 look) — so a video with no
  poster yet still shows its frame; nothing ever shows a broken image.
- `hoverPlay` (default on, off on the phone): mouseenter mounts a muted looping `<video preload="auto">` over
  the still, mouseleave removes it (the still never leaves the DOM — no flash).
- `onReady` fires once the still is drawn (or the chain ended) — GenCard's reveal waits on it as before.
- `poster` given explicitly = another host's still (Trending's `poster_url`); `src` not ours and no poster →
  straight to the probe (Trending's reels without a poster behave as before).
- Not for lightbox stages, players or the Board — grids, rails, strips, chips, peeks, monitors only.

### Cache-Control
`public, max-age=31536000, immutable` on every server-side write: `streamUrlToR2`, `trimServer`, `trending/copy.ts`,
`posterServer`. Not on presigned PUTs (route + MCP): the header would be signed and the client would have to send it. The edge for the objects already there: a **Cloudflare Cache
Rule** on `storage.realstagram.ai/*` — Eligible for cache, Edge TTL 1 year, Browser TTL 1 year — Daniel adds it
(Caching › Cache Rules) or hands Fable a zone-scoped token (Zone › Cache Rules › Edit + Zone › Zone › Read; the
R2 token sees no zones). Posters are new objects and carry the header themselves.

### Backfill — `scripts/backfill-posters.mts`
`npx tsx scripts/backfill-posters.mts --dry-run | --go [--concurrency 4] [--prefix characters/]`: lists every
`.mp4` / `.webm` / `.mov` key in the bucket (ListObjectsV2, paginated), skips the ones whose sibling exists, makes
the rest with ffmpeg reading the public URL; prints made / skipped / failed and the failed keys; never touches a
video. Reads `.env.local` (`R2_ENDPOINT`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`,
`R2_BUCKET`, `CLOUDFLARE_R2_PUBLIC_URL`). Fable runs it before the deploy (≈ 200 output clips + the uploads).

### Client cache — `src/lib/clientCache.ts`
`cachedFetch<T>(key, fetcher, { ttlMs }): Promise<T>` — one in-flight promise per key; a value younger than
`ttlMs` answers at once; an older one answers at once AND revalidates in the background (the next read sees
the new value); `invalidate(key | prefix)`; `peek(key)`. `fetchCharacters()` (`characters:`) and
`fetchWardrobe(kind)` (`wardrobe:<kind>`) go through it; every writer in `characters.ts` / `wardrobe.ts`
(create / update / delete / assets / labels) invalidates its key. The Studio feed (`useJobsFeed`): the first
render seeds from `sessionStorage["rs.feed.<userId>"]` (the last ≤ 100 rows, written on every merge,
debounced 500 ms, dropped when it cannot parse); the hydrate's `mergeRows` reconciles — a row read from the
database always wins over the snapshot's copy. `src/lib/useUser.ts`: one cached `getUser()` promise per page
for `useCredits` / `useUserRowsChannel` (one `/auth/v1/user` per load instead of seven).

## 4. Gates
tsc 0 · lint 0 · every golden (`wan:golden` 7/7 byte-identical + the rest) · **`npm run poster:golden`** (the key
rules, `posterUrlOf` on ours / theirs / blob / data / a picture / a fragment URL, the ensure route's refusals on
a fake user, `ensurePoster` on a generated clip with the real ffmpeg + a fake bucket, the backfill's listing and
skip rule on a fake bucket, the cache header on every writer) · `npm run build` clean · the walk
(`design/showcase/instant-walk.mjs`, Fable): Studio · Characters · a character page · History (Videos, Batches)
· Bulk (clips staged) with **`<video>` elements at rest = 0 on every grid**, 0 console errors, no page scroll ·
prod after the push: the newest row's poster answers 200 through `cdn-cgi`, `GET /api/media/poster` answers
302 for an own clip and 400 for a foreign URL.

## 5. As built
**Fable's summary (2026-10-06 evening):** the four slices landed on disjoint files (`opus5-changes/2026-10-06-instant/`:
`a-poster-server`, `b-video-still`, `c-remove-board-describe`, `d-data-cache`, each with NOTES.md + change.patch) and
Fable's glue: the Send-to-Board lines out of the lightbox and the five bulk monitors (+ the empty `st-mboard` spans and
one `{!phone && ()}` block they left), `poster=` on the three stage players (MediaLightbox, ClipPanel, Peek — the
lightbox paints the still before the mp4 streams), the server poster scaled by its LONGEST edge like the browser's
(one rule, 720 — `poster:golden` updated), and the doc wording for presigned PUTs (no Cache-Control). **Gates:** tsc 0 ·
lint 0 · every golden green (wan 7/7 byte for byte; poster 98/98; media:ui 46/46; cache 71/71; mcp read 212/212 …) ·
`npm run build` exit 0, no warnings block, `/api/media/poster` in the manifest, no board / describe routes · the walk
`design/showcase/instant-walk.mjs` on :3005 — 28/28: **0 `<video>` and 0 mp4 requests at rest on Studio, Characters,
a character page, History (Videos, Batches), Bulk, a batch monitor, Costs**; hover = one playing video, leave = none;
the lightbox's player is the only `<video>` while open; 0 console errors, 0 storage 5xx, no page scroll.
**Backfill run by Fable (before the deploy):** 3,657 objects listed, 617 videos (characters/ 167 · generations/ 29 ·
uploads/ 421), 617 posters made, 0 failed, 365 s. **Infra:** Vercel functions → `fra1` (set 2026-10-06 on Daniel's
"fra1"; applies at the next deploy). The Cloudflare Cache Rule (storage host, edge + browser TTL a year, 404 one minute,
other 4xx/5xx not cached) is APPLIED (2026-10-06 evening, from a default-mode session on Daniel's "retry cache rule";
the first attempt in auto mode was refused by the classifier). Removed with Board/Describe: the DB drop
`supabase/phase-am-drop-board-describe.sql` is APPLIED (Daniel's word, 2026-10-06 evening; backups in `archive/local/db-backups/`;
the `describe-inputs/` R2 prefix was already empty).


### As built — server (slice A, 2026-10-06)
- **`src/lib/posterServer.ts`** (new, 214 lines): `ensurePoster(videoUrl, { localFile? })` (:126) — the key from
  `ownVideoKey` (:44: `posterUrlOf` + the key we would write: `[A-Za-z0-9._/-]`, no empty / dot segment, ≤ 512), no
  `R2_ENDPOINT` → null at once (a golden / a script never waits), HEAD the sibling with a 10 s abort (404 → make;
  any other error → null), `grabFrame` (:73, the `runFfmpeg` pattern: stderr kept, SIGKILL at 20 s, stdout ≤ 4 MB,
  FFD8 checked) with exactly §3's command, `PutObject` image/jpeg + `posterCacheControl` (= `IMMUTABLE_CACHE`).
  Never throws; one `console.error` line per failure, naming the key. `keyOwner` (:58), `posterRouteAnswer` (:188,
  the route's core) and `readPosterFor` (:201, the presign's) live here so the golden drives them without Next.
- **`src/lib/r2.ts`**: `IMMUTABLE_CACHE` (:28) on `streamUrlToR2`'s Upload (:54); `trimServer.ts` (:168) and
  `trending/copy.ts` (:171) put with it too.
- **`src/lib/wanSettle.ts`** :207 — after the mirror, before the flip, only for a `.mp4` / `.webm` mirror key (never a
  slide): `await ensurePoster(mirrored)`; the mirror key is computed once (:192), every conditional write unchanged.
- **`src/lib/trimServer.ts`** :173 — after the put, `ensurePoster(url, { localFile: out })`.
- **`src/lib/trending/copy.ts`** :208 — after a video copy lands AND when a copy is reused (one HEAD).
- **`GET /api/media/poster`** (`src/app/api/media/poster/route.ts`, new): requireUser → 401, then `posterRouteAnswer`
  → 400 / 403 / 502 JSON or `NextResponse.redirect(…?v=<unix s>, 302)`; `maxDuration = 60`.
- **`POST /api/upload/presign { posterFor, size }`** (route :54): `readPosterFor` → 400 with words, else the signed
  PUT of `<video key>.poster.jpg`, image/jpeg, ContentLength = size (an integer, 1 byte – 2 MB), 600 s; the old path
  unchanged (the signing moved into a local `signedPut`, :106).
- **`next.config.ts`**: ffmpeg traced for `/api/media/poster`, `/api/webhooks/atlas`, `/api/reconcile`,
  `/api/cron/reconcile`, `/api/trending/copy` (`/api/mcp/*` had it); `/api/board/trim`, `/api/describe/prepare` and
  the `/next/describe` redirect gone; `/board` and `/describe` → `/` (Fable's addition).
- **`scripts/backfill-posters.mts`** (new) and **`scripts/poster-golden.mts`** (new, `npm run poster:golden`, 98 checks).
  The golden's fake bucket replaces `send` on `r2Client()`'s lazy singleton (no production hook); a local http server
  plays the public storage URL, so ffmpeg reads "our storage" by URL with range requests, as in prod.
- **Measured**: a real Wan clip on storage.realstagram.ai with the exact arguments: 0.89 s, a 139 KB baseline JPEG,
  720 × 1278. The dry run (2026-10-06): 3,657 objects, **617 videos** (characters/ 167 · generations/ 29 ·
  uploads/ 421), 0 with a poster, 0 refused keys.

How it differs from §3, and why:
1. **Presigned PUTs carry no Cache-Control** (§1.3 / §3 say every presign put sets it). The signer would make
   `Cache-Control` a signed header, so the browser (uploadClient) and the MCP agent would have to send it byte for
   byte, and the bucket's CORS would have to allow it. Uploads and browser-made posters get their edge caching from
   the Cloudflare Cache Rule instead.
2. **The trim's still comes from its temp file** (`localFile`), not by URL. The trim answers ≈ 1 s sooner and
   there is no second trip through the storage. The protocol whitelist is `file` there, and `http,https,tcp,tls` for
   a URL (§3 lists all five for both).
3. **A clip shorter than 0.5 s** (ffmpeg exits 0 with no frame) is asked once more at 0 s.
4. **The settle's three routes also ship sharp** (`SHARP_LINUX`). A carousel slide the content filter blocked is
   sent again FROM the settle (`carousel/retry.ts` → `wan/media.ts`, which imports sharp), and those routes had
   no sharp tracing. That is the 2026-09-26 libvips failure waiting to happen on the first auto-retry in prod.
5. **The copy also stills a REUSED video** (one HEAD), so a trend copied before today gets its poster on the next Send.
6. **The width, not the longest edge, is capped at 720** (§3's filter). `POSTER_MAX_EDGE`'s comment in poster.ts says
   "longest side", so a portrait clip's still is 720 × 1280. Fable decides whether the comment or the filter changes.

### As built — data (slice D, 2026-10-06)
- **`src/lib/clientCache.ts`** (new, 134 lines): `cachedFetch<T>(key, fetcher, { ttlMs = 15 s, focusFresh })` (:96),
  `invalidate(key | prefix)` (:117 — values AND reads in flight: a read it dropped lands nowhere; `""` = everything),
  `peek(key)` (:122), `subscribe(key | prefix, cb)` (:128, after a value lands). A failed read keeps nothing (an older
  value stays). No window → straight to the fetcher: a module-level cache is never shared by server requests.
- **`fetchCharacters()`** (`characters.ts` :191, key `CHARACTERS_KEY` = `"characters"` :179) and **`fetchWardrobe(kind)`**
  (`wardrobe.ts` :238, key `wardrobeCacheKey(kind)` = `wardrobe:<kind | all>` :207) read through it with `focusFresh`
  and answer a copy. Every writer goes through a local `write` (characters.ts :183, wardrobe.ts :215) that invalidates
  in `.finally` — before the caller hears back, and after a failed write too (it may have landed):
  - create / update / delete character, add / set default / remove asset → `"characters"`;
  - add / move / rename folder / remove wardrobe item → `"wardrobe:"` (every kind) and, except add, `"characters"` (the
    list embeds each default outfit; a removal clears it).
  Labels and tags are written only by the MCP (server side): the browser sees them on its next read (TTL / focus). No
  other client writer exists: the call sites of every writer were checked.
- **`useWardrobe`** (:69) subscribes to its key. A re-read landing behind (or another component's read) shows, unless a
  `setLocal` stands; the next `refresh()` clears that.
- **`src/lib/useUser.ts`** (new): `cachedUser()` (:41) = one `supabase.auth.getUser()` per page under `"auth:user"`, TTL
  30 min, a null answer never kept; `peekUser()` / `subscribeUser()` for the feed. `watchAuth` (:25): SIGNED_OUT or a
  session of another user → `invalidate("")` (every cached list belongs to the signed-in user, and sign-in / sign-out
  run on the browser client and navigate client-side, so the cache would survive them); USER_UPDATED → the user only.
  `useCredits` (:23, :54) and `useUserRowsChannel` (:55) call it; nothing else changed in them.
  **Since OP9 (2026-12-12):** the answer comes from `getClaims` on the session's token, checked against the committed
  public keys (`src/lib/supabase/jwks.ts`), so 0 requests on production; `getUser()` only when the claims cannot be read
  or checked (`sessionUserOf`). It answers a `SessionUser` (id + email), all its callers use; the run tray calls it too.
- **The feed snapshot** (`useJobsFeed.ts`, header :15–28): `sessionStorage["rs.feed.<userId>"] = { at, userId, rows }`.
  - Write: `snapshotRowsOf` (:130, the newest ≤ 100 cards with a row id, not `submitting`) through `jobToRow` (:112,
    rowToJob's inverse; a swap keeps its graded then raw images, and the golden checks the round trip per kind). It
    runs once live, 500 ms after the last change, and at once on unmount (`flushSnapshot` :292), only while
    `peekUser()` is still the user the reads ran as. A refusing storage stops the writes.
    LG1 (2026-10-28): "a change" = a new `jobs` array — `mergeRows` answers the very same array for a read that brought
    nothing new (a poll, a refetch, a Realtime echo), so a no-op writes nothing (docs/HAIRLINE_2026-10.md §14).
  - Read: `storedSnapshot()` (:158) through `useSyncExternalStore(subscribeUser, …, () => null)` (:221). The server
    render and hydration see null, so there is no mismatch. A client-side mount (Studio ← Characters) has the snapshot
    in its FIRST render. A full load gets it when `cachedUser()` answers (one auth round trip, before the selects).
    The cards come from `mergeRows([], rows)`.

How it differs from §3, and why:
1. **The snapshot is shown beside the state, not merged into it** (§3 says it "seeds" the feed). `jobs` (the state)
   is exactly what it was without a snapshot. The hook answers `withSnapshot(state, seed)` (:189): the state, plus
   each snapshot card the state has no card for (by row id or job ref). That lasts until the mount's reads have
   finished, then the hook answers the state alone (the very same array). `afterReads` (:202) wraps the
   afterSubscribe at the call site (:263), and its body (both hydrates and the sweep) is byte-for-byte. "Clear
   failed" ends the snapshot at once (:433).
   Merging into the state would break two things, and the golden shows both:
   - a row archived, cleared or deleted since would stay forever (mergeRows never removes a card, and the write-back
     would keep it);
   - a snapshot `failed` slide would shadow its retried row (`/api/carousel/retry` sets the same row back to
     processing, and `isStaleRow` drops that row).
   The polls and the stuck-done code never see a snapshot card.
2. **`focusFresh`** (not in §3): once the window has lost focus, the next read of characters or wardrobe waits for
   the network (one GET shared by every focus re-reader). The pages re-read on `focus` so that a character made in
   another tab, or by the agent, shows up. A stale answer there would show it only on the following focus, because
   the `fetchCharacters` callers are components and do not subscribe. Navigation inside the tab stays instant. To
   drop it, remove one option in characters.ts and wardrobe.ts.
3. The key is `"characters"` (from the brief), not `characters:`. Invalidating by prefix covers both.

Per Studio load now (expected; the walk confirms):
- `/api/characters` ×1 (was ×4);
- `/auth/v1/user` ×1 (was ×7);
- `/api/wardrobe` ×1 per kind in view;
- the generations selects: still ×6 (two hydrates + four kind backfills; the hydrate is untouched), but a return
  visit paints from the snapshot first.

Follow-ups:
- `/api/account/atlas-key` ×3 (`/api/account/keys` since PK1, 2026-10-30 — `shell/KeyMeta.tsx`) comes from the
  KeyMetaProvider's focus re-read (`AccountPopover.tsx` :122–136: no mount fetch, one GET per window `focus`). It was
  three focus events during the measurement, not a per-load cost. Running that read through `cachedFetch(…, { ttlMs:
  5_000 })` would fold the bursts (forbidden zone for this slice).
- `useCredits` still reads `profiles` + `app_settings` once per instance, and the Studio mounts several instances.
  `app_settings` never changes within a page, so it could be cached.
- The `fetchCharacters` callers do not subscribe, so a re-read that lands behind reaches them only on their next
  read. A `useCharacters()` hook over `subscribe("characters")` would close that gap.
- A signed-out tab keeps its last snapshot in sessionStorage until the tab closes. It is never shown to another
  account (the key is per user).

### As built — client (slice B, 2026-10-06)
- **`src/components/ui/VideoStill.tsx`** (new): §3's props plus `playing` (the parent's hover), `onDuration`,
  `generationId` (drag) and the class `flow`. The chain is `stillSteps()` (pure, exported); the probe's URL is
  `probeSrc()`; `makeGate()` caps the probe and `readVideoMeta` together (PROBE_MAX 4) and the ensure route
  (ENSURE_MAX 4). The box carries `data-vs="img|ensure|probe"`, so a walk can count which step each still is on.
  A still with nothing to do (no own hover, click, drag or title) is `pointer-events:none`.
- **Where it is used** (the line of each `<VideoStill`):
  - **Studio**: `VideoGallery.tsx:186` (the tile: `playing` = the tile's hover, `onReady` → the reveal,
    `onDuration` → old rows' length; the canvas, the probe, `MAX_LOADS` / `requestSlot` / `releaseSlot` / `drawFrame`
    are gone) · `GenCard.tsx:161` (History and the character page; was LazyVideo) · `Lightbox.tsx:177` (the rail's
    input chip) · `UpscaleRailParts.tsx:39` · `VideoBar.tsx:452` and `UpscaleBar.tsx:348` (the phone minis) ·
    `PromptingSheet.tsx:215` (Upload order).
  - **Bar kit**: `Stack.tsx:73` (ClipCard) · `Peek.tsx:60` (`frame`).
  - **Shared**: `CardMedia.tsx:47` (the video branch, no controls; drag = the video URL + the generation id) ·
    `MediaLightbox.tsx:52` (ThumbVideo).
  - **Bulk**: `ClipGrid.tsx:152` (plus `readVideoMeta` for clips staged by URL) · `ClipSheet.tsx:154` ·
    `BulkBar.tsx:168` · `BulkUpscaleBar.tsx:118` · `MonitorRows.tsx:96` (plus its CardMedia results) ·
    `WanMonitor.tsx:177` / `:208` · `UpscaleMonitor.tsx:157` / `:180` · `WanItemDetail.tsx:283` / `:368` ·
    `UpscaleItemDetail.tsx:235` / `:241`.
  - **History**: `GenerationsScope.tsx:309` (InputPic) · `BatchesScope.tsx:155`.
  - **Costs**: `ContentCosts.tsx:379` (a batch row) / `:421` (a tile).
  - **Trending**: `TrendingGrid.tsx:39` (MediaStill, which TrendingHighlights' tiles also use) ·
    `TrendingRail.tsx:433` (the strip).
  - `LazyVideo.tsx` is deleted and its three importers repointed. `firstFrame` / `hoverPlay` are gone from ClipGrid.
- **`src/lib/uploadClient.ts`**: `uploadPoster` / `captureFrame` run after a video's PUT. They take the frame at
  0.5 s (the middle of a shorter clip), longest edge 720, JPEG 0.82, with an 8 s timeout, then send
  `{ posterFor, size }` and PUT the image/jpeg. A failure only warns; the step is skipped without `document`.
- **`src/app/stone.css`** (appended at the end):
  - `:where(.rs-vstill)` is the absolute box; `:where(.rs-vstill.flow)` puts it in the parent's flow.
  - The Studio tile's reveal is on `.rs-vstill.st-vstill`. `canvas.st-vstill` and `video.st-vprobe` above are now
    dead; Fable can remove them.
  - `object-position` is restated (50% 12% / 50% 15%) wherever the `<video>` had one.
  - `.rs-res>.rs-vstill` gives old SKY monitor results their box; the Costs batch row keeps its cursor.
- **What stays a `<video>`**: VideoStill's probe and hover; `VideoScrubber` (the trim scrubber); ClipPanel's
  player (open while the clip card is hovered or pinned); Peek's `video` peek (mounted only while hovered); the
  stage players (MediaLightbox, TrendingRail, TrendingHighlights). `npm run media:ui-golden` (46 checks) holds
  this list, plus the chain, the gate, the renders (a)–(e), CardMedia / GenCard and uploadFile without a DOM.

How it differs from §3, and why:
1. **`playing`, `onDuration` and `generationId` are added.** The Studio tile's hover has to cover its ↓ and
   chips, old rows have no length, and CardMedia's drag needs the generation id.
2. **The ensure step is capped and remembered.** At most 4 calls run at once (each may run ffmpeg), each
   answer is kept per video for the page's life, and a call aborts after 30 s. `res.url` is used only when it
   is a `.poster.jpg`, and its body is cancelled because only the URL is needed.
3. **A remote probe waits.** It mounts only near the viewport (200 px) and with a slot, so the first paint has
   no `<video>`. A blob:/data: preview mounts at once on the bare URL, with no `#t=` (the bars' existing rule —
   iOS).
4. **The Studio ▶ shows bare until the length is known.** An old row's length used to come from the probe at
   rest; now the hover reads it.
5. **Bulk measures URL-staged clips differently.** A clip with width -1 is read by `readVideoMeta` (detached,
   under the probe cap) instead of the tile's `<video>`.
6. **Browser and server posters are capped differently.** The browser caps the longest edge at 720 (§3); the
   server caps the width (slice A, point 6). A portrait upload's still is 405 × 720, a server-made one
   720 × 1280. Both are at least as large as the 400 variant.
7. **A tile's hover clip restarts from 0 every time.** It is mounted fresh on each hover; before, it rewound
   to 0.1 s.
