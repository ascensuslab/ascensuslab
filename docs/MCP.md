# The MCP server — Realstagram as tools for a Claude agent (2026-10-02)

> **2026-11-19 (RC3): 90 tools.** `list_recipes` (each Studio mode as code: its settings, steps and inputs) and
> `run_recipe` (= `run_workflow builtin:<recipe>`, the same answer) — `docs/RECIPES.md`.
>
> **2026-11-19: 88 tools.** The four review tools (`present_review`, `get_review`, `list_reviews`, `close_review`) were
> removed with the Reviews board (`docs/REVIEWS.md`). Counts of 92 below are from before.

**What it is.** `POST https://www.realstagram.ai/api/mcp/<token>` is a remote MCP server (Streamable HTTP, stateless, JSON
answers) that exposes the app's own server logic as **80 tools** (21 on 2026-10-02; + manage, labels, API keys
2026-10-03; + carousels 2026-10-05; + models, sent + notes 2026-10-06; + workflows 2026-10-07; + the system library's
delete / restore, RAW 2026-10-07; + mark_done / unmark_done / get_copy_job, Hairline E2 2026-10-12; + present_review / get_review / list_reviews / close_review,
Hairline A1 2026-10-12 → 78; + export_zip, list_agency_names, Hairline E3 / E4 2026-10-12 → 80). Daniel connects it to the Claude he already pays for —
claude.ai (Settings › Connectors › Add custom connector), Claude Code (`claude mcp add --transport http realstagram <url>`),
VS Code (same command) — and then just talks: "do 5 for Elena from today's trending, Qwen reference first where the outfit
matters, 480p". The agent reads Trending, his characters (every reference version), wardrobe and Misc, writes notes, lets
the Gemini analysis write the Wan prompt, generates, waits, reports. **No rules live in the app** (Daniel: he keeps them
where he chats, e.g. a CLAUDE.md). The in-app **Claude connector** box (on Settings, `/settings#connect`, since ST1 2026-11-05 — `docs/SETTINGS.md`; on Costs,
`/credits#connect`, from R2 2026-10-17 — the account menu's Connect lands on it; before, the Agent tab's Connect panel, and before
Hairline A1 the `/agent` page) holds:
the URL (shown in full once; masked `…/api/mcp/rs_8f3k…q2Lw` + "New token" afterwards), the three connect cards, Safety
(Agent on/off, Daily cap $, Jobs in flight), Status (created, last used, today's spend, in flight), Revoke.

**R1 (2026-10-15) — the MCP is the agent.** The in-app chat agent was retired (docs/AGENT.md); the Agent tab was the reviews
only (the thread of reviews, the board, Connect) — and R2 (2026-10-17) removed the tab: the reviews are at `/reviews`, Connect
is the box on Costs (on Settings since ST1, 2026-11-05). Three rules since, for every tool: (1) **facts, not opinion** — a
description says what the tool does, what it takes and what it answers; the steering ("ONE reel only — never a chain of
generate_video calls", "you are blocked — an unanswered paid question is not a yes", "tell the owner…", "copy only the
picks", "reuse that vocabulary") went, every fact stayed (a timed-out call keeps running; the 14 s clip cap; the ids);
the destructive tools keep their `confirm: true` sentences and the server keeps Daniel's two instruction sentences.
(2) **compact answers** — `get_run` / `wait_for_run` / `run_workflow` / `run_preset` / `cancel_run` / `continue_run` answer
`{id, short_id, status, workflow, counts, cost, items [{id "5e35/c-005", run_id, label, status, outputs [{url, poster,
status, error, job_id}], cost_usd, error}], failed_step, hint}`; `get_job` / `wait_for_job` / `list_jobs` answer the Feed's
fields (`id, short_id, status, kind, model, label, output_urls, poster, cost, error, character_id, sent, note,
workflow_run`); `full: true` = the old whole answer (every step's request / response). An item reads ≈ 0.4 KB (a 33-item batch ≈ 13 KB)
instead of 50–140 KB. (3) **short ids everywhere** — `src/lib/mcp/ids.ts`: a uuid, 4+ hex of it ("5e35") or an output id
("5e35/c-005", also "5e35/p-005" / "5e35/output_5") resolves scoped to the user in get_run / wait_for_run / cancel_run /
continue_run / get_job / wait_for_job (and every tool that reads a job by id); two matches are refused in words. The page
reads: list_trending / list_profiles / list_profile_library (Trending), list_jobs (the Feed — `workflow_run` groups it by
run, `since` by day; no get_feed needed), list_runs (History), list_characters, list_wardrobe (the Library), list_reviews
(`/reviews`). A media list with marks is ONE present_review (custom, choice "mark" — docs/REVIEWS.md). The owner's Trending selection
reaches the agent as text: Select › **Copy ids** (one id a line) → `get_trending_item {ids}` answers each item compact and
ready to run (`url` = our storage copy with the store source, `for` = the D14 character, `done_for`, `copies`; gone ids
under `missing`). The one-page
map: **`docs/MCP_CHEATSHEET.md`**.

Slices: `opus5-changes/2026-10-02-mcp/{auth,read,act}/` (NOTES.md + patch each); the plan with the binding contract is
`opus5-changes/2026-10-02-mcp/PLAN.md`. Package: `@modelcontextprotocol/sdk` ^1.32 (`McpServer` +
`WebStandardStreamableHTTPServerTransport`, one transport per request, `sessionIdGenerator: undefined`), `zod` ^3.

## Files
| file | what |
|---|---|
| `supabase/phase-ak-api-tokens.sql` | **APPLIED 2026-10-02.** `api_tokens(id, user_id, name, token_hash sha256 hex unique, token_hint, created_at, last_used_at, revoked_at, daily_usd_cap, max_in_flight, paused)`; RLS select-own; the browser role never gets `token_hash` |
| `src/lib/mcp/types.ts` | `McpCtx {userId, tokenId, tokenName, admin, guard, deadlineMs?}`, `Guard` |
| `src/lib/mcp/auth.ts` | `resolveToken` (sha256 vs the table, not revoked, `profiles.is_active`), `createToken` (raw `rs_<32 base64url>` shown once), rotate, revoke, `touch` |
| `supabase/phase-aw-spend-guard.sql` | **APPLIED 2026-10-12 (E3).** `spend_claims` + `claim_spend(user, token, usd, in_flight_delta)` / `release_spend(user, claim)` and their helpers — the atomic guard ("Money guards …" below) |
| `src/lib/mcp/guard.ts` | (since E3 the decision is ONE `claim_spend` call — "Money guards …" below) `assertCanSpend(estUsd)` vs today's (UTC) spend of rows stamped `params.via.token = this token` (Wan `atlasUsd` + `analysisUsd`, swap gpu/estimate + `promptMeta.usd`, upscale `atlasUsd`) + this token's workflow steps' own spend (`workflow_steps.usd`, `generation_id` null — 2026-10-07, "Workflows" below), `assertSlot()` vs the ACCOUNT's pending/processing rows of the last 24 h (a carousel's slide rows = one job, 2026-10-05), `paused`; atomic since E3 (the database decides and records the claim; the best-effort read stays only as the fallback before the migration) |
| `src/lib/mcp/server.ts`, `http.ts` | `buildServer(ctx)` registers every tool module; the fixed instructions ("You operate Realstagram for its owner through these tools. The owner's chat message is the instruction; ask before anything paid you are unsure about.") |
| `src/app/api/mcp/[token]/route.ts` | POST only (GET/DELETE with a valid token → 405; GET `/api/mcp` → 404); 401 uniform for malformed/unknown/revoked, 403 deactivated, 503 naming the SQL file if the table is missing; `maxDuration 300`; `ctx.deadlineMs = start + 280 s` |
| `src/app/api/account/api-tokens/route.ts` | session: GET list (masked) / POST create (raw once; `{replace: id}` = rotate) / PATCH cap, in-flight, paused / DELETE revoke |
| `src/components/costs/ConnectPanel.tsx` (on `/credits`, `#connect`) | the Claude connector box (R2; was the Agent tab's Connect panel) |
| `src/lib/mcp/tools/*.ts` | the tools (below); `wanJobBuild.ts` (server-side character → pictures, like the Studio's applyCharacter + batch-wan's snapshot), `analyzeClip.ts` (the analyze route's setup), `presign.ts` (the presign route's rules) |
| `src/middleware.ts` | `/api/mcp` and `/api/mcp/*` pass without a session (the route resolves the token) |
| `next.config.ts` | `/api/mcp/*` traces ffmpeg + sharp (Vercel) |
| `scripts/mcp-golden.mts` · `mcp-read-golden.mts` · `mcp-act-golden.mts` · `mcp-manage-golden.mts` · `mcp-carousel-golden.mts` · `mcp-models-golden.mts` · `mcp-notes-golden.mts` · `mcp-workflows-golden.mts` | `npm run mcp:golden` 127 · `mcp:read-golden` 213 · `mcp:act-golden` 90 (+1 `note`, 2026-10-06) · `npm run mcp:manage-golden` 204 (84 + the labels' 57 + the API keys' 62 + the no-name check, 2026-10-03/06) · `mcp:carousel-golden` 98 (2026-10-05; +1 `note`) · `mcp:models-golden` 104 (2026-10-06) · `mcp:notes-golden` 48 (2026-10-06; it pins the 71) · `mcp:workflows-golden` 155 (2026-10-07; RAW + the system library) — all offline (fake DB, network blocked) |
| `design/showcase/mcp-auth-smoke.mjs` · `mcp-walk.mjs` | live against :3005 — 31 + 16 passed 2026-10-02 (tokens minted + revoked, every read tool, act tools refused by a $0 cap / 0 in flight, no rows written) |

## Tools (the first 21 of the 80 — the groups below add the rest)
- **budget**: `get_budget` (cap, spent today, in flight, paused), `wan_price {resolution, seconds}`.
- **read**: `list_characters` (every picture version per kind — face / body / expressions, and EX1's `extra` with its label — with id/url/name/is_default, SL1's `slot` (1–18, null = in no slot) and `nobg_url` (its no-background copy, null = none yet), `default_assets`, `default_outfit`, `has_face`), `list_wardrobe {kind: outfit|background|misc|all, folder?}` (+ every folder path), `get_job {id}` (status, `output_urls`, raw_urls for swaps, the shipped prompt, settings, cost, settled_by, `via`, the Job), `list_jobs`, `wait_for_job {id, timeout_seconds ≤ 50}` (one reconcile, then a 3 s poll; says "still running" with elapsed), `trim_clip {url, start?, seconds?}`, `reconcile` (answers `{generations: {checked, completed, failed, skipped}}` — its describes half went with the Describe page, 2026-10-06), `presign_upload {filename, content_type, size_bytes, scope?}` (for a LOCAL Claude Code client: PUT the bytes to `upload_url`, then use `public_url`; the web chat cannot; since 2026-10-06 also audio/* ≤ 50 MB into uploads — `src/lib/mcp/presign.ts`, the MCP's own rule; the app's route is unchanged).
- **trending**: `list_trending` (+ `todo_for` = not done for model X, filtered here because the agency ignores `not_done_by`), `get_trending_item`, `list_profiles`, `list_profile_library {handle, kind: reels|posts}`, `copy_trending_media {id, media}` (→ own-storage URLs; an expired link says to call again after ~60 s; E2: or `{items}` in the background), `mark_trending` (exactly one of status | models_done | done_for | undo_for). E2: `mark_done` / `unmark_done` / `get_copy_job`, `done_for` on every item — see the E2 section.
- **prompt**: `write_video_prompt` — a PREVIEW: `buildWanJob` → blockers refused before any spend → `assertCanSpend(0.01)` → Gemini analyze → compose; returns `{ready, prompt, blockers, warnings, analysis, usd, uploads_order, settings}`. Nothing is submitted. (These $0.01 are on no row, so the cap never sees them — known, accepted.)
- **export** (E3): `export_zip {ids, pattern?}` — a zip of finished work on our storage, every file named by a pattern ("Money guards …" › "Export with naming" below).
- **act**: `generate_video {clip_url, character_id, outfit_id?, background_id?, misc[], notes?, extra?, ref_assets?, resolution, duration, trim?, dry_run?, allow_repeat?}` — **no prompt input**: notes only, analyze ALWAYS runs server-side (`params.analysisUsd` on the row), then `startWanJob` exactly as `POST /api/video`; order: build → key → duplicate claim → guard → trim + Gemini → insert (the first write). `generate_image` (→ `startSwapJob` with `task`, Gemini inside), `upscale_video` (→ `startUpscaleJob`; `resolution` REQUIRED in words since E3 — left out it answers *Not sent: upscale_video needs a resolution — "720p" or "1080p" (60 fps, $0.003 per second of video either way). There is no default: pass resolution and call again.*), `save_to_wardrobe {url, kind, folder?, name?}` (an own-storage URL as a Library row, not copied; since E3 the folder sits under the kind's top folder, the picture is pre-flighted, `made_by` "agent" — "The Library after phase-ap" below). Every row carries `params.via = {token, tokenName, at}` through the start cores' `extraParams` (wanStart / swapStart / upscaleStart). Duplicate protection: the row id is a claim from (kind, user, source, character, 2-minute bucket); a twin answers `skipped` with the first id.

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
  `character_asset_add {character_id, role: face|body|expressions|extra, url, name?, make_default?, for_use?, label?}` (EX1, 2026-10-25: an
  `extra` = any other picture of hers — `label` required, never the ★; "the extras migration is not applied yet" before phase-bp) (records a picture already on
  storage — uploads nothing; presign_upload or a url the agent has), `character_asset_update {id, is_default?: true, sort?, for_use?, label?}` (E2),
  `character_asset_delete {id, confirm: true}` (a removed ★ passes to the next by sort = `promoted`; the last face → `has_face`
  false + a warning).
- **Slots (SL1, 2026-11-11 — `docs/CHARACTERS_BULK_WAN.md` "Slots (SL1)", phase-cf)**: her 18 numbered reference pictures
  (01 Face front … 18 Looking up and away — `src/lib/characterSlots.ts`; the tools' descriptions name all 18).
  `character_asset_add {…, slot?: 1–18, replace?, nobg_url?}` — with a slot, `role` may be left out (it follows the slot: 01
  face ★, 08 body ★, every other slot an extra labelled with its name; for_use any); a role / ★ / use / label the slot does not
  give is refused in words; a filled slot → her extras as "{name} 2" (`placed: "extras"` + a `note`), unless `replace: true`
  (the new one takes the slot, the old entry is removed, its FILE stays — `replaced` = its id); `nobg_url` = the copy, which
  must sit in HER folder (the route's rule — unlike `url`) and be a PNG (its file is read: "The no-background copy is JPEG;
  it must be a PNG …"). `character_asset_update {id, slot?: 1–18 | null, nobg_url?}` — a
  slot = Put in a slot (a filled one swaps: the picture there becomes an extra under the slot's name, or "{name} 2"); null =
  Move to Extras; `slot` goes alone; a slotted picture's `is_default` / `for_use` / `label` are its slot's (a change is
  refused). `character_asset_delete` of a slotted picture promotes nothing (removing 01 leaves the face ★ empty). While 01 /
  08 are filled, a picture of no slot is never made the ★ ("Slot 01 holds her main face …"). Before phase-cf is applied a slot
  or a copy answers "the slots migration is not applied yet (supabase/phase-cf-character-asset-slots.sql)" — nothing written;
  every other call as before. `mcp:manage-golden` (SL1 section), `mcp:read-golden`, `slots:golden`.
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
- **Descriptions (phase-bb, 2026-10-14, slice H4; AN1, 2026-10-29 — the derived line only):** each outfit may carry
  `description` — one line ≤ 120 characters, garment-first, its name in the Copy sheet and the Studio. It is only ever
  DERIVED from the labels (`garments` → `vibe` → `settings`; free, `description_model` "labels"; a labels write re-derives
  it) — the model-written describe of an unlabelled outfit and its backfill script are gone (AN1). `save_to_wardrobe` with
  `labels` writes the derived line in the same insert and its answer's `item` carries `description` (+ `description_model`
  "labels"); without labels (or a line from them) the item has **no** `description` / `description_model` keys at all
  (`withLineOnly`; an existing item keeps the line it has). Nothing runs after the answer. The label shape
  (`LABEL_SHAPE_WORDS`) lives in `src/lib/wardrobeDescribe.ts`, re-exported by `manage.ts`. Still 92 tools.

## API keys (2026-10-03; the provider's name out 2026-10-06; every provider 2026-10-30 — PK1)
**PK1 (2026-10-30 — `docs/PROVIDER_KEYS.md`)**: the six tools take an optional `provider` — absent = the media key (as
below, word for word; the tools still never name that provider), `"openrouter"` = the LLM key, `"runpod"` = the GPU key.
`add_key` takes `endpoint` (the swap worker's endpoint id on the owner's RunPod account — required for `"runpod"`, refused
for the others; the key is checked against it). `list_keys {provider: "openrouter"}` answers each key's spend (`usage
{used, cap, left}` — OpenRouter's `/key`, free); `key_balance {provider: "openrouter"}` the active key's; RunPod has no balance read.
The refusals name whose key is missing: `no_key:` (media) · `no_openrouter_key:` · `no_runpod_key:` (src/lib/mcp/keyWords.ts)
— generate_video / write_video_prompt (the analysis), generate_image (the writer + the GPU), the carousel tools (the
reading) and run_workflow / run_preset (every provider the run bills; a dry run says `missing_keys`) refuse before the guard.
Still 92 tools. The store is `providerKeyStore.ts` (one table `provider_keys`, phase-bs; `atlasKeyStore.ts` its Atlas face).
Daniel: "make the agent through the MCP able to use and see the Atlas keys, name them and change them."
**Renamed 2026-10-06** (docs/MODELS.md §3 E — Daniel: "don't mention Atlas anywhere — we are Realstagram and Atlas just
enables us"): `list_atlas_keys` → `list_keys`, `atlas_balance` → `key_balance`, `add_atlas_key` → `add_key`,
`rename_atlas_key` → `rename_key`, `activate_atlas_key` → `activate_key`, `remove_atlas_key` → `remove_key`. Answer keys:
`week_atlas_usd` → `week_key_usd`, `week.total_atlas_usd` → `week.total_key_usd`; elsewhere `get_job` / `list_jobs` /
`wait_for_job` `cost.atlas_usd` → `cost.key_usd`, `generate_video {dry_run}` `atlas_key` → `key`, every carousel tool's
`atlas_usd` → `key_usd` and `get_carousel_batch` `cost.unsent_atlas_usd` → `cost.unsent_key_usd`. No tool title, description,
input description, refusal or answer word of ours names the provider (the act / read / manage / carousel goldens check
tools/list). The refusal code in the agent's words is `no_key` ("no_key: this account has no active key, …" — was
`no_atlas_key: …`); the HTTP routes keep answering `no_atlas_key` (428), which the app switches on. A key added without a
name is "API key" / "API key N" (the tool, the key dialog and the store alike). The start cores' row errors lost the name
too (`The key "<name>" was refused (HTTP …)`, "Uploading … failed", "The server stopped before the slide was sent"); the
transport's own words (`src/lib/atlas.ts`, `src/lib/wanSettle.ts`) are slice B's — see
`opus5-changes/2026-10-07-models/e-no-provider-name/NOTES.md` §Glue. The `job_ref` prefix `atlas:` stays (a reference).
`src/lib/mcp/tools/atlas.ts` (`registerAtlas`, wired in `server.ts`) adds 6 tools → **39 in all**. Slice:
`opus5-changes/2026-10-03-mcp-atlas/` (NOTES.md + patch). Contract of the keys themselves: `docs/ATLAS_KEYS.md`.
- **reads**: `list_keys {balances?}` — every live key `{id, name, last4, active, created_at}` (the active one first), its
  balance read live (`available · cash · bonus · frozen`, one free call per key, no cache — `balances: false` skips
  them) or `balance_error` in words, this week's spend on it (`week_key_usd`, `week_videos` — the Costs page's "This
  week" rule: the last 7 days, completed, unarchived Wan videos + upscales, Σ `params.atlasUsd`, by `params.atlasKey.id` else
  `atlas_key_id`; a removed key's spend under `week.removed_keys`, unrecorded rows as `key_not_recorded_usd`),
  `next_generate_bills`, `removed_keys` (names only). `key_balance` — the ACTIVE key's balance + "≈ N minutes of 480p video"
  (`WAN_USD_PER_SECOND["480p"]`); refused in words with no active key / an unreadable one.
- **writes**: `add_key {key, name?, activate?}` (checked first — `validateAtlasKey`; refused with the check's words, nothing
  stored; answers the stored row shape + which key bills next; the description says the key passes through the chat and the owner
  can add it in Settings › Keys instead — ST1; Costs › Keys before), `rename_key {id, name}`, `activate_key {id}` (exactly one active; answers
  `previous` + "The next generate bills <name> ····last4."; the active key again = `already_active`, no write),
  `remove_key {id, confirm: true}` (soft, as the route: the key erased, name + last4 kept; the active key → the newest
  remaining becomes active, said in `warnings`; the ONLY key → none active and the warning says every generate is refused
  `no_key` / 428 until one is added or activated — the description warns of both).
- **Rules that differ from the route, on purpose**: every write is refused while the token is switched off (`guard.budget().paused`;
  reads answer); remove needs `confirm: true` and is refused while a job is still pending / processing on that key (a removed
  key's ciphertext is gone, so it could only settle through the webhook). All free: no cap, no slot.
- **The key never comes back out**: answers carry id · name · last4 only; the raw key exists in `add_key`'s input alone, is
  never logged (a store failure answers fixed words, never the database's message), and the add answer is scrubbed of it.
- **Same store as the routes**: `atlasKeyStore.ts` (`getAtlasKeyState`, `addAtlasKey`, `renameAtlasKey`, `activateAtlasKey`,
  `softDeleteAtlasKey`, `getActiveAtlasKey`) + `getAtlasKeyBalances` — EXTRACTED from `GET /api/account/atlas-balance` (2026-10-03;
  that Atlas route is gone since PK1 F, 2026-10-30 — `/api/account/key-balances` reads the store's `getProviderKeyBalances`).
  `wanStart` / `upscaleStart` / the act tools already take `getActiveAtlasKey`, so a switch here moves the next generate
  (Studio, Bulk and agent alike).
- Gates: manage golden section G (63 since 2026-10-06 — + no title or description names the provider; schemas and words, a fake provider, refusals write nothing, the only / active-key rules, paused,
  no answer and no log line ever carries a key value or a ciphertext). Walk `design/showcase/mcp-atlas-walk.mjs` (live :3005, daniel:
  lists the real keys, asserts no key value in any answer — each key decrypted in memory, never printed — adds a FAKE key that the provider
  refuses and proves nothing was stored, renames one INACTIVE key and back (skipped with one key), never touches the active one,
  paused → add refused; Daniel's key rows identical before / after) — 21 passed 2026-10-03.

## Carousels (2026-10-05)
Daniel: "make sure the MCP tool has everything regarding carousels." `src/lib/mcp/tools/carousel.ts` (`registerCarousel`,
wired in `server.ts`) adds 10 tools → **49 in all**. Slice: `opus5-changes/2026-10-05-mcp-carousel/` (NOTES.md + patch).
The carousel contract itself: `docs/CAROUSELS.md`, `docs/BULK_CAROUSELS.md`. Every carousel tool's description carries the
same primer (what a carousel is in one line, the four styles in the designer's words — now "A small change: a hand moves, a
slight head tilt." · big "A clearly visible pose change: arms, head, body angle." · moment "What she does a few seconds
later: laughs, fixes her hair." · pro "The next pose a confident model would strike." — now ≤ 2, the default all four × 2 =
8 slides ≈ $0.23 on the owner's own key + ≈ $0.004 a photo for the reading, the face rule "the reading decides; the
reference is not sent when the face is hidden", slides ≈ 1–2 min each, out of order).
- **The plan** (every tool that makes slides): `styles?` (1–4 different, in slide order; default all four), `per_style?` (1–6,
  default 2; now capped at 2), `counts?` ({now ≤ 2, big, moment, pro} 1–6, a style without one takes per_style) →
  `readPlan`; a bad plan is refused in words ("Pick 1–4 different styles …").
- **Same cores as the routes, same guard as `generate_video`**: `startCarousel` (POST /api/carousel), `retryCarouselSlide`
  (POST /api/carousel/retry, `source: "manual"`), `createCarouselBatch` / `submitCarouselItem` (the two Bulk routes), the
  app's cancel (PATCH /api/bulk/batch → `cancelled`). Order, every paid tool: reads only (the photo is the user's own picture
  — `ownStoragePathError`, not a video; the character; its face picture; the active key) → `assertSlot()` +
  `assertCanSpend(estimate)` → the core. Estimate = slides × $0.028 + $0.004 (the reading) per photo — what the rows carry
  (`atlasUsd` per slide, `analysisUsd` on slide 1), which `guard.ts rowSpendUsd` already sums. Every slide row is stamped
  `params.via` through the cores' `extraParams` (startCarousel had it; `retryCarouselSlide` gained `opts.extraParams`,
  merged at its claim; Bulk passes it through `submitCarouselItem`'s `start` boundary — no change to the bulk server). The
  in-flight limit counts **a carousel as ONE job** (2026-10-05, Fable: `guard.ts countInFlight` — every in-flight slide row
  sharing one `params.carousel.id` counts once, `inFlightJobs`; the same helper feeds the connector box's Status count on Settings) until
  its last slide settles. So with `max_in_flight 1` a second carousel waits for the first to settle; **a batch run needs
  `max_in_flight` ≥ the photos you want in parallel** (the app's Bulk runs 2 photos at a time).

| tool | input | answer | refusals |
|---|---|---|---|
| `plan_carousel` (read-only, free) | plan + `photos?` (1–50) | `slides [{idx, name "<style>_<n>", style, n}]`, `slide_count`, `summary`, `per_photo` / `total` `{key_usd, reading_usd, total_usd}` | a bad plan |
| `generate_carousel` | `photo_url`, `character_id`, `face_asset_id?` + plan | `carousel_id`, `slides [{id, idx, name, style, n, status}]`, `usd {key_usd, reading_usd_est}`, `next` | foreign / video photo, unknown character, no face / not hers, `no_key: …` (generate_video's words), the guard (cap, slots, paused); the core's 409 "already being made", 422 "Not made: Couldn't read the photo … (carousel <id> …) no slide was sent", 502 "Not made: …" |
| `carousel_again` | `carousel_id` + plan? | as generate_carousel + `again_of` (same photo, character, face; the earlier plan unless given) | unknown carousel, character deleted, as generate_carousel |
| `retry_carousel_slide` | `generation_id` | `{generation_id, carousel_id, slide, status "running", job_ref, usd 0.028}` | not a slide, in flight, done, never got its prompt ("… Make the carousel again. (carousel_again with carousel_id …)") — all before the guard; `no_key`; the guard (one slide); 502 the submit failed (the slide is failed again) |
| `get_carousel` (read-only) | `carousel_id` | photo, character, face `{asset_id, url, name}`, plan, `reading {shot, face_visible, face_line, use_ref, face_notes, holding, framing, kept}` (null until read), `slides [{id, idx, name, style, n, sentence, status reading the photo / queued / running / done / declined / failed, url, error, declined, retried, settled_by, can_retry}]`, `counts`, `cost {key_usd, reading_usd, total_usd}`, `line` "5 of 8 done · 1 declined · 2 in flight", `batch_id?` | not the user's / archived |
| `list_carousels` (read-only) | `character_id?`, `status?` running / done / failed / all, `limit?` 1–50 (10) | newest first: `{carousel_id, created_at, character_id, character_name, photo_url, plan, status, line, slides {of, done, declined, failed, in_flight}, slide_urls [{idx, name, url}] (E3), keeps_failing? + note (E3), cost, batch_id?}`, `more` | — |
| `create_carousel_batch` | `photo_urls[]` (1–50) OR `photos [{url, name?}]`, `character_id`, `face_asset_id?` + plan | `batch_id`, `total`, `photos`, `slides_per_photo`, `planned {key_usd, reading_usd, total_usd}` | a video, the character / face / key (before the guard), the cap for the WHOLE batch (`assertCanSpend` only — nothing is in flight yet), the core's 400s (own files, twice, 50) |
| `run_carousel_batch` | `batch_id`, `max_photos?` 1–50 (default every unsent photo; E3 — past 3 it answers `{job_id, status "sending"}` at once and sends in the background) | `submitted [{idx, name, photo_url, carousel_id, slides, usd}]`, `skipped`, `failed`, `stopped` (words), `left`, `usd`, `next` "call run_carousel_batch again to continue" | cancelled batch; the guard BEFORE EACH photo (refused at the first → isError; later → `stopped`); a photo starts only with ≥ 120 s of the request left; `no_key` / key refused / cancelled meanwhile → `stopped` |
| `get_carousel_batch` (read-only) | `batch_id` | per photo `{item_id, idx, name, photo_url, state not sent / reading the photo / running / done / failed, carousel_id, line "6 of 8 slides · 1 declined", slides, cost, error?}`, `totals`, `cost {key_usd, reading_usd, unsent_key_usd, total_usd}`, `zip` (the app's: Bulk › this batch › Download · zip) | not a carousels batch of the user's |
| `cancel_carousel_batch` | `batch_id`, `confirm: true` | `{status "cancelled", changed, not_sent, slides_in_flight, note}` (slides already sent finish and are billed) | no confirm; already cancelled / done → `changed: false`. Free; NOT stopped by the Agent switch (a stop) |

- **`list_jobs` / `get_job`**: a slide row reads `mode "carousel"`, `kind "image"`, `carousel {id, idx, of, style, n, slide}`;
  `list_jobs` takes `mode: "carousel"`. `list_keys`' week spend already counted them.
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

## Models (2026-10-06)
Daniel: "my agent, through the MCP, gets full access to every model that matters; very agentic friendly." The contract is
`docs/MODELS.md` (a model = a catalog record + its input schema; zero code per model). `src/lib/mcp/tools/models.ts`
(`registerModels`, wired in `server.ts`) adds 3 tools → **52 in all**. Slice: `opus5-changes/2026-10-07-models/c-mcp/`
(NOTES.md + patch). Same cores as the page's routes: `listCatalog` / `getModel` / `getModelReadme` / `snapshotSyncedAt`
(`src/lib/models/catalog.ts`), `validateInputs` / `estimateUsd` (`validate.ts`), `startModelRun` (`run.ts`, the core of
`POST /api/models/run`) — injectable at `registerModels`' deps; the catalog is imported on first use (the snapshot is ≈ 0.6 MB).
- **The provider is never named** (Daniel: "we are Realstagram; it just enables us"): every catalog text the agent reads (names,
  profiles, families, tags, field descriptions and option labels, the readme, the example, the cores' refusal words) passes
  through `read.ts noProvider`; the provider's own models (ids `atlascloud/…`) are shown as **`realstagram/…`**
  (`agentModelId`) and either spelling runs (`catalogModelId`); a run's `job_ref` drops the transport's `atlas:` prefix
  (`agentJobRef`); the readme loses its code blocks (API samples — `run_model` is the way in), pictures and provider links;
  example files become placeholders ("<your image: presign_upload → public_url, or a data: URI>"). The no-key refusal reads
  `no_key: …` (act's `no_atlas_key` words without the name). A voice option called "Atlas — …" is a product's voice, kept.
- **PV1 (2026-10-30 — docs/MODELS.md "Providers (PV1)"; still 92 tools): the provider NAMED AS DATA, the words stay clean.**
  Every `list_models` entry carries `provider` (the media models "atlas"); `list_models` takes `provider: atlas | openrouter |
  runpod | any` (default atlas = the answer as before + that field): `openrouter` the language models an LLM step calls — the
  curated seven, `all: true` every listable one (375), `query` over id / name / vendor — each {id `llm:<model id>`, provider, kind
  llm, name, vendor, context, reads, json, price {in_per_m, out_per_m}, free, curated_note}; `runpod` the GPU worker
  (`worker:qwen21-bfs`, run with `generate_image`); `any` all of them after the media models (a media `kind` keeps the media models
  only). `model_info` on a language model (its `llm:` key, or a bare id no media model has) → the entry + `inputs` (the llm node's
  ports for it, as the Playground's LLM page shows them) + `run_with: { tool: "run_workflow", definition }` — the one-step
  definition (`oneStep.ts llmDefinition`) `run_workflow { definition, inputs }` runs on the owner's own key (get_run shows the
  answer); on the worker → its entry + "generate_image runs it". `run_model` refuses a language model (pointing at `run_with` /
  `run_workflow`) and the worker (`generate_image`) before anything is read or spent. A job's `run` view (get_job / list_jobs)
  carries `provider` too. `mcp:models-golden` P; tools/list names no provider outside list_models' `provider` enum (B, and
  `mcp:notes-golden` B).
- **Order of `run_model`** (act.ts's rule, nothing written or spent before the guard): `getModel` (unknown → "No model "x".
  list_models has the ids") → `unsupported` refused → `validateInputs` (every error at once: "Not sent — fix these:\n- …",
  nothing written) → the character (`ownsCharacter`) → a model billed by its INPUT clip (`input_media_duration`) has that clip
  measured (run.ts's rule: the first video file, downloaded from our storage or its data: URI, probed) → `estimateUsd` →
  **`dry_run` answers here** (the key's NAME read with `getAtlasKeyState`, never the key) → the active key (`no_key`) →
  the duplicate claim `claimIds(["model", user, model, sha256(body)])` + `claimDecision` (a live / finished twin → `skipped`;
  `allow_repeat` skips the claim) → `assertSlot()` + `assertCanSpend(estimate.usd, "model run")` → `startModelRun` with the
  raw inputs, the claim id, the deadline and `extraParams: ctx.guard.stamp()` (`params.via`). The core's refusals in words:
  428 → `no_key`, 400 + errors → the list, 409 → `skipped`, 502 → its words + the generation id.
- **The cap**: the row carries `params.atlasUsd` = the estimate (run.ts), which `guard.ts rowSpendUsd`'s fallback branch sums
  for mode "model" (0 once failed). `list_keys`' week spend counts run rows (`weekSpendByKey` reads `params.run`).

| tool | input | answer | refusals |
|---|---|---|---|
| `list_models` (read-only, free) | `vertical?` influencer (default) / ecommerce / any, `kind?` video / image / audio / tools (the task: upscalers, photo clean-up, relight) / any, `all?` (every model, 413), `query?` (every word in the id / name / family / tags), `tiers?` (default false) | `models [{id, name, kind, task, price {from_usd, unit, text, billed} (the cheapest tier; with `tiers: true` also `tiers [{label, unit, usd, estimated, inputs = the input values that select the tier}]`), profile, tags, family, developer, curated_note?}]`, `count`, `curated`, `prices_as_of` (the snapshot's `syncedAt`), `note`. A list over 80 models (`all` unfiltered) leaves out profile / tags / family. Sizes on the real catalog: curated 67 ≈ 35 KB (≈ 69 KB with tiers), `all` 413 ≈ 105 KB (≈ 261 KB with tiers) | — (nothing matches → an empty list in words) |
| `model_info` (read-only, free) | `model` | `{id, name, kind, task, endpoint, price (as above, every tier), inputs [{name, kind, required, default?, nullable?, forced?, options? [{value, label}], min? / max? / step?, accept?, minItems? / maxItems?, itemObject?, description}] (hidden ones omitted), example_inputs (only sendable inputs; files → placeholders), readme (≤ 2,000 chars, scrubbed), estimate_rule, how_to_send_files, unsupported?}` | unknown model; the schema unreadable ("Could not read the inputs of x right now …") |
| `run_model` | `model`, `inputs` (by name, as model_info lists them), `note?` (≤ 2,000), `character_id?` (UUID, recorded on the job), `dry_run?`, `allow_repeat?` | `{id, generation_id, job_ref, model, name, estimate {usd, row, unit, units, estimated, text}, inputs (the body less model and hidden switches; data: URIs as "data:image/png, 412 KB — stored on our storage when it runs"), note?, key {name, last4}, next: "reconcile, then get_job(id) or wait_for_job(id); output_urls holds every output"}` · dry_run: `{dry_run: true, model, name, body (the exact body, model first, OUR urls), would_upload [every file], input_seconds?, estimate, key {name, last4} \| null, ready, note: "Nothing was sent."}` · a twin: `{skipped: true, id, generation_id, status, reason}` | unknown / unsupported model; the inputs (every error); a foreign character; `no_key`; the guard (cap, slots, paused); the core's words |

- **Price tiers**: `model_info` always answers every tier; `list_models` only with `tiers: true` (Fable, 2026-10-07 — the
  default list stays light; the agent asks for tiers to compare prices across models).
- **Files**: an upload slot takes one of the user's own files on our storage (`presign_upload` → `public_url`, an
  `output_url` of an earlier job, a `copy_trending_media` url) or a `data:` URI ≤ 3 MB in all; run.ts stores `data:` inputs
  at `generations/{user}/{id}/input_<i>.<ext>` before the row, so `params.run.inputs` only ever holds our URLs. **Audio**
  (a voice track for a lipsync / avatar model) goes through `presign_upload` too since 2026-10-06: `audio/*`, ≤ 50 MB, into
  `uploads/{user}/` only (the wardrobe and a character's refs still take pictures only; `src/lib/mcp/presign.ts`
  `PRESIGN_MAX_AUDIO_BYTES` — the app's `/api/upload/presign` route is unchanged).
- **Results**: `list_jobs {mode: "model"}` lists the runs; `get_job` / `wait_for_job` / `list_jobs` read a run row as its own
  `kind` (video | image | audio, from `params.run.kind`) with `run {model, name, task, inputs, note, estimate, outputs [{url,
  contentType, bytes, nsfw}]}`; **`output_urls` holds every output**, in order (the settle mirrors each to
  `<r2_prefix>/output_<i>.<ext>`); `prompt` = the run's `prompt` input (else null), `label` = the row's "[kind] name · …",
  `character_id` from `params.run.characterId`; get_job's whole `job` shows `params.run` in the same form (never `run.sent`, the
  body as the provider got it). A running run's `wait_for_job` hint: "a model run takes seconds to minutes; when done,
  output_urls holds every output".
- **The paste-ready example** — the owner: *"make a 5 s video of Elena from this picture with Kling, no sound"* →
  `list_models {kind: "video", query: "kling"}` → `model_info {model: "kwaivgi/kling-v3.0-std/image-to-video"}` (inputs
  `prompt`, `image`*, `duration` 3–15, `resolution` 720P / 1080P-SR / 1440P-SR, `sound` …; tiers "720P · Sound disabled"
  $0.0714 /s …) → the picture: `presign_upload` + PUT (Claude Code) or a URL already on our storage → `run_model {model:
  "kwaivgi/kling-v3.0-std/image-to-video", inputs: {prompt: "she turns to the camera and smiles", image: "<public_url>",
  duration: 5, sound: false}, character_id: "<Elena's id>", note: "Elena teaser", dry_run: true}` → the body, the file,
  "720P · Sound disabled · $0.0714 /s × 5 s ≈ $0.36", the key → the same without `dry_run` → `{id, …}` → `wait_for_job {id}`
  (again while `timed_out`) → `output_urls[0]` = the mp4 on our storage.
- **Known**: a model billed by its input clip is measured twice (here for the guard, again in run.ts — the same rule, so
  the guard is asked for what the row carries).
- Gates: `npm run mcp:models-golden` 104 (offline: fake catalog / validate / run cores and key reads at registerModels' deps;
  read.ts and atlas.ts for real on a fake DB that reads the selects' JSON paths): the pure views, tools/list (exactly the three,
  every field described, annotations, no provider name anywhere in it), list_models (default without tiers, `tiers: true`, all,
  each kind, vertical, query, `prices_as_of`, the long-list rule), model_info (hidden fields omitted, tiers, example placeholders, readme scrubbed, unknown,
  unsupported, an unreadable schema), run_model (unknown, bad inputs → no key / guard / write / fetch, unsupported, a foreign
  character, dry_run → nothing written and the key's name only, no key, the guard's two refusals → nothing after, the order slot →
  spend → stamp → start, what the core is handed, the answer, the duplicate rules, the core's refusals, an input-length model
  measured before the estimate), list_jobs / get_job / wait_for_job on run rows, `weekSpendByKey` counts a run row, `rowSpendUsd`
  on a run row completed / failed / running, `presign_upload` with audio (the key, the 50 MB cap, pictures-only scopes, the schema,
  the description), and no answer of the three tools names the provider. The live walks (`design/showcase/mcp-*-walk.mjs`)
  expected 52 tools; 54 since "Sent + notes" below; 69 since "Workflows"; 71 since its RAW update.

## Sent + notes (2026-10-06)
Daniel: "we can have like a 'what got sent' tag so we can track good generations always" — the posting hand-off is
tracked ON the generation (no Review page; parked), next to the designer's "Why" fold (round 4, "Job notes").
`src/lib/mcp/tools/notes.ts` (`registerNotes`, wired in `server.ts`) adds 2 tools → **54 in all**. Slice:
`opus5-changes/2026-10-07-models/g-sent-notes/` (NOTES.md + patch). No migration: both live in `generations.params`
(the shapes: `src/lib/jobNotes.ts`); the writes are the session routes' cores (`src/lib/jobNotesServer.ts` `markSent` —
`POST /api/history/sent`; `setJobNote` — `POST /api/history/note`): read-then-write of the row's params with only the one
key changed, user-scoped, conditional on the status read. Free edits: no cap, no slot, not stopped by the Agent switch.
- **`params.sent`** = `{at, by: "agent" | "user", name}` — the token's name for the agent; the account's display name
  (`profiles.username`, else the email's local part) for the owner in History. Done rows only; the first mark stands;
  unmark = the key removed. History: the "↗ sent" chip on the tile (its title "sent · agent · mac · 26 Sep 18:52"), the
  **Sent** pill (All · Images · Video · Sent · Failed), the side panel's "Mark sent" / "Unmark".
- **`params.note`** = why it was made, ≤ 2,000 characters: `note` on `generate_video`, `upscale_video`,
  `generate_carousel` (every slide) and `run_model` (also `run.note`, as before) rides beside the guard's stamp in
  `extraParams`; `set_job_note` writes it later (+ `params.noteBy {by, name, at}`; a run's `run.note` kept in step).
  A job still in flight is refused: its settle rewrites params from the copy it read, so the note could be lost.
- **Reads**: `get_job` / `list_jobs` / `wait_for_job` answer `sent` (`{at, by, name}` | null) and `notes`
  (`{note, by, name, pairs [{label: Notes | Extra instruction | Outfit | Pose, value}]}` | null — the Wan job's notes /
  extra instruction / outfit name, a carousel slide's pose sentence; a run's prompt is not repeated). `list_jobs` takes
  `sent?: boolean` (`params->sent->>at` not null / null).

| tool | input | answer | refusals |
|---|---|---|---|
| `mark_sent` | `generation_ids` (1–50 UUIDs), `sent?` (default true; false = unmark) | `{sent, updated [ids], unchanged [ids — already as asked], skipped [{id, status queued / running / failed}], mark? {at, by "agent", name}, line}` | any id not a job of this account → the whole call refused, nothing written ("Nothing was marked: 1 id is not a job in this account (…)") |
| `set_job_note` | `generation_id`, `note` (≤ 2,000; "" removes it) | `{id, note (null when removed), line}` | a job queued or running ("Not saved: This job is still running: …could be lost…"); not a job of this account |

- **The paste-ready example** — the owner: *"the c-014 redo for Elena went to Adam — mark it sent, and note why we made
  it"* → `list_jobs {character_id: "<Elena's id>", status: "done", limit: 5}` → `mark_sent {generation_ids: ["<the id>"]}`
  → `{updated: ["…"], line: "Marked 1 job sent."}` → `set_job_note {generation_id: "<the id>", note: "Adam: redo c-014 with
  the gym top, keep her hands"}`. Next time at the start: `generate_video {…, note: "Adam: redo c-014 with the gym top"}`.
  What went out this week: `list_jobs {sent: true, since: "2026-10-05T00:00:00Z"}`.
- Gates: `npm run mcp:notes-golden` 48 (offline: the pure shapes, tools/list through `buildServer` — 54 (69 since "Workflows", 71 since RAW), both tools and the
  four `note` inputs described, no provider name in the whole list —, mark_sent / set_job_note on a fake DB that applies
  the status condition, jobView / list_jobs); `npm run history:ui-golden` 32 (the seg, the filter, the chip, the panel,
  the Why fold); the act / carousel / models goldens check `note` reaching `extraParams`.

## Workflows (2026-10-07)
Daniel: "agents through the MCP can access them and build them … our current setups can just be turned into workflows …
save them and reuse them"; "Bulk just becomes running that specific workflow multiple times with different inputs". The
contract is `docs/WORKFLOWS.md` (`src/lib/workflows/types.ts`: a workflow = a graph written as a list of steps; a run is
advanced on the server, settle-driven — nothing has to stay open). `src/lib/mcp/tools/workflows.ts` (`registerWorkflows`,
wired in `server.ts`) adds 15 tools → **69 in all**; RAW (the same day) adds `delete_workflow` + `restore_workflow` → **71
in all**. Slices: `opus5-changes/2026-10-07-workflows/ed/` and `…/s5/` (NOTES.md + patch).
Same cores as the routes — the store (`createRun`, `getRun`, `listRuns`, `getSteps`, `listChildren`, `runView`,
`saveWorkflow`, `getWorkflow`, `listWorkflows`, `resolveWorkflowRef`, the presets), the runner (`advanceRun`), the tick
(`advanceDueRuns`), `cancelRun` / `continueRun`, `validateDefinition`, `estimateRun`, `presetValuesFor`,
`exportWorkflow` / `importWorkflow`, the node registry, the system workflows and the system library (`hiddenSystemSlugs`,
`hideSystemWorkflow`, `restoreSystemWorkflow`, `archiveWorkflow`) — injectable at `registerWorkflows`' deps (`WorkflowsDeps`,
typed from those modules) and each imported on first use.
- **RAW — one call, one node (2026-10-07; `docs/WORKFLOWS_RAW.md`).** Daniel: "the point of this is to be able to see the
  exact prompt that goes into every LLM"; "that also gives the agent agency … the agent can also change the script — we can
  build workflows from scratch". What the agent reads and writes is exactly what a person sees:
  - **An `llm` step's fields ARE the request**: `model` (an LLM id; default `google/gemini-3.8-flash`), `system`, `user`
    (text with `{{blanks}}` filled from the step's own fields or `vars`) and its files `images` (≤ 10) / `video` (≤ 14 s) /
    `audio` — OR `parts` (the message as an ordered list of `{"text"}` / `{"file", "kind"?, "image"?}`, usually built by a
    script), `temperature` (absent = 0.7), `max_tokens`, `seed`, `reasoning`, `response_format` (the request field as is:
    `{"type": "json_schema", "json_schema": {"name", "strict": true, "schema"}}`), `usdOnRow`. Outputs `text`, `json`,
    `usd`, `model`, `tokens`, `request`, `response`. Gone: `recipe`, `prompt` (→ `user`), `schema` (→ `response_format`),
    `output`. Wire `usd` into a paid step's `analysisUsd`, never `response.usage.cost`.
  - **A `script` step is JavaScript in the open**: `code` = ONE synchronous function `(inputs) => { … return { … } }`, `ports`
    = `{"inputs": [{key, type, label?, optional?}], "outputs": [{key, type, label?}]}`, then one value per declared input.
    It gets only the declared inputs and returns a plain object (a declared output it leaves out → null). The sandbox: no
    async / await / promises, no network, no clock (no `Date` — pass a time in as an input), no timers, no `require` /
    `import`; the globals are only `JSON Math String Number Boolean Array Object RegExp Map Set Symbol parseInt parseFloat
    isNaN isFinite encodeURIComponent decodeURIComponent Error TypeError RangeError`; JSON in and out; 5 s; a 16 MiB result;
    a throw fails the step as `Script: <message> (line N)` — never retried. Its ports are exactly what `ports` declares
    (validate_workflow checks the wiring and compiles the code). `list_workflows {nodes: true}` says all this in the kind's
    description (`SCRIPT_RULES`, pinned to the sandbox's globals).
  - **`get_workflow`** answers the definition WHOLE — every system / user text and every script in full (the system Video's
    is 63 KB, its prompt script 28 KB) — plus `calls` (every llm step: `key`, `title`, `model`, `model_name`, `system`,
    `user` or `parts`, `files?`, `response_format` `{name}` | null, `temperature`, `reasoning`, `max_tokens?`, `seed?`,
    `when?`; a field wired to an earlier step reads `"<from step x>"`, to an input `"<from input x>"`), `scripts` (every
    script step: `key`, `title`, `inputs` / `outputs` (keys), `lines`, `when?`; the code is in `definition`), and `line`.
  - **The steps in words**: an llm step in `steps` carries `model` + `name` ("Who is who · Gemini 3.8 Flash"); `line` = the
    calls in order with consecutive calls on one model folded and the free steps counted ("Who is who · Gemini 3.8 Flash →
    Wan 3.0 + 7 free steps" for the one-call Video, V1 2026-10-14).
  - **The Video's body (V1, 2026-10-14)**: `builtin:video` makes ONE Gemini call; the body is inputs — `sizes` (`use
    sizes` | `picture only`), `bust` / `waist` / `hips` / `butt`, `fitLine` · `naturalButt` · `clingyFabric` · `skinLine` ·
    `handsLine`, plus `instructions` for the analysis. `run_workflow` (and the run route) fill an item — or a single run —
    that gives no body input itself with its character's saved look (`characters.settings.body`; none = picture only);
    the agent leaves them out unless the owner asks for another body (`src/lib/bodyLook.ts` withSavedLooks).
  - **A run shows every call**: `get_run` / `wait_for_run` (and run_workflow / cancel_run / continue_run) lift an llm step's
    `request` (the body as sent: `model`, `messages` with each file as `{type, file, bytes, mime, width?, height?,
    seconds?}` — no data URLs —, `temperature`, `response_format` …) and `response` (`{content, finish_reason, model,
    usage}`) out of its `outputs`; a script step carries `inputs` (what it ran with, less `code` / `ports`) beside its
    `outputs`. A string over 20 000 characters is cut to `… (+N chars)` and the step says so in `cut`. `list_runs` stays a
    summary.
  - **The system library**: the four `builtin:<slug>` are SYSTEM workflows — read-only originals. `save_workflow {id:
    "builtin:video", definition}` saves a COPY of the owner's (`saveWorkflow({ copyOf })`: the system slug when free, else
    `video-2` …; version 1) → `{id, ref, slug, name, version: 1, saved: "copy", copiedFrom: "builtin:video", note: "Saved as a
    copy — Video · Wan 3.0 (yours). Edit the copy (id …) from now on; builtin:video stays as it was.", next}`; edit the copy
    by its id from then on. `delete_workflow {id: "builtin:video", confirm: true}` HIDES it for the owner (a marker row;
    nothing deleted; it still runs by its ref, its presets stay) and `restore_workflow {ref}` shows it again;
    `delete_workflow {id: <one of the owner's>, confirm: true}` ARCHIVES it (its runs stay). `list_workflows` leaves the
    hidden ones out and counts them ("3 system workflows (+ 1 hidden — include_hidden: true lists it, restore_workflow shows
    it again) and 2 of the owner's"); `include_hidden: true` lists them marked `hidden: true`.
- **The provider is never named**: every engine text the agent reads (node titles, field descriptions and option labels,
  estimate texts, validation errors, the cores' refusals, run and step errors) passes `clean` = `read.ts noProvider` + the LLM
  provider's and the GPU host's names; the agent's own definitions and values are echoed as given (a `data:` URI shortened).
  System workflows are addressed as **`builtin:video` · `builtin:image` · `builtin:upscale` · `builtin:carousel`**, the owner's by
  id (or slug). A definition is echoed exactly as stored — the engine's JSON, no display annotations — so get_workflow →
  edit → save_workflow round-trips.
- **Order of `run_workflow`** (act.ts's rule, nothing written or spent before the guard): one of `id` / `slug` /
  `definition` / `preset_id` (two → refused) → the preset (`getPreset`) → the workflow (`resolveWorkflowRef`; a definition
  given or a saved one / a system workflow, **validated either way** with its sub-workflows read ahead — the run snapshots the
  EXPANDED definition; invalid → `WORKFLOW_WORDS.notValid(n)` + every problem with its path) → the character
  (`ownsCharacter`) → the values: the preset's, then `inputs` over them, through `presetValuesFor(def, values, { mode:
  "run" })` (unknown keys, a required input without a value, a select out of its options → "Not run — fix these:\n- values.x:
  …"; a batch: per item, the path `items[i] …`) → `stop_after` a step of the expanded definition → `estimateRun` → **`dry_run`
  answers here** (the values as they would run, the order, the steps, the estimate; nothing written) → the duplicate claim
  `claimIds(["workflow", user, ref (builtin:<slug> · the id · def:<sha256 of the definition>), sha256(canonical JSON of
  {inputs, items})])` read back through `getRun` (a live / finished run → `{skipped: true, id, status}`; a failed or
  cancelled one → a fresh id; `allow_repeat` skips the claim) → `assertSlot()` + `assertCanSpend(estimate.usd, "workflow
  run")` → `createRun` (the claim id; `params {via: stamp().via, note, source: "mcp"}`; a 23505 on the id → skipped) →
  `advanceRun` for `min(40 s, deadline − now − 5 s)` (under 2 s: none — the tick starts it) → `{id, status, steps, estimate,
  next: "wait_for_run starts the paid steps and waits (≤ 50 s); a step that is still running is picked up by the server every
  minute"}`. `run_preset` is the same with the preset.
- **Where a paid step starts**: the runner starts a paid step only with ≥ `paidStartMinLeftMs` (45 s) of budget — a MODEL step with files to send needs more: 45 s + 10 s per file, up to 110 s (`nodes/model.ts`, 2026-10-07 — a Wan step with the clip and its pictures is started by the minute tick or the run route, not by `wait_for_run`'s window; the agent keeps waiting, the step starts within a minute) — so
  run_workflow's 40 s advance never does — `wait_for_run`'s FIRST advance gets the whole window (`timeout_seconds × 1000 − 2 s`,
  capped by the request's deadline − 5 s; the default timeout is 50 s → 48 s) through `advanceDueRuns {userId, runId}`, so the
  paid step starts there; its later passes are short (≤ 10 s) between 3 s re-reads. With less than 47 s (or without a
  wait_for_run at all) the minute tick or a settle starts it. `get_run` keeps its 10 s nudge.
- **The cap** (`guard.ts`): `readSpendRows` adds a second, best-effort read — `workflow_steps.usd` of this user's steps with
  `via_token` = the token, created since 00:00 UTC, `generation_id` null, `usd > 0` (an `llm` step's call on the app's key; a
  paid step keeps 0 there — its generations row, stamped like any other, carries the money), a head count first and the rows
  only when there are some, read as rows holding only `analysisUsd` so `SpendRow` / `rowSpendUsd` / `sumSpend` are unchanged
  and the connector box's per-token figure (Costs) includes them. A failed read there (the table before phase-ao) counts 0 and is logged
  once — the generations read still fails closed. `countInFlight` is unchanged: a run (a batch parent too) is not a job; the
  generations rows its paid steps make are. `continue_run` asks the guard again for what is left of the estimate.

| tool | input | answer | refusals |
|---|---|---|---|
| `list_workflows` (read-only, free) | `nodes?`, `model?`, `worker?`, `include_hidden?` | `builtins [{ref "builtin:<slug>", name, description, version, system: true, read_only, hidden? (only with include_hidden), inputs [keys], steps [{key, kind, title?, model? + name? (an llm step: "Who is who · Gemini 3.8 Flash"), paid}], line}]` (the hidden ones left out unless `include_hidden`), `workflows [{ref = id, id, slug, …, created_by, updated_at, steps, line}]` (live ones), `count`, `hidden` (how many system workflows the owner hid), `nodes? [{kind, title, description, paid, fields [model_info's field shape], outputs [{key, type}], adaptive?, ports?}]` (the adaptive kinds — llm, model, gpu — flagged `adaptive: true` with the sentence "pass model=<id> / worker=<id> for its exact ports"; their fields here are the kind's base; `script` adaptive too with "Its ports are the ones its \`ports\` field declares — validate the step for its exact ports." and its rules in the description; `llm`'s description names `request` / `response`), `note` ("4 system workflows (1 hidden) and 2 of the owner's. …"). **With `nodes: true` + `model` (an LLM id or a catalog model id) or `worker` (slice AD, 2026-10-08):** `nodes` = the adaptive kinds that take that selector, each `{kind, title, paid, adaptive, model {id, name, vendor?} \| null, inputs [the field shape + label / advanced; hidden left out], outputs, problems? (the id is not one of this kind's — listed last), note?}` — an llm has `images` / `video` / `audio` / `schema` only when its model reads / answers them; a model step's inputs are the model's own schema fields, its outputs by kind (video · videos · poster · urls · url · usd · generationId; image · images …; audio · audios …) | — |
| `get_workflow` (read-only, free) | `id` \| `slug` | `{ref, id, slug, name, version, system?, read_only, hidden?, definition (as stored, WHOLE), calls [{key, title, kind, model, model_name, system, user \| parts, files?, response_format {name} \| "<from step x>" \| null, temperature, reasoning, max_tokens?, seed?, map?, when?}], scripts [{key, title, inputs [keys], outputs [keys], lines, when?}], line, form [{key, type, label?, required, default?, options?, item?, min? / max? / step?, maxLength?, maxSeconds?, minItems? / maxItems?, roles?, how, description}], steps, outputs, estimate (the defaults) \| null, note}` — a system one's note: "A system workflow — your first edit saves a copy of your own. save_workflow {id: "builtin:video", definition} saves it (your edit) as a copy of the owner's." | none / both given; unknown (`WORKFLOW_WORDS.noSuchWorkflow`) |
| `validate_workflow` (read-only, free) | `definition`, `sample_inputs?` | `{valid: true, order, steps, estimate, notes?}` · `{valid: false, errors [{path, message}], notes?, note}` — an answer, not a refusal. Every validation of the tools (validate / save / get / run) checks an adaptive step against its model's EXACT ports (slice AD: "Claude Sonnet 5.5 does not take \`audio\` …", "\`<model>\` has no field \`foo\` …"); `notes` = what could not be judged exactly (a model written as a reference, a schema unreadable right now) | — |
| `save_workflow` | `definition`, `id?` (one of the owner's → a new version; a system id `builtin:<slug>` → a COPY of the owner's) | `{id, ref, slug, name, version, saved: "new workflow" \| "new version", next}` · a copy: `{id, ref, slug ("video", then "video-2" …), name, version: 1, saved: "copy", copiedFrom: "builtin:<slug>", note: SYSTEM_WORDS.copied(name) + "Edit the copy (id …) from now on; builtin:<slug> stays as it was.", next}` | an unknown system id (`noSuchWorkflow`); invalid ("Not saved — N problems:" + paths); unknown id; a taken slug (the store's 409 words) |
| `delete_workflow` (destructive, idempotent) | `id` (a system ref, or the id / slug of one of the owner's), `confirm?` | no confirm: `{ref, name, hidden: false, confirm_needed: true, note: "Nothing was hidden. delete_workflow {id: "builtin:video", confirm: true} hides Video · Wan 3.0 for the owner — nothing is deleted: restore_workflow brings it back, it still runs by its ref and its presets stay."}` (the owner's: `{id, name, archived: false, confirm_needed: true, note}`) · confirm, a system one: `hideSystemWorkflow` → `{ref, name, hidden: true, note: "… is hidden for the owner; restore_workflow {ref: …} brings it back; nothing is deleted."}` · confirm, the owner's: `archiveWorkflow` → `{id, name, archived: true, note}` (its runs stay) | unknown / archived already / another account's (`noSuchWorkflow`) |
| `restore_workflow` (idempotent) | `ref` (`builtin:<slug>`) | `{ref, name, restored, note}` — `restored: false` when it was not hidden | not a system ref ("Only a system workflow (builtin:<slug>) is restored — …"); unknown (`noSuchWorkflow`) |
| `export_workflow` (read-only, free) | `id` \| `slug` | `{file {schema: 1, app, exportedAt, definition}, filename, note}` — no values, no ids | unknown |
| `import_workflow` | `file` (the object or its JSON text) | `{id, ref, slug, name, version, imported: true, next}` — the file's own definition saved (a sub-workflow stays a reference) | not JSON; not ours (`app`, `schema`); invalid (paths inside the file, `definition.steps[2]…`) |
| `run_workflow` | `id` \| `slug` \| `definition` \| `preset_id`, `inputs?`, `items?` (≤ 100; an item may carry `label`, ≤ 120 characters — E1), `concurrency?` (1–8, **default 8** — E1; it was 2), `character_id?`, `note?` (≤ 500), `stop_after?`, `dry_run?`, `allow_repeat?` | `{id, status, workflow {ref, name, version}, steps [{key, kind, title, status, attempt, map_index?, generation_id?, generation_ids?, usd, error, inputs? (script), request? + response? (llm), outputs, cut?, started_at, finished_at}], children? (a batch: how many), counts, estimate {usd, llm_usd, paid_usd, estimated, items, text, steps [{key, kind, usd, paid_by, text}]}, note?, stop_after?, next (the line above), hint}` · dry_run: `{dry_run: true, workflow, inputs, items?, preset_id?, character_id, order, steps, estimate, stop_after?, note: "Nothing was run."}` · a twin: `{skipped: true, id, status, reason, next}` | as the order above; the guard (cap, slots, paused) |
| `get_run` (read-only) | `id` | the run: `{id, status, workflow, preset_id?, parent_run_id? + item_index?, counts, cost {estimated_usd, llm_usd, paid_usd}, inputs, outputs, error, stop_after, steps [… + an llm step's `request` / `response`, a script step's `inputs`, `cut?`], children? [{run_id, id (= run_id), item_index, label, status, inputs (the item's own values), outputs [{generation_id, url, poster_url, status, error}], error, cost, counts}] (E1), a paid step's `references` (E1), note, created_at, started_at, finished_at, hint}` — a live run is first nudged (`advanceDueRuns {userId, runId}` ≤ 10 s) | unknown / another account's run |
| `wait_for_run` (read-only) | `id`, `timeout_seconds?` (≤ 50, default 50) | get_run's answer + `elapsed_seconds`, `timed_out` — the first advance gets the whole window (a waiting paid step starts in it), then ≤ 10 s nudges + a re-read every 3 s until done / failed / cancelled / **paused** | as get_run |
| `list_runs` (read-only, free) | `status?`, `limit?` (≤ 100) | `{runs [{id, status, workflow, items?, preset_id?, counts, cost, error, note, created_at, finished_at}], count}` — a batch once (its children in get_run) | — |
| `cancel_run` | `id`, `confirm?` (required to cancel: `confirm: true` — the field's description says so) | no confirm: `{cancelled: false, confirm_needed: true, in_flight {running_steps, sent_jobs, not_started_steps, running_items?, queued_items?}, spent_usd, estimated_usd, saves_up_to_usd, note}` — nothing cancelled · confirm: get_run's answer + `{cancelled: true, sent, line: WORKFLOW_WORDS.cancelled(sent)}` · a finished run: `{cancelled: false, note: "Nothing to cancel …"}` | unknown; cancelRun's words |
| `continue_run` | `id` | get_run's answer + `{continued: true, next}` (`continueRun` with ≤ 40 s, source mcp) | not paused; the guard (what is left of the estimate); continueRun's words |
| `save_preset` | `workflow` (`builtin:<slug>` or one of the owner's), `name`, `values`, `character_id?` | the preset `{id, name, workflow, values (as checked — only the ones given: a default stays the workflow's), character_id, updated_at, next}` | unknown workflow; the values (unknown keys, the picture rule — preset mode: partial is fine); a foreign character |
| `list_presets` (read-only, free) | `workflow?` | `{presets [{id, name, workflow, values, character_id, updated_at}], count}` | unknown workflow |
| `run_preset` | `id`, `overrides?`, `items?`, `note?`, `dry_run?`, `allow_repeat?` | as run_workflow | as run_workflow; unknown preset |

- **The paste-ready example** — the owner: *"same as yesterday for Elena, on these three trending clips, 480p"* →
  `list_presets {workflow: "builtin:video"}` → `run_preset {id: "<Elena's preset>", items: [{clip: "<url 1>"}, {clip: "<url
  2>"}, {clip: "<url 3>"}], dry_run: true}` → the values per item, "≈ $1.11" → the same without `dry_run` → `{id, status:
  "running", next: "wait_for_run starts the paid steps …"}` → `wait_for_run {id}` (the videos start in it; again while `timed_out`) → `children` done; each video step's
  `generation_id` → `get_job` → `output_urls[0]`. A new one: `get_workflow {id: "builtin:video"}` → change the steps (`list_workflows
  {nodes: true}` lists the step kinds) → `validate_workflow` → `save_workflow` → `run_workflow {id, inputs, stop_after:
  "prompt", dry_run: true}` → run → `get_run` (read the prompt, and each LLM step's `request` / `response`) → `continue_run`.
  Changing a system workflow's prompt engineering: `get_workflow {id: "builtin:video"}` → `calls[0].system` is the who-is-who
  system text, `scripts` names the logic → edit the definition (a step's `system`, a script's `code`) → `validate_workflow`
  → `save_workflow {id: "builtin:video", definition}` (the copy, `copiedFrom`) → run the copy by its id.
- **E1 (2026-10-12, Hairline — `opus5-changes/2026-10-12-hairline/e1/`; the agent's pain list, docs/HAIRLINE_2026-10.md
  §5.5)**: a batch runs **8 items at once** unless `concurrency` says otherwise (`WORKFLOW_LIMITS.defaultConcurrency`; the
  max stays 8; the field's description says both). `items[i].label` (not an input of the workflow) names the item: kept
  on its child run as `params.label` (the runs table has no label column — no schema change) with `params.itemKeys` (the
  keys the item gave). `get_run`'s `children` map every item to its source and outputs: `{run_id, item_index, label,
  status, inputs (the item's own values — before E1's itemKeys: the ones that differ from the shared inputs), outputs
  [{generation_id, url, poster_url (a video's still), status (queued · running · done · failed · gone), error}]}`
  (store.ts `readChildLinks` + `readJobBriefs`; a read that fails leaves the outputs out, the run still answers). A paid
  step in `get_run` and every job in `get_job` / `list_jobs` carry **`references`** — the character pictures it was sent
  with (`params.references`: `face` / `body` / `expressions` `{assetId, url}`, `outfit {id, name, url}`, `props [{url,
  label}]`; written by the runner for a workflow's paid step from its `character` step, and by `generate_video` from
  `buildWanJob`) — null on an older row. `list_jobs` takes **`id_prefix`** (4–36 characters of the id, hex, dashes
  allowed: a uuid range, so the primary key serves it) and **`cursor`** (the previous answer's `next_cursor` = its last
  job's `created_at`, exclusive — a full page answers it): any job can be reached past 100. `cancel_run` without
  `confirm: true` answers the exact call: *Nothing was cancelled — pass confirm: true to cancel it: cancel_run {"id":
  "<id>", "confirm": true}.* The engine side (the deferral, the one transient retry) is docs/WORKFLOWS.md "As built — E1".
- **Known**: the GPU worker node's kind is `gpu` (renamed from the host's name across the contract, 2026-10-07) — kinds and
  definitions are the workflow's logic and are echoed as written; `clean` stays the net for the engine's words.
- Gates: `npm run mcp:workflows-golden` 164 (E1: + section L — the concurrency / confirm words, item labels, the children
  map, a paid step's references, a jobs read that fails, cancel_run's sentence) — 155 (RAW, 2026-10-07: + the section R on the REAL system workflows and registry —
  the script / llm kinds in the listing, `calls` / `scripts` / `line` on the four, a run's request / response / inputs, a long
  string cut, `list_workflows {include_hidden}`, `delete_workflow` / `restore_workflow`, the copy; tools/list names neither the old
  read-only word nor the old switch) — first 116 (offline: every engine piece a fake at `registerWorkflows`' deps over an in-memory
  state, the guard a fake that logs, a real SDK Client ↔ McpServer; the pure views, tools/list (exactly the 15, every field
  described, the annotations and limits, no provider name), list / get (round-trips strict) / export / validate (paths, a
  sub-workflow) / save / import, run_workflow's refusals, dry_run writes nothing, THE ORDER, what createRun is handed, the
  40 s budget, the guard's refusals → nothing created, the claim (repeat, failed / cancelled, key order, allow_repeat, a
  create race), a batch, a preset, a definition run as is, get_run's nudge, wait_for_run (done, timeout, paused; a waiting PAID step started by its first advance — the fake
  runner records ≥ 45 000 ms — then short ones; 30 s → 28 000, the step waits; the deadline caps it), list_runs,
  cancel_run with and without confirm, continue_run under the guard, the presets, the guard's second sum on the real
  `createGuard` over a fake DB, and no answer names a provider).

## References per use, done marks, batch copy (Hairline E2, 2026-10-12)
Elena needs one expression sheet for pictures and another for videos; "already made for Elena" lived in a hand-kept
done.json; a profile's copy ran for minutes with nothing to show. Slice: `opus5-changes/2026-10-12-hairline/e2/`.
Migrations (applied 2026-10-12): `phase-ar-asset-for-use.sql`, `phase-as-source-marks.sql`, `phase-at-copy-jobs.sql`.
- **A picture per use** — every character picture has **`for_use`** (`any` default · `video` · `image` · a model id: a
  `list_models` id or its family on a "/" boundary, e.g. `alibaba/wan-3.0-prime`, or the GPU worker `qwen21-bfs`) and a
  **`label`** (a short name, ≤ 80, one line). `character_asset_add` / `character_asset_update` take both (a model tag is
  checked against the catalog; "" / null = `any` / no label); `list_characters` shows both on every asset.
- **The rule** (`pickAsset`, `src/lib/characters.ts`, one function for the MCP's Wan job and the workflow `character`
  node): *for each role a job uses the picture whose for_use is the consuming model (an id or its family), else the one
  tagged with the model's kind (video / image), else the ★ default — a ref_assets pick always wins.* Under the ★ the order
  is: the ★ when it is untagged, else the first untagged picture, else the ★ whatever its tag (a tag never takes a
  picture out of a job). With every picture `any` it is the old ★ rule. The consumer: `generate_video` /
  `write_video_prompt` = the Wan model; a workflow's `character` step = the first paid step downstream of it in its run's
  definition (a `model` step's model id + the catalog's kind; a `gpu` step's worker, kind image) — none found = the ★.
- **`references` say which picture won and why** — each of face / body / expressions is `{assetId, url, for_use, rule}`,
  `rule` ∈ `picked` · `model` · `kind` · `default` (`generate_video`'s rows now; a workflow's paid rows once the runner
  carries the two fields — E5).
- **Done marks for any source** — `mark_done {source, character_id, run_id?}` / `unmark_done {source, character_id}`.
  `source` = `{trending_id}` (a feed or library item) or `{handle?, network, post_id}` (a reel you scraped yourself; a
  local file: network `"local"`). One row in `source_marks` per (source, character); the same post is ONE source however it
  is named (`profile:instagram:CODE`, `{network: instagram, post_id: CODE}` and a trend whose original_url is that reel
  all key `post:instagram:CODE`). A feed item also gets the character's agency name added to its `models_done`
  (`characters.agency_names` once phase-aq lands — an empty list = no mirror; before it the character's name; the
  agency's spelling kept) — the agency's answer in `agency {result: ok · unchanged · unsupported · refused · skipped}`,
  never a failure. **`done_for`** [character ids] on every item of `list_trending`, `list_profile_library`,
  `get_trending_item` = our marks ∪ the characters whose agency name is in `models_done`.
- **Batch copy** — `copy_trending_media {items: [{id, media?}] (1–50)}` answers at once `{job_id, status, total}`; the
  copies run in the background (the same copy: originals byte for byte, a file already copied reused), 3 items at a time,
  under a lease on the `copy_jobs` row; **`get_copy_job {id}`** → `{status queued · running · done, total, copied, failed,
  left, files, items [{index, id, status waiting · copied · failed, files | error}]}`; a batch nobody is advancing is
  resumed by `get_copy_job` and by the minute tick's net (`advanceDueCopyJobs`, called from the tick — E5). `{id, media}`
  stays synchronous as before. No follow / unfollow tool: the agency manages its followed profiles (Daniel, 2026-10-12).
- Gates: `npm run references:golden` (the picker's 8 cases, the consumer, the job's references, the node in an Image /
  Video run), `mcp:read-golden` (+ E2: done_for, the marks, the agency mirror, the batch and its resume), `mcp:manage-golden`
  (+ for_use / label), `mcp:notes-golden` (74 tools).

## Reviews (Hairline A1, 2026-10-12 — docs/REVIEWS.md)
The agent's "show me / let me pick / queue" loop as app-rendered reviews instead of hand-made HTML pages.
`src/lib/mcp/tools/reviews.ts` (`registerReviews`, wired in `server.ts`) adds 4 tools → **78 in all** (74 + 4):
- **`present_review {kind: sources | plan | results | compare | custom, title, character_id?, workflow_id? (a plan: required —
  its Queue runs it), model?, settings? {fields, estimate_usd?, budget_cap_usd?}, items (1–200, one shape per kind), note?}`**
  → `{review_id, number, url: "/reviews/<id>", status: "waiting"}` (R2, 2026-10-17; the old `/agent/reviews/<id>` redirects).
  Every shape is checked first (every problem listed, nothing saved). The review shows at `/reviews` (the board's "Waiting
  for you"; the count on History's tab).
- **`get_review {review_id, wait_seconds? ≤ 45}`** → the marks: status, counts, per item the effective decision (a plan: the
  outfit it goes with now, keep_own_clothes, the note; results: yes / no / failed per output — once sent, an unmarked one is
  a no), settings_changes, run_ids, `next`. The wait polls the row (2 s) until the owner acts (marked / queued).
- **`list_reviews {status?, kind?, limit ≤ 50, cursor?}`** · **`close_review {review_id, done | cancelled, run_ids?}`**.
- A plan is never queued by a tool: the OWNER presses Queue in the app (one run of the approved items, D16); the run's settle
  makes the plan done and the app presents a Results review for it (`created_by: "app"`).
- Free, no guard, not stopped by the Agent switch. Gates: `npm run mcp:reviews-golden` (20), `reviews:golden` (69),
  `reviews:ui-golden` (was `agent:ui-golden`; R2: 65); the walks `design/showcase/hairline-a1-walk.mjs`, `hairline-r2-walk.mjs`.

## Money guards, pre-flight, export, the Library, the agency names (Hairline E3 + E4, 2026-10-12)
Slice: `opus5-changes/2026-10-12-hairline/e3/` (NOTES.md + PATCH.diff). The engine's side of docs/HAIRLINE_2026-10.md §5.5
items (10)–(14) and the plan's E3 + E4 rows.

### The atomic guard (`supabase/phase-aw-spend-guard.sql`, applied 2026-10-12)
The old guard read today's spend and the jobs in flight, then let the tool act: two calls racing could both pass at
max − 1 slots or just under the cap (the known gap of 2026-10-02 — **closed**). Now:
- **`claim_spend(p_user, p_token, p_usd, p_in_flight_delta) → jsonb`** takes a transaction-scoped advisory lock per USER
  (the in-flight limit counts the whole account), locks the token row `for update`, recounts after the wait — spent today =
  the token's generations rows (`guard_row_usd` = `rowSpendUsd`, ported; `scripts/guard-golden.mts` pins the prices) + its
  workflow steps' own `usd` + its OPEN claims; in flight = the account's pending / processing rows of the last 24 h (one
  carousel = one job) + the open claims' jobs — and refuses `no_token` · `paused` · `in_flight` · `cap`, or inserts a claim.
  It answers `{ok, reason, claim_id?, cap_usd, spent_usd, cap_left_usd, in_flight, max_in_flight}`.
- **A claim is open** until a generations row or a workflow run carries it (`params.via.claim` — `stamp()` puts the last
  claim there, so the row the tool writes next takes the money over), until `release_spend(p_user, p_claim)` closes it, or
  6 min after it was made (a request is ≤ 300 s; a dead request's claim stops counting by itself).
- **The tools**: `assertSlot()` keeps its early read (the same words, at once) and marks that the next claim takes a slot;
  `assertCanSpend(est, what)` makes the claim — the slot and the money decided together. The paid tools (act, carousel,
  models) run through `releasing(guard, answer)`: every claim of the call is closed when it ends (its rows count from then
  on; a call that stopped before writing frees its slot at once). `run_carousel_batch` closes each photo's claim after its
  submit. `run_workflow` / `continue_run` claim through the same interface (the run row covers `run_workflow`'s claim;
  `continue_run`'s is closed by the 6-minute rule — Known gaps).
- **The engine's paid starts** (`src/lib/models/run.ts` startModelRun, `src/lib/workflows/runpodStart.ts`): a workflow step
  of a run a token made (`extraParams.workflow` + `extraParams.via.token`) claims one job slot + its estimate when it
  STARTS — a batch of 8 under `max_in_flight` 2 now starts 2 at a time. No slot → 429, the model / gpu node answers
  `deferred` (the step waits, the run stays due — nothing written); the cap or the switch → 402, the step fails in the
  guard's words. A run the app made (no token), the MCP's own `run_model` (its tool already claimed) and a token revoked
  since the run began (a rotate) claim nothing. The row carries the claim; it is closed after the insert.
- **Words** are the old sentences, verbatim (`claimRefusal` → `slotRefusal` / `spendRefusal` / the switched-off line).
  Before the migration (the function missing, PGRST202) the best-effort check runs, logged once; any other database error
  refuses (*The budget could not be checked (…), so nothing was sent.*).
- **Not changed**: `budget()` / `get_budget` / the Agent page's figures read the rows (no open claims) as before.

### Picture pre-flight (`src/lib/picturePreflight.ts`)
A picture under 240 px on a side or not JPEG / PNG / WebP is refused BEFORE anything is paid, read from the file's own
header (one Range read ≤ 2 MB of our storage; never trusted from the caller, never converted or upscaled):
- `validate_workflow` (validation rule 13, `src/lib/workflows/validate.ts`): with `sample_inputs`, every picture a PAID step
  would be sent (its image upload fields, from the inputs / literals) — an error on that step's field, e.g.
  `steps[0].with.images`: *This picture is 200 × 200 px; a picture must be at least 240 × 240 px. It is never upscaled for
  you — use a larger one. (tiny.jpg)*; a file that could not be read is a note. A free step (an llm reading a picture) is
  not pre-flighted.
- `save_to_wardrobe` and `character_asset_add` (the Library / character-asset path; `checkLibraryPicture` in
  `src/lib/wardrobeServer.ts`): refused with the sentence, nothing written; the size read is stored on the row
  (width / height). The app's own upload routes (`/api/wardrobe`, `/api/characters/assets`) can call the same check — not
  wired in this slice (route files outside it).

### Export with naming — `export_zip {ids, pattern?}` (`src/lib/mcp/tools/export.ts`)
DL1 (2026-10-27): `sourceNameOf` / `exportEntries` moved to `src/lib/exportEntries.ts` (re-exported from export.ts; each entry also carries its 1-based `output` now, the tool's answers are unchanged). The session route `POST /api/export/zip` (the set bars' Download) reads the same rules and the same `zipToStorage`.

- `ids` (1–100): job ids (get_job / list_jobs), carousel slides, a whole carousel (its `carousel_id` = every done slide in
  slide order), or one output of a job (`"<id>#2"`). Not the owner's → the whole call refused, nothing written; a job not
  done is skipped and listed (`skipped [{id, why}]`).
- `pattern` (default `{n}_{source}_{tag}`): `{n}` the number in the zip (zero-padded) · `{id}` the job's first 8 ·
  `{source}` the file it was made from (the clip, the photo, the canvas) · `{tag}` a slide's `<style>_<n>`, else the
  character's name, else the kind · `{character}` · `{kind}` · `{date}`; it must hold `{n}` or `{id}`; an empty word drops
  out with its separator (`01_elena.mp4`); a repeat gets `-2`. The naming is `src/lib/zip.ts exportNames` (pure — History's
  Download all can take it; History still names by output id today).
- The files are the ORIGINALS, zipped byte for byte on the server (`src/lib/zipServer.ts`: STORE, streamed straight into one
  object `exports/<user>/<stamp>-<n>files.zip` on our storage — nothing whole in memory); the answer is `{url, files [{name,
  job, url}], count, bytes, pattern, skipped?, unreadable?}`. **At most 50 files** (History's cap): past it the first 50 go
  in with `note` *A zip holds 50 files at most — this one has the first 50 of N; export the rest in another zip.*, `left`
  and `rest` (the ids). Free (our storage only); not stopped by the switch.

### Carousels (E3)
- `list_carousels` and `get_carousel_batch` (per photo) carry **`slide_urls [{idx, name, url}]`** — the done slides'
  pictures in slide order.
- A slide the content filter declined **twice** (the settle's automatic resend, or a retry, included — declined with
  `retried ≥ 1`) says **"this photo will keep failing"**: `keeps_failing` + `note` on the slide (get_carousel, `can_retry`
  false) and on the carousel / batch photo (the slides' names), and `retry_carousel_slide` refuses it before the key and the
  guard: *Not sent: the content filter declined this slide twice — this photo will keep failing, so it is not sent again
  (nothing was spent). Use another photo (generate_carousel) or another plan.*
- `run_carousel_batch {batch_id, max_photos?}`: `max_photos` defaults to every unsent photo (1–50). **Up to 3** are sent in
  the call as before; **more** answer at once `{job_id (= the batch id), status "sending", sending, left, next}` and are sent
  in the background (next/server `after()`), one at a time, each after its own guard — a full in-flight limit is WAITED for
  (15 s between looks) instead of stopping, while the request's time lasts (≈ 4 min); progress through `get_carousel_batch`,
  the photos still "not sent" after that → call again.

### The catalog (E3; docs/MODELS.md "As built — E3")
`alibaba/wan-2.7/image-edit` ($0.03 / picture) and `alibaba/wan-2.7-pro/image-edit` ($0.075) are curated (69). `model_info`
answers **`refused_billed`** — curated.json's `refusedBilled` when it is known for that model, else **"unknown — check the
ledger"** (both editors: the provider's notes say only "Total cost = price per image × output image count.") — and
**`billing_note`** = the pricing page's own billing explanation when the snapshot holds it.

### The Library after phase-ap (E3)
The kinds are the Library's top folders (outfit → `outfits`, background → `backgrounds`, misc → `props`):
- `save_to_wardrobe {kind, folder}`, `wardrobe_update {folder}`, `wardrobe_move {folder}` (each item under ITS kind's top),
  `wardrobe_rename_folder {kind, from, to}` and `list_wardrobe {folder}` read a folder under the kind's top: "gym" with kind
  outfit = **`outfits/gym`**; a path that already starts with one of the three words is used as given (and a picture saved
  there takes that top folder's kind); "" = the kind's top folder. The three top folders keep their names (a rename of one is
  refused). `label_folder` is untouched — it filters the LABEL's folder word (casual, gym …), not a Library path.
- The agent's writes: a picture `save_to_wardrobe` adds has **`made_by: "agent"`**; a folder the agent puts a picture in (or
  moves one to) that did not exist gets a **`wardrobe_folders` row `made_by: "agent"`** (the tree's sparkle; `new_folder` /
  `new_folders` in the answer). A folder that already exists is never re-marked.
- `list_wardrobe` answers **`paths`** (the whole tree: the pictures' folders ∪ the folder rows), `folders` per kind (the
  same paths), `agent_folders`, and every item's `made_by`.

### The agency names (E4)
- **`list_agency_names`** (read-only, free) = **`GET /api/trending/agency-names`** (session; for the character page's picker):
  the agency's model names from `/api/v1/trending/meta` `models`, in its spelling, sorted, a case repeat once — held 10 min
  per source (`src/lib/trending/agencyNames.ts`). The tool adds which character carries each (`characters.agency_names`;
  `character_id` null = nobody yet) and `not_on_agency_list` (a name a character carries that the agency does not list).
- The webhook takes `profile.updated` and ignores unknown events (docs/TRENDING.md "Profile models — E4").

### Gates (E3 + E4)
`guard:golden` 37 (new) · `export:golden` 23 (new) · `mcp:read-golden` 265 · `mcp:act-golden` 97 · `mcp:manage-golden` 218 ·
`mcp:carousel-golden` 108 · `mcp:models-golden` 109 · `mcp:notes-golden` 48 (pins 80 tools) · `workflows:nodes-golden` 274 —
the counts before / after and why: the slice's NOTES.md.

## The Feed's Trash (AR5, 2026-10-24 — docs/SAVED.md "Trash (AR5)")

Three free primitives in the saved group (`src/lib/mcp/tools/saved.ts`; 89 → **92 tools**), through the same store as the
Feed's Select mode (`src/lib/saved/trash.ts`). Nothing is ever deleted: a job "in Trash" has `generations.trashed_at` set and
a pointer in the owner's Trash folder (Saved › Trash); History, Costs and `list_jobs` keep listing it.

| Tool | Input | Answer | Refused |
|---|---|---|---|
| `list_feed` | `include?: "trash"`, `mode?`, `character_id?`, `limit?` (1–100, 20), `cursor?`, `full?` | `{jobs (get_job's compact view; + trashed_at for a job in Trash), count, next_cursor?}` — no failed / error / cancelled job, nothing in Trash unless `include: "trash"` | `include: "trash"` before phase-bk ("The Trash migration is not applied yet — nothing is in Trash.") |
| `feed_trash` | `ids` (1–200 job ids — a uuid, 4+ hex, an output id) | `{trashed, already, missing}` (already = in Trash before; missing = names none of the owner's jobs) | before phase-bk ("The Trash migration is not applied yet — nothing was moved.") |
| `feed_restore` | `ids` (1–200) | `{restored, already, missing}` (already = not in Trash) | before phase-bk |

## Saved — the owner's own jobs in any folder (SO1, 2026-10-28 — docs/SAVED.md "The rule")

No new tool (still 92). A save may point at one of the owner's jobs (`saved_items.generation_id`): nothing is copied; a job
in Trash is left out of every folder (its save kept; `feed_restore` shows it again).

| Tool | New input | Answer |
|---|---|---|
| `save_items` | `job_ids?` (1–200, as get_job takes them); `ids` now optional — at least one of the two | `{folder, saved, already, missing, created}` — one count over both kinds; `missing` = reel ids the store lacks, then job uuids not the owner's, then job ids that resolve to nothing (as given). A job's save carries the job's own character. |
| `unsave_items` | `job_ids?`; `ids` optional | `{folder, removed}` |
| `move_saved` | `job_ids?`; `ids` optional | `{moved, already, to}` |
| `list_saved` | `type: "output"` (the saved jobs only) | `{folder, recursive, items, outputs, count, output_count, total}` — `outputs` = get_job's compact view + `saves [{folder, note, saved_at}]` |
| `list_saved_folders` | — | `{folders: [{id, path, level, reels, outputs, own}], reels, outputs, folder_count}` |

Neither `ids` nor `job_ids` → refused in words ("Give ids (trending reels), job_ids (your jobs), or both."). Golden:
`mcp:saved-golden` E.

## Saved — a picture of a post by itself (PI1, 2026-10-28 — docs/SAVED.md "The rule")

No new tool (still 92). A save may name ONE PICTURE of a post: in `ids`, **`<post id>#<n>`** — picture n of the post,
**1-based as the lightbox shows it** ("2/7" → `#2`; the column `saved_items.media_index` is 0-based, -1 = the whole post).
It is its own save: beside the whole post's or without it, once per folder; nothing is copied. `#0`, a leading zero or
past `#999` is a schema refusal; a picture the post does not have, or `#n` on a reel (not a post), is `missing` (as
given). The export's `saved: ["<id>#<n>"]` (the set bars' Download) takes the same address.

| Tool | Input | Answer |
|---|---|---|
| `save_items` | `ids` may hold `<id>#<n>` beside bare ids | as before — `already` for the same picture in the same folder; `missing` lists a picture past the post's end |
| `unsave_items` | `<id>#<n>` = that picture's save only (a bare post id never takes its pictures' saves, nor the reverse) | `{folder, removed}` |
| `move_saved` | `<id>#<n>` = that save only | `{moved, already, to}` |
| `list_saved` | — | each item gains `picture` (n, 1-based; null = the whole post / a reel) and `pictures` (the post's count), after `type`; a post and one of its pictures saved apart are two items — `${id}#${picture}` names the picture's save |
| `list_saved_folders` | — | `reels` counts a picture saved by itself as one |

Before phase-bq (`supabase/phase-bq-saved-pictures.sql`) is applied a picture is refused in words — "Saved pictures are
being set up — the migration is not applied yet" — and a whole post saves as before. Golden: `mcp:saved-golden` F.

**Team accounts (TM1, 2026-11-04 — docs/TEAM.md).** A token is a PERSON's (`api_tokens.user_id` — each person connects their
own, from their own connector box — on Settings since ST1); it acts for that person's ACCOUNT: `checkToken` reads the person's `profiles.account_id`
(an owner's = their own id) and the server's `ctx.userId` is the account (every read and write), `ctx.actorId` the person
(`workflow_runs.started_by`, `generations.started_by` on run_model; the `via` stamp names the token, so the person). A
removed member's token is refused as inactive; a member's paid tools meet their daily cap in the guard first (402 words,
"Nothing was sent."); `claim_spend` (phase-by) takes a live member's token against the account. The saved tools sign what
they write (`saved_by`, `created_by`) and mark_done its mark (`marked_by`) with the person; the key WRITES (add_key,
rename_key, activate_key, remove_key) refuse a member's token: "Only the owner manages the account's keys." (list_keys /
key_balance stay). 92 tools, nothing renamed.

## Known gaps (named, accepted 2026-10-02)
- ~~The guard is best-effort: two parallel paid calls can each pass by one job / one estimate.~~ Closed 2026-10-12 (E3, the atomic guard above).
- `continue_run`'s claim (the run row already exists, so nothing covers it) counts for its 6 minutes on top of the paid step it starts — conservative (it fails closed by one job / the run's remaining estimate, for ≤ 6 min).
- A `generate_video` retry that lands in the next 2-minute bucket while the first one is still in its 20–60 s analyze can submit twice (a claims table would fix it).
- The token is in the URL path → visible in Vercel request logs (owner only); rotate/revoke cuts it off.
- No Realtime headlessly: `wait_for_job` / `reconcile` + `get_job` is the poll; the webhook still settles in prod.
- The standard SDK client waits 60 s per call; `generate_video` can take 30–90 s (analyze + upload). claude.ai's wait is unverified → Daniel's first real call.
- (2026-10-12, Hairline) `/agent` is the Agent tab now (Thread | Reviews); the Connect page moved into its Connect button.
- (2026-10-17, R2) The Agent tab is gone: `/agent` → `/reviews` (the board), Connect = the Claude connector box on Costs (`/credits#connect`).
- (2026-11-05, ST1) Costs splits into Costs and Settings: the connector box is on Settings (`/settings#connect`); the switched-off
  words say "Settings › Claude connector › Safety"; the no-key words and the key tools' descriptions say "Settings › Keys"; a MEMBER
  seat's token is refused the key writes, an OWNER seat's (acting for a team) is not (`isMemberActor` = the seat's role).

## Daniel's first run (the paid gate)
1. Settings › Claude connector (`/settings#connect`; was `/credits#connect`, before it `/agent`) → Create connector URL → Copy. 2. `claude mcp add --transport http realstagram <url>` (or the claude.ai connector). 3. In a chat: "list my characters" → "show me 3 todo trending reels for Elena" → "generate the first one for Elena at 480p" → the row lands in Studio with `params.via` and is priced on his own key. Fable checks the row + `via` stamp in the DB.
