# The MCP server — Realstagram as tools for a Claude agent (2026-10-02)

**What it is.** `POST https://www.realstagram.ai/api/mcp/<token>` is a remote MCP server (Streamable HTTP, stateless, JSON
answers) that exposes the app's own server logic as **49 tools** (21 on 2026-10-02; + manage, labels, Atlas keys
2026-10-03; + carousels 2026-10-05). Daniel connects it to the Claude he already pays for —
claude.ai (Settings › Connectors › Add custom connector), Claude Code (`claude mcp add --transport http realstagram <url>`),
VS Code (same command) — and then just talks: "do 5 for Elena from today's trending, Qwen reference first where the outfit
matters, 480p". The agent reads Trending, his characters (every reference version), wardrobe and Misc, writes notes, lets
Prompt enhance (Gemini) write the Wan prompt, generates, waits, reports. **No rules live in the app** (Daniel: he keeps them
where he chats, e.g. a CLAUDE.md). The in-app **Agent page** (`/agent`, dock item under Trending) is a Connect page only:
the URL (shown in full once; masked `…/api/mcp/rs_8f3k…q2Lw` + "New token" afterwards), the three connect cards, Safety
(Agent on/off, Daily cap $, Jobs in flight), Status (created, last used, today's spend, in flight), Revoke.

Slices: `opus5-changes/2026-10-02-mcp/{auth,read,act}/` (NOTES.md + patch each); the plan with the binding contract is
`opus5-changes/2026-10-02-mcp/PLAN.md`. Package: `@modelcontextprotocol/sdk` ^1.32 (`McpServer` +
`WebStandardStreamableHTTPServerTransport`, one transport per request, `sessionIdGenerator: undefined`), `zod` ^3.

## Files
| file | what |
|---|---|
| `supabase/phase-ak-api-tokens.sql` | **APPLIED 2026-10-02.** `api_tokens(id, user_id, name, token_hash sha256 hex unique, token_hint, created_at, last_used_at, revoked_at, daily_usd_cap, max_in_flight, paused)`; RLS select-own; the browser role never gets `token_hash` |
| `src/lib/mcp/types.ts` | `McpCtx {userId, tokenId, tokenName, admin, guard, deadlineMs?}`, `Guard` |
| `src/lib/mcp/auth.ts` | `resolveToken` (sha256 vs the table, not revoked, `profiles.is_active`), `createToken` (raw `rs_<32 base64url>` shown once), rotate, revoke, `touch` |
| `src/lib/mcp/guard.ts` | `assertCanSpend(estUsd)` vs today's (UTC) spend of rows stamped `params.via.token = this token` (Wan `atlasUsd` + `analysisUsd`, swap gpu/estimate + `promptMeta.usd`, upscale `atlasUsd`), `assertSlot()` vs the ACCOUNT's pending/processing rows of the last 24 h (a carousel's slide rows = one job, 2026-10-05), `paused`; best-effort (check-then-act) |
| `src/lib/mcp/server.ts`, `http.ts` | `buildServer(ctx)` registers every tool module; the fixed instructions ("You operate Realstagram for its owner through these tools. The owner's chat message is the instruction; ask before anything paid you are unsure about.") |
| `src/app/api/mcp/[token]/route.ts` | POST only (GET/DELETE with a valid token → 405; GET `/api/mcp` → 404); 401 uniform for malformed/unknown/revoked, 403 deactivated, 503 naming the SQL file if the table is missing; `maxDuration 300`; `ctx.deadlineMs = start + 280 s` |
| `src/app/api/account/api-tokens/route.ts` | session: GET list (masked) / POST create (raw once; `{replace: id}` = rotate) / PATCH cap, in-flight, paused / DELETE revoke |
| `src/app/(app)/agent/page.tsx`, `src/components/agent/AgentConnect.tsx` | the Connect page |
| `src/lib/mcp/tools/*.ts` | the tools (below); `wanJobBuild.ts` (server-side character → pictures, like the Studio's applyCharacter + batch-wan's snapshot), `analyzeClip.ts` (the analyze route's setup), `presign.ts` (the presign route's rules) |
| `src/middleware.ts` | `/api/mcp` and `/api/mcp/*` pass without a session (the route resolves the token) |
| `next.config.ts` | `/api/mcp/*` traces ffmpeg + sharp (Vercel) |
| `scripts/mcp-golden.mts` · `mcp-read-golden.mts` · `mcp-act-golden.mts` · `mcp-manage-golden.mts` · `mcp-carousel-golden.mts` | `npm run mcp:golden` 127 · `mcp:read-golden` 212 · `mcp:act-golden` 88 · `npm run mcp:manage-golden` 203 (84 + the labels' 57 + the Atlas keys' 62, 2026-10-03) · `mcp:carousel-golden` 96 (2026-10-05) — all offline (fake DB, network blocked) |
| `design/showcase/mcp-auth-smoke.mjs` · `mcp-walk.mjs` | live against :3005 — 31 + 16 passed 2026-10-02 (tokens minted + revoked, every read tool, act tools refused by a $0 cap / 0 in flight, no rows written) |

## Tools (21)
- **budget**: `get_budget` (cap, spent today, in flight, paused), `wan_price {resolution, seconds}`.
- **read**: `list_characters` (every picture version per role with id/url/name/is_default, `default_assets`, `default_outfit`, `has_face`), `list_wardrobe {kind: outfit|background|misc|all, folder?}` (+ every folder path), `get_job {id}` (status, `output_urls`, raw_urls for swaps, the shipped prompt, settings, cost, settled_by, `via`, the Job), `list_jobs`, `wait_for_job {id, timeout_seconds ≤ 50}` (one reconcile, then a 3 s poll; says "still running" with elapsed), `trim_clip {url, start?, seconds?}`, `reconcile` (answers `{generations: {checked, completed, failed, skipped}}` — its describes half went with the Describe page, 2026-10-06), `presign_upload {filename, content_type, size_bytes, scope?}` (for a LOCAL Claude Code client: PUT the bytes to `upload_url`, then use `public_url`; the web chat cannot).
- **trending**: `list_trending` (+ `todo_for` = not done for model X, filtered here because the agency ignores `not_done_by`), `get_trending_item`, `list_profiles`, `list_profile_library {handle, kind: reels|posts}`, `copy_trending_media {id, media}` (→ own-storage URLs; an expired link says to call again after ~60 s), `mark_trending` (exactly one of status | models_done | done_for | undo_for).
- **prompt**: `write_video_prompt` — a PREVIEW: `buildWanJob` → blockers refused before any spend → `assertCanSpend(0.01)` → Gemini analyze → compose; returns `{ready, prompt, blockers, warnings, analysis, usd, uploads_order, settings}`. Nothing is submitted. (These $0.01 are on no row, so the cap never sees them — known, accepted.)
- **act**: `generate_video {clip_url, character_id, outfit_id?, background_id?, misc[], notes?, extra?, ref_assets?, resolution, duration, trim?, dry_run?, allow_repeat?}` — **no prompt input**: notes only, analyze ALWAYS runs server-side (`params.analysisUsd` on the row), then `startWanJob` exactly as `POST /api/video`; order: build → key → duplicate claim → guard → trim + Gemini → insert (the first write). `generate_image` (→ `startSwapJob` with `task`, Gemini inside), `upscale_video` (→ `startUpscaleJob`), `save_to_wardrobe {url, kind, folder?, name?}` (an own-storage URL as a wardrobe row, not copied). Every row carries `params.via = {token, tokenName, at}` through the start cores' `extraParams` (wanStart / swapStart / upscaleStart). Duplicate protection: the row id is a claim from (kind, user, source, character, 2-minute bucket); a twin answers `skipped` with the first id.

## Manage tools (2026-10-03)
Daniel's agent could add (`save_to_wardrobe`) but not rename, move or delete; Daniel: "we need to be able to edit all of
these, and in characters make sure we can edit everything." `src/lib/mcp/tools/manage.ts` (`registerManage`, wired in
`server.ts`) adds 10 tools → **31 in all**. Slice: `opus5-changes/2026-10-03-mcp-manage/` (NOTES.md + patch).
- **wardrobe**: `wardrobe_update {id, name?, folder?, sort?}` (moved without a sort = last there; name/folder null clears),
  `wardrobe_rename_folder {kind, from, to}` (subfolders follow; not into itself; a missing folder is refused),
  `wardrobe_move {ids ≤ 100, folder}` (each in its own tab, last there in the order given), `wardrobe_delete {ids, confirm: true}`
  (answers the characters that lost their default outfit).
- **characters**: `character_create {name, gender, notes?, extra?, settings?}`, `character_update {id, name?, gender?, notes?,
  extra?, settings? (replaces the whole object), default_outfit_id?, avatar_url?}`, `character_delete {id, confirm: true}`,
  `character_asset_add {character_id, role: face|body|expressions, url, name?, make_default?}` (records a picture already on
  storage — uploads nothing; presign_upload or a url the agent has), `character_asset_update {id, is_default?: true, sort?}`,
  `character_asset_delete {id, confirm: true}` (a removed ★ passes to the next by sort = `promoted`; the last face → `has_face`
  false + a warning).
- **Same cores as the routes**: the PATCH / DELETE logic of `/api/wardrobe`, `/api/characters`, `/api/characters/assets` was
  EXTRACTED into `wardrobeServer.ts` (`updateWardrobeItem`, `readRenameFolder` + `renameWardrobeFolder`, `deleteWardrobeItem`,
  `nextWardrobeSort`, the body readers) and `charactersServer.ts` (`readCharacterFields`, `createCharacter`, `updateCharacter`,
  `deleteCharacter`, `addCharacterAsset`, `updateCharacterAsset`, `deleteCharacterAsset`); the routes call them, answers unchanged.
- **Two rules differ from the routes, on purpose**: URLs (`character_asset_add.url`, `avatar_url`) take ANY of the user's own
  pictures on our storage (the server's own-file rule, as `save_to_wardrobe`) + a picture extension — the routes still demand the
  character's own folder. Deletes need `confirm: true` ("Only after the owner asked for this deletion in the chat") and are
  refused while the token is switched off (`guard.budget().paused`); they are free (no cap, no slot). Edits are NOT stopped by
  the switch (like `save_to_wardrobe`).
- **Deletes are rows only, as the routes**: no R2 file is ever removed (no code in `src/` deletes from R2). A character's
  pictures cascade, its videos keep their row with `character_id` null; a wardrobe row's characters lose their default outfit
  (FK set null).
- Answers = the rows in the read tools' shapes (`characterView`; the wardrobe item as `list_wardrobe`).
- Golden `scripts/mcp-manage-golden.mts` (offline, fake DB with the schema's unique / cascade / set-null rules): 84. Walk
  `design/showcase/mcp-manage-walk.mjs` (live :3005, daniel account, makes and deletes only its own rows, proves Daniel's
  characters / pictures / wardrobe rows byte-identical before / after): 38 passed 2026-10-03.

## Wardrobe labels (2026-10-03)
Daniel reorganises his wardrobe with his connected agent: each picture gets a structured label. Migration
`supabase/phase-al-wardrobe-labels.sql` (**APPLIED**): `wardrobe_items.labels jsonb default '{}'` (GIN jsonb_path_ops),
`tags text[] default '{}'` (GIN), `labelled_at`. **Daniel's rule: tags live in ONE place in the app — the finder's search
box matches them; no chips, no tag editor, nothing else in the UI changes.** The agent does all labelling through the
connector → **33 tools**. Slice: `opus5-changes/2026-10-03-wardrobe-labels/` (NOTES.md + patch).
- **The shape** (from Daniel's labelling run, `/Volumes/SSD 1TB/AIOFM/wardrobe_labels/labels.json`, 277 items; quoted verbatim
  in every `labels` description the agent reads): `{name, category: "full outfit"|"top"|"bottom"|"swimwear"|"dress"|"accessory",
  folder (casual|streetwear|lounge|going-out|gym|swim|fall-winter|dress|lingerie), garments[], footwear, accessories[], colors[],
  vibe, settings[], season[], coverage, tags[] (lowercase, ≈8 per item), quality: "good"|"ok", notes, set: "full set"|"single
  piece"|"one-piece"}`. Not enforced beyond: an object, ≤ 8 KB as JSON. The label's `folder` is a word (a suggested
  vocabulary), not the library folder (`wardrobe_move` moves pictures). A `tags` list inside `labels` is LIFTED into the `tags`
  column (joined with any top-level tags) and not kept in `labels` — tags live in one place.
- **Tags**: stored trimmed, lowercased, inner spaces collapsed, deduplicated; ≤ 40 tags × 40 characters (refused beyond, not cut).
- **Tools** (`manage.ts`): `wardrobe_label {id, labels?, tags?, mode}` and `wardrobe_label_many {items: [{id, labels?, tags?}] (1–50),
  mode}`. `mode` merge (default): labels shallow-merged over the stored ones (a key set to `null` is removed), tags unioned;
  set: each of labels / tags GIVEN replaces the stored one (the other is kept; `{}` / `[]` clear). Every entry is checked first
  (`readWardrobeLabels`, pure): any foreign id, a duplicated id or one invalid entry → the whole call refused, nothing written.
  Answers the rows as `list_wardrobe` shows them. Free; not stopped by the Agent switch (an edit, like `save_to_wardrobe`).
- **One-call save**: `save_to_wardrobe {url, kind, folder?, name?, labels?, tags?}` (`act.ts`) — a new item lands labelled
  (checked before anything is written); the same picture saved again gets them merged in (`labelled: true`).
- **`list_wardrobe`**: every item carries `labels` + `tags` (+ `unlabelled: true` when `labels` is `{}`); `tag_counts` = the 50
  most used tags `{tag, count}` in the kind / folder asked, taken BEFORE the label filters (the vocabulary). Filters, all must
  hold: `tags` (ALL) and `any_tags` → SQL `tags @> / &&` (the array literal quoted, so a tag with a comma or quote works);
  `category`, `quality`, `label_folder`, `season` → SQL as one `labels @> {…}` (exact, lowercased); `color`, `setting` (a
  substring of any element: "blue" finds "dark blue", "street" finds "street day") and `unlabelled` → in memory after the
  read. A filter that matches nothing answers an empty list. Server: `listWardrobeForUser(admin, user, kind?, filters?)`,
  `setWardrobeLabels` / `readWardrobeLabels` / `writeWardrobeLabels`, `normalizeTags`, `tagCounts`, `toWardrobeItem` (every read:
  absent → `{}` / `[]`) in `src/lib/wardrobeServer.ts`.
- **The finder** (`WardrobeFinder.tsx`, `matchesWardrobeSearch` in `src/lib/wardrobe.ts`): the search box also matches the tags
  and the label's `name` / `category` / `colors` / `vibe`, case aside — every typed word must appear somewhere ("ribbed
  sandals"). The tiles are unchanged (no chips). `/api/wardrobe` GET returns `labels` + `tags` (the finder reads them).
- Gates: manage golden 141 (section F); walk `design/showcase/wardrobe-labels-walk.mjs` (live :3005, daniel: labels one outfit
  with the first labels.json entry, filters find it, the finder search shows only it with no chip, then restores its labels +
  tags; its `labelled_at` stays stamped) — 19 passed 2026-10-03.

## Atlas keys (2026-10-03)
Daniel: "make the agent through the MCP able to use and see the Atlas keys, name them and change them."
`src/lib/mcp/tools/atlas.ts` (`registerAtlas`, wired in `server.ts`) adds 6 tools → **39 in all**. Slice:
`opus5-changes/2026-10-03-mcp-atlas/` (NOTES.md + patch). Contract of the keys themselves: `docs/ATLAS_KEYS.md`.
- **reads**: `list_atlas_keys {balances?}` — every live key `{id, name, last4, active, created_at}` (the active one first), its
  balance read live from Atlas (`available · cash · bonus · frozen`, one free call per key, no cache — `balances: false` skips
  them) or `balance_error` in words, this week's Atlas spend on it (`week_atlas_usd`, `week_videos` — the Costs page's "This
  week" rule: the last 7 days, completed, unarchived Wan videos + upscales, Σ `params.atlasUsd`, by `params.atlasKey.id` else
  `atlas_key_id`; a removed key's spend under `week.removed_keys`, unrecorded rows as `key_not_recorded_usd`),
  `next_generate_bills`, `removed_keys` (names only). `atlas_balance` — the ACTIVE key's balance + "≈ N minutes of 480p video"
  (`WAN_USD_PER_SECOND["480p"]`); refused in words with no active key / an unreadable one.
- **writes**: `add_atlas_key {key, name?, activate?}` (Atlas checks it first — `validateAtlasKey`; refused with Atlas's words, nothing
  stored; answers the stored row shape + which key bills next; the description says the key passes through the chat and the owner
  can add it in Costs › Keys instead), `rename_atlas_key {id, name}`, `activate_atlas_key {id}` (exactly one active; answers
  `previous` + "The next generate bills <name> ····last4."; the active key again = `already_active`, no write),
  `remove_atlas_key {id, confirm: true}` (soft, as the route: the key erased, name + last4 kept; the active key → the newest
  remaining becomes active, said in `warnings`; the ONLY key → none active and the warning says every generate is refused
  `no_atlas_key` / 428 until one is added or activated — the description warns of both).
- **Rules that differ from the route, on purpose**: every write is refused while the token is switched off (`guard.budget().paused`;
  reads answer); remove needs `confirm: true` and is refused while a job is still pending / processing on that key (a removed
  key's ciphertext is gone, so it could only settle through the webhook). All free: no cap, no slot.
- **The key never comes back out**: answers carry id · name · last4 only; the raw key exists in `add_atlas_key`'s input alone, is
  never logged (a store failure answers fixed words, never the database's message), and the add answer is scrubbed of it.
- **Same store as the routes**: `atlasKeyStore.ts` (`getAtlasKeyState`, `addAtlasKey`, `renameAtlasKey`, `activateAtlasKey`,
  `softDeleteAtlasKey`, `getActiveAtlasKey`) + `getAtlasKeyBalances` — EXTRACTED from `GET /api/account/atlas-balance` (the route
  calls it; answer unchanged). `wanStart` / `upscaleStart` / the act tools already take `getActiveAtlasKey`, so a switch here moves
  the next generate (Studio, Bulk and agent alike).
- Gates: manage golden section G (62: schemas and words, a fake Atlas, refusals write nothing, the only / active-key rules, paused,
  no answer and no log line ever carries a key value or a ciphertext). Walk `design/showcase/mcp-atlas-walk.mjs` (live :3005, daniel:
  lists the real keys, asserts no key value in any answer — each key decrypted in memory, never printed — adds a FAKE key that Atlas
  refuses and proves nothing was stored, renames one INACTIVE key and back (skipped with one key), never touches the active one,
  paused → add refused; Daniel's key rows identical before / after) — 21 passed 2026-10-03.

## Carousels (2026-10-05)
Daniel: "make sure the MCP tool has everything regarding carousels." `src/lib/mcp/tools/carousel.ts` (`registerCarousel`,
wired in `server.ts`) adds 10 tools → **49 in all**. Slice: `opus5-changes/2026-10-05-mcp-carousel/` (NOTES.md + patch).
The carousel contract itself: `docs/CAROUSELS.md`, `docs/BULK_CAROUSELS.md`. Every carousel tool's description carries the
same primer (what a carousel is in one line, the four styles in the designer's words — now "A small change: a hand moves, a
slight head tilt." · big "A clearly visible pose change: arms, head, body angle." · moment "What she does a few seconds
later: laughs, fixes her hair." · pro "The next pose a confident model would strike." — now ≤ 2, the default all four × 2 =
8 slides ≈ $0.23 on the owner's own Atlas key + ≈ $0.004 a photo for the reading, the face rule "the reading decides; the
reference is not sent when the face is hidden", slides ≈ 1–2 min each, out of order).
- **The plan** (every tool that makes slides): `styles?` (1–4 different, in slide order; default all four), `per_style?` (1–6,
  default 2; now capped at 2), `counts?` ({now ≤ 2, big, moment, pro} 1–6, a style without one takes per_style) →
  `readPlan`; a bad plan is refused in words ("Pick 1–4 different styles …").
- **Same cores as the routes, same guard as `generate_video`**: `startCarousel` (POST /api/carousel), `retryCarouselSlide`
  (POST /api/carousel/retry, `source: "manual"`), `createCarouselBatch` / `submitCarouselItem` (the two Bulk routes), the
  app's cancel (PATCH /api/bulk/batch → `cancelled`). Order, every paid tool: reads only (the photo is the user's own picture
  — `ownStoragePathError`, not a video; the character; its face picture; the active Atlas key) → `assertSlot()` +
  `assertCanSpend(estimate)` → the core. Estimate = slides × $0.028 + $0.004 (the reading) per photo — what the rows carry
  (`atlasUsd` per slide, `analysisUsd` on slide 1), which `guard.ts rowSpendUsd` already sums. Every slide row is stamped
  `params.via` through the cores' `extraParams` (startCarousel had it; `retryCarouselSlide` gained `opts.extraParams`,
  merged at its claim; Bulk passes it through `submitCarouselItem`'s `start` boundary — no change to the bulk server). The
  in-flight limit counts **a carousel as ONE job** (2026-10-05, Fable: `guard.ts countInFlight` — every in-flight slide row
  sharing one `params.carousel.id` counts once, `inFlightJobs`; the same helper feeds the Agent page's Status count) until
  its last slide settles. So with `max_in_flight 1` a second carousel waits for the first to settle; **a batch run needs
  `max_in_flight` ≥ the photos you want in parallel** (the app's Bulk runs 2 photos at a time).

| tool | input | answer | refusals |
|---|---|---|---|
| `plan_carousel` (read-only, free) | plan + `photos?` (1–50) | `slides [{idx, name "<style>_<n>", style, n}]`, `slide_count`, `summary`, `per_photo` / `total` `{atlas_usd, reading_usd, total_usd}` | a bad plan |
| `generate_carousel` | `photo_url`, `character_id`, `face_asset_id?` + plan | `carousel_id`, `slides [{id, idx, name, style, n, status}]`, `usd {atlas_usd, reading_usd_est}`, `next` | foreign / video photo, unknown character, no face / not hers, `no_atlas_key: …` (generate_video's words), the guard (cap, slots, paused); the core's 409 "already being made", 422 "Not made: Couldn't read the photo … (carousel <id> …) nothing went to Atlas", 502 "Not made: …" |
| `carousel_again` | `carousel_id` + plan? | as generate_carousel + `again_of` (same photo, character, face; the earlier plan unless given) | unknown carousel, character deleted, as generate_carousel |
| `retry_carousel_slide` | `generation_id` | `{generation_id, carousel_id, slide, status "running", job_ref, usd 0.028}` | not a slide, in flight, done, never got its prompt ("… Make the carousel again. (carousel_again with carousel_id …)") — all before the guard; `no_atlas_key`; the guard (one slide); 502 the submit failed (the slide is failed again) |
| `get_carousel` (read-only) | `carousel_id` | photo, character, face `{asset_id, url, name}`, plan, `reading {shot, face_visible, face_line, use_ref, face_notes, holding, framing, kept}` (null until read), `slides [{id, idx, name, style, n, sentence, status reading the photo / queued / running / done / declined / failed, url, error, declined, retried, settled_by, can_retry}]`, `counts`, `cost {atlas_usd, reading_usd, total_usd}`, `line` "5 of 8 done · 1 declined · 2 in flight", `batch_id?` | not the user's / archived |
| `list_carousels` (read-only) | `character_id?`, `status?` running / done / failed / all, `limit?` 1–50 (10) | newest first: `{carousel_id, created_at, character_id, character_name, photo_url, plan, status, line, slides {of, done, declined, failed, in_flight}, cost, batch_id?}`, `more` | — |
| `create_carousel_batch` | `photo_urls[]` (1–50) OR `photos [{url, name?}]`, `character_id`, `face_asset_id?` + plan | `batch_id`, `total`, `photos`, `slides_per_photo`, `planned {atlas_usd, reading_usd, total_usd}` | a video, the character / face / key (before the guard), the cap for the WHOLE batch (`assertCanSpend` only — nothing is in flight yet), the core's 400s (own files, twice, 50) |
| `run_carousel_batch` | `batch_id`, `max_photos?` 1–10 (3) | `submitted [{idx, name, photo_url, carousel_id, slides, usd}]`, `skipped`, `failed`, `stopped` (words), `left`, `usd`, `next` "call run_carousel_batch again to continue" | cancelled batch; the guard BEFORE EACH photo (refused at the first → isError; later → `stopped`); a photo starts only with ≥ 120 s of the request left; `no_atlas_key` / key refused / cancelled meanwhile → `stopped` |
| `get_carousel_batch` (read-only) | `batch_id` | per photo `{item_id, idx, name, photo_url, state not sent / reading the photo / running / done / failed, carousel_id, line "6 of 8 slides · 1 declined", slides, cost, error?}`, `totals`, `cost {atlas_usd, reading_usd, unsent_atlas_usd, total_usd}`, `zip` (the app's: Bulk › this batch › Download · zip) | not a carousels batch of the user's |
| `cancel_carousel_batch` | `batch_id`, `confirm: true` | `{status "cancelled", changed, not_sent, slides_in_flight, note}` (slides at Atlas finish and are billed) | no confirm; already cancelled / done → `changed: false`. Free; NOT stopped by the Agent switch (a stop) |

- **`list_jobs` / `get_job`**: a slide row reads `mode "carousel"`, `kind "image"`, `carousel {id, idx, of, style, n, slide}`;
  `list_jobs` takes `mode: "carousel"`. `list_atlas_keys`' week spend already counted them.
- **The paste-ready example** — the owner: *"make a carousel of this photo for Elena, moment and pro, 3 each"* →
  `generate_carousel {photo_url: "<the photo on our storage>", character_id: "<Elena's id from list_characters>", styles:
  ["moment", "pro"], per_style: 3}` → 6 slides ≈ $0.17 + $0.004; then `reconcile` + `get_carousel {carousel_id}` until the
  line says "6 of 6 done". A batch: `create_carousel_batch {photo_urls: [...], character_id}` → `run_carousel_batch
  {batch_id}` (again until `left: 0`) → `get_carousel_batch {batch_id}`.
- **Known**: the Bulk monitor in the app auto-resumes a running batch, so with it open the app may send the remaining photos
  too (each photo is only ever sent once — the server's claim). A batch the agent finished stays `running` until the app's
  monitor settles it to `done` (no MCP write does that). The SDK client's 60 s per-call wait vs `generate_carousel` /
  `run_carousel_batch` (≈ 10–40 s per photo) — `max_photos` 3 by default.
- Gates: `npm run mcp:carousel-golden` 96 (offline: the cores stood in at registerCarousel's deps; `createCarouselBatch` and
  `retryCarouselSlide`'s stamp run for real on the fake DB). Walk `design/showcase/mcp-carousel-walk.mjs` (live :3005, on the
  **admin** account where Daniel's real carousels are — `WALK_EMAIL` overrides; $0-cap token minted + revoked; plan, list, get,
  the batch, list_jobs mode carousel, four bad generate bodies refused; Daniel's rows identical before / after): 21 passed
  2026-10-05.

## Known gaps (named, accepted 2026-10-02)
- The guard is best-effort: two parallel paid calls can each pass by one job / one estimate (a locking DB function would fix it).
- A `generate_video` retry that lands in the next 2-minute bucket while the first one is still in its 20–60 s analyze can submit twice (a claims table would fix it).
- The token is in the URL path → visible in Vercel request logs (owner only); rotate/revoke cuts it off.
- No Realtime headlessly: `wait_for_job` / `reconcile` + `get_job` is the poll; the webhook still settles in prod.
- The standard SDK client waits 60 s per call; `generate_video` can take 30–90 s (analyze + upload). claude.ai's wait is unverified → Daniel's first real call.
- `/agent` has no phone tab-bar entry (the URL works at phone width).

## Daniel's first run (the paid gate)
1. `/agent` → Create connector URL → Copy. 2. `claude mcp add --transport http realstagram <url>` (or the claude.ai connector). 3. In a chat: "list my characters" → "show me 3 todo trending reels for Elena" → "generate the first one for Elena at 480p" → the row lands in Studio with `params.via` and is priced on the Atlas key. Fable checks the row + `via` stamp in the DB.
