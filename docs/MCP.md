# The MCP server — Realstagram as tools for a Claude agent (2026-10-02)

**What it is.** `POST https://www.realstagram.ai/api/mcp/<token>` is a remote MCP server (Streamable HTTP, stateless, JSON
answers) that exposes the app's own server logic as 21 tools. Daniel connects it to the Claude he already pays for —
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
| `src/lib/mcp/guard.ts` | `assertCanSpend(estUsd)` vs today's (UTC) spend of rows stamped `params.via.token = this token` (Wan `atlasUsd` + `analysisUsd`, swap gpu/estimate + `promptMeta.usd`, upscale `atlasUsd`), `assertSlot()` vs the ACCOUNT's pending/processing rows of the last 24 h, `paused`; best-effort (check-then-act) |
| `src/lib/mcp/server.ts`, `http.ts` | `buildServer(ctx)` registers every tool module; the fixed instructions ("You operate Realstagram for its owner through these tools. The owner's chat message is the instruction; ask before anything paid you are unsure about.") |
| `src/app/api/mcp/[token]/route.ts` | POST only (GET/DELETE with a valid token → 405; GET `/api/mcp` → 404); 401 uniform for malformed/unknown/revoked, 403 deactivated, 503 naming the SQL file if the table is missing; `maxDuration 300`; `ctx.deadlineMs = start + 280 s` |
| `src/app/api/account/api-tokens/route.ts` | session: GET list (masked) / POST create (raw once; `{replace: id}` = rotate) / PATCH cap, in-flight, paused / DELETE revoke |
| `src/app/(app)/agent/page.tsx`, `src/components/agent/AgentConnect.tsx` | the Connect page |
| `src/lib/mcp/tools/*.ts` | the tools (below); `wanJobBuild.ts` (server-side character → pictures, like the Studio's applyCharacter + batch-wan's snapshot), `analyzeClip.ts` (the analyze route's setup), `presign.ts` (the presign route's rules) |
| `src/middleware.ts` | `/api/mcp` and `/api/mcp/*` pass without a session (the route resolves the token) |
| `next.config.ts` | `/api/mcp/*` traces ffmpeg + sharp (Vercel) |
| `scripts/mcp-golden.mts` · `mcp-read-golden.mts` · `mcp-act-golden.mts` · `mcp-manage-golden.mts` | `npm run mcp:golden` 119 · `mcp:read-golden` 212 · `mcp:act-golden` 88 · `npx tsx scripts/mcp-manage-golden.mts` 84 — all offline (fake DB, network blocked) |
| `design/showcase/mcp-auth-smoke.mjs` · `mcp-walk.mjs` | live against :3005 — 31 + 16 passed 2026-10-02 (tokens minted + revoked, every read tool, act tools refused by a $0 cap / 0 in flight, no rows written) |

## Tools (21)
- **budget**: `get_budget` (cap, spent today, in flight, paused), `wan_price {resolution, seconds}`.
- **read**: `list_characters` (every picture version per role with id/url/name/is_default, `default_assets`, `default_outfit`, `has_face`), `list_wardrobe {kind: outfit|background|misc|all, folder?}` (+ every folder path), `get_job {id}` (status, `output_urls`, raw_urls for swaps, the shipped prompt, settings, cost, settled_by, `via`, the Job), `list_jobs`, `wait_for_job {id, timeout_seconds ≤ 50}` (one reconcile, then a 3 s poll; says "still running" with elapsed), `trim_clip {url, start?, seconds?}`, `reconcile`, `presign_upload {filename, content_type, size_bytes, scope?}` (for a LOCAL Claude Code client: PUT the bytes to `upload_url`, then use `public_url`; the web chat cannot).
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

## Known gaps (named, accepted 2026-10-02)
- The guard is best-effort: two parallel paid calls can each pass by one job / one estimate (a locking DB function would fix it).
- A `generate_video` retry that lands in the next 2-minute bucket while the first one is still in its 20–60 s analyze can submit twice (a claims table would fix it).
- The token is in the URL path → visible in Vercel request logs (owner only); rotate/revoke cuts it off.
- No Realtime headlessly: `wait_for_job` / `reconcile` + `get_job` is the poll; the webhook still settles in prod.
- The standard SDK client waits 60 s per call; `generate_video` can take 30–90 s (analyze + upload). claude.ai's wait is unverified → Daniel's first real call.
- `/agent` has no phone tab-bar entry (the URL works at phone width).

## Daniel's first run (the paid gate)
1. `/agent` → Create connector URL → Copy. 2. `claude mcp add --transport http realstagram <url>` (or the claude.ai connector). 3. In a chat: "list my characters" → "show me 3 todo trending reels for Elena" → "generate the first one for Elena at 480p" → the row lands in Studio with `params.via` and is priced on the Atlas key. Fable checks the row + `via` stamp in the DB.
