# Realstagram — Project Report / START HERE

**If you're a fresh Fable with no context, read this first.** It's the map: what exists, what's live,
what's in flight, and where the detail lives. `PHASE_*.md` docs are historical specs; this is current.

_Last updated: 2026-09-25 (Characters · Bulk Wan 3.0 mode, then the same day the wardrobe library
(2026-09-25b) and dev mode — images off in production (2026-09-25c) — all in the first section below).
Previous refreshes:
2026-09-24 (the Wan 3.0 / OpenRouter release — the second section) and 2026-08-29 (faceswap-beta
return, SKY pose/prompt controls, two sky-worker fixes, no-default-prompts)._

## 2026-09-25 release — Characters · Bulk Wan 3.0 mode · wardrobe · dev mode
Plan: `~/.claude/plans/joyful-nibbling-kahan.md` was rewritten for this release (§1 data model … §8
slices, Verification = Gate 4, Risks, Not doing; the 2026-09-24 plan at that path is gone), then twice
more the same day — for the wardrobe (2026-09-25b) and for dev mode (2026-09-25c); it now holds the
dev-mode plan only, and the characters / wardrobe contract lives in `docs/CHARACTERS_BULK_WAN.md`
(its "Wardrobe (2026-09-25b)" addendum corrects §1–§8). Two same-day follow-ups have their own
sub-sections at the end of this section: **Wardrobe (2026-09-25b)** and **Dev mode (2026-09-25c)**.
Contract:
`docs/CHARACTERS_BULK_WAN.md` (types, SQL, API shapes, params formats, R2 keys, file ownership, gates).
The agents' file-by-file notes, deviations and gate output (slices G foundation · H Characters UI +
Studio picker · I Bulk Wan server + engine, with its round 2 · J Bulk Wan UI + Board + Costs, with its
follow-ups · K docs): `opus5-changes/2026-09-25-characters-bulk-wan/NOTES.md`. Built in the working tree
on top of `9dc414c` (the last local commit of the 2026-09-24 release, not pushed) and uncommitted:
commit on Daniel's word, push together with the 2026-09-24 commits once `OPENROUTER_API_KEY` is in
Vercel. **Two migrations** (c), applied by Daniel: characters and Bulk Wan need them, nothing else
does. Untouched: `src/lib/wan/templates.ts`, `bodyWords.ts`, `golden/`, the `WanJob` / `WanCharacter`
types and `src/lib/wanSettle.ts` — a character becomes a plain `WanCharacter`, so no prompt changes
(`npm run wan:golden` 6/6).

**(a) Characters — saved people for Wan 3.0.** A name, a gender (woman | man), pictures and defaults;
Studio › Video and Bulk fill a person from one.
- **Tables** (`supabase/phase-ab-characters.sql`): `characters` (`name` 1–80, `gender`, `notes` = the
  default Notes for Gemini, `extra` = the default extra instruction, `settings` jsonb `{resolution?,
  ratio?, describe?}`, and `template_id` — a nullable link to `templates`, **reserved for the later
  LoRA / Krea-images link; nothing reads or writes it**); `character_assets` (`role`, `url`, `name`,
  `width`, `height`, `is_default`, `sort`); `generations.character_id` (nullable, `on delete set
  null`). Reads: select-own RLS. Writes: only the service-role routes, scoped by `user_id`.
- **Roles:** `face` / `body` / `expressions` = the references — the only roles since the wardrobe
  (2026-09-25b moved outfits and backgrounds out of `character_assets` into the account-wide
  `wardrobe_items`; see "Wardrobe (2026-09-25b)" below). One default per role (a partial unique
  index); the first asset of a role becomes its default; a removed default passes to the next by
  sort. A job gets (`characterToWan`, `src/lib/characters.ts`): the default face (required — else
  "`<name>` needs a face picture first."), the default body and expression sheet, the picked outfit
  (else the character's `default_outfit`; "no outfit" = none), and a background only when one is
  picked (backgrounds are opt-in per job).
- **R2:** under `characters/{userId}/{characterId}/` — `refs/{ts}-{uuid8}{ext}` (face, body,
  expressions; new outfits / backgrounds go to `wardrobe/{userId}/…` since 2026-09-25b, and pictures
  uploaded before it keep their old `…/wardrobe/…` / `…/backgrounds/…` URLs) — and the videos made
  with the character: the row's
  `r2_prefix` = `characters/{userId}/{characterId}/videos/{generationId}`, so wanSettle (unchanged)
  mirrors the mp4 to `…/videos/{generationId}/output_0.mp4`. No character → `generations/{userId}/{id}`
  as before. `POST /api/upload/presign` takes an optional `scope` — since 2026-09-25b the union
  `{kind: "refs", characterId}` | `{kind: "wardrobe" | "backgrounds"}`: refs = pictures only (400 "a
  character's files are pictures"), one of the caller's own characters (404 "character not found",
  checked on the service role), the key under `…/{characterId}/refs/`; the two wardrobe kinds: the
  "Wardrobe (2026-09-25b)" sub-section. Without a scope the route is unchanged. `uploadFile(file, {
  scope })` (`src/lib/uploadClient.ts`) passes it through.
- **API** (`src/app/api/characters/route.ts` + `assets/route.ts`; server helpers in
  `src/lib/charactersServer.ts`): `GET /api/characters` → `{characters}` (own, newest first, assets
  grouped by role, each with its `default_outfit` embedded since 2026-09-25b) · `POST {name, gender,
  notes?, extra?, settings?}` · `PATCH {id, …}` (`settings` replaces the stored object;
  `default_outfit_id` since 2026-09-25b) · `DELETE {id}`; `POST /api/characters/assets {characterId, role, url,
  name?, width?, height?, makeDefault?}` (the url must be ours AND under
  `…/characters/{userId}/{characterId}/`) · `PATCH {id, isDefault?: true, sort?}` · `DELETE {id}`.
  Answers: 401 · 404 `character not found` / `asset not found` (a stranger's id and a malformed one
  look the same) · 400 with a plain message · 500 `run supabase/phase-ab-characters.sql` while the
  tables are missing.
- **Pages** (rail item "Characters", after Board): `/characters` (`CharactersNext.tsx`) — a tile per
  character (default face, name, "`{gender}` · n videos" since 2026-09-25b), "Wardrobe" / "Backgrounds"
  buttons (2026-09-25b) and "New character" (name + gender → created and opened). `/characters/[id]`
  (`CharacterPage.tsx`) — the inspector is the character: name (saved on blur / Enter) and gender;
  **References** (three `WanSlot`s: face, body, expression sheet; an upload becomes the role's default;
  several per role are listed under the slot with ★ default / × remove); **Default outfit** (one
  wardrobe pick row — it replaced the per-character Wardrobe and Backgrounds grids on 2026-09-25b);
  **Defaults** (notes, extra, resolution, ratio, describe — a Save button, tag "not saved");
  "Delete character…" (confirm dialog). The main column is **Videos**: the user's `generations` with
  this `character_id` (user client, RLS), newest first, ≤ 200; each tile shows its label and "≈ $x on
  your Atlas key" and opens `/?reuse=<id>`; header "n videos · ≈ $Σ on your Atlas key" (Σ over completed
  rows); read again every 15 s while a row is in flight. A file goes to R2 first (the character's
  scope), then the asset is recorded and the list is read again, so the defaults shown are the server's.
- **Studio picker** (`useWanVideo.ts`; `CharacterPicker` in `VideoTab.tsx`): above each Subject a
  "Character" select (— none —, the user's characters, "Manage characters…" → `/characters`). Picking
  one replaces that person (gender, name, face, body, expression sheet, outfit — a picture the
  character lacks empties the slot) and fills the notes, extra, resolution (when 480p), ratio (when
  adaptive) and describe (on only) only where the form has nothing of its own; a character without a
  face is refused with a toast. The outfit comes from the character's default outfit; another outfit
  or a background is picked through the Outfit / Background slots' browse control (the wardrobe
  finder, 2026-09-25b — it replaced the wardrobe / background chips, which read their picks from the
  slots' URLs). The slots stay editable (a per-job override; it does not unset the character). Only
  **Subject 1's** character goes to the server: `POST /api/video` `characterId` → `startWanJob` checks
  it is the user's (400 `character not found`, before anything is written) → `character_id` +
  `params.characterId` + the character's `r2_prefix`. Subjects 2–3's characters are UI-only. The
  draft (`rs.wan.draft`, version 2 — a version-1 draft still loads) keeps the ids. The list is read on
  mount and on window focus; a failed read (the migration missing) → no characters, the tab works as
  before. **Reuse** (`loadJob(job, settings, analysis, row)`) restores Subject 1's character from
  `row.character_id` (else `params.characterId`); the picker shows it while the character exists. A
  character edited after it was picked is not re-applied (pick "— none —", then the character).
- **Delete:** a character → its assets cascade and `generations.character_id` becomes null (the
  videos, their rows and their mp4s under `characters/…/videos/` stay); no R2 file is deleted
  (nothing cleans `characters/{userId}/{characterId}/`). An asset → its R2 file stays. A Bulk batch
  keeps its own snapshot (b); when its character is deleted meanwhile, the remaining clips are made
  without the link (rows under `generations/…`), never failed.

**(b) Bulk · Clips · Wan 3.0 — one character × many clips.** Bulk's third mode (IngestTray "Clips ·
Wan 3.0"; Images and Video frames unchanged): every clip becomes one Wan 3.0 video of the same
character on the user's Atlas key (BYOK, 0 credits); the app's only spend is Gemini's analysis.
- **Staging** (`useBulkStaging.ts`, `srcMode "clips"`; its pure core `wanStagingIssues` /
  `wanBatchBody`): at most `MAX_WAN_CLIPS = 50` (`src/lib/bulk-handoff.ts` — Bulk keeps the first 50
  with a toast, the Board refuses more, the server answers 400). A clip card (`VideoSourceList`) shows
  its length (red "over 15 s"), the video it makes (length, ≈ $), Wan's 30 s refusal, and an
  "override" toggle → the clip's own notes / extra / length (batch · auto · 2–30). The inspector has
  one **Wan** tab (no Engine tab; the top bar drops its template picker): the character select (+
  "Manage characters…" in a new tab), the default refs as read-only `WanSlot`s, the Outfit and
  Background pick rows (2026-09-25b; they replaced the chips), Notes for Gemini, Extra instruction,
  **"Analyze every clip with Gemini"** (default on; "≈
  $0.01 per clip, app spend"; off = every prompt is built without looking at the clips and the notes
  are not used), describe (needs the analysis), video settings (480p default / 720p / 1080p with their
  rates, length auto default or 2–30, ratio adaptive default), `AtlasKeyPanel`. Picking a character
  fills notes / extra / settings only where they are still empty, default or the previous
  character's. Footer: `BillingCostBox` byok = Σ `estWanUsd(length, resolution)` over the clips, "on
  your Atlas key" ("$rate per second · app adds $0"), + "+ ≈ $x Gemini analysis (app)" when the toggle
  is on; "Queue n clips"; the **blockers**, in order: Atlas key · character (none yet / loading / no
  face) · clips (none; "reading n clips…") · over 15 s · undecodable / over 200 MB · the length (the
  batch's 2–30; each clip's 30 s rule, in wanSettings' words) · uploading / creating. ⌘⏎ does not queue
  in clips mode. `runClips()` uploads the local clips to `uploads/{userId}/…` (4 at a time), POSTs
  `/api/bulk/batch-wan` and hands the batch to the engine like `run()`.
- **The record** (`src/lib/bulkWan.ts`): `bulk_batches.params` = `WanBatchParams` — `kind "wan"`,
  `characterId`, `characterName`, **`character` = the `WanCharacter` SNAPSHOT taken at creation**
  (face / body / expressions / outfit as `{url, name}`), `outfitId`, `background`, `backgroundId`
  (wardrobe item ids since 2026-09-25b; the first batches' `outfitAssetId` / `backgroundAssetId` are
  legacy keys nothing reads), `notes`, `extra`, `describe`, `analyze`, `settings {resolution, ratio,
  duration}`, `costPerItem: 0`, `clips`; name "`<character>` · n clips", status "preparing". Editing or
  deleting the character never changes a batch. One `bulk_items` row per clip: `source_url` = the
  clip, status "captioned", **`prompt` = the composed prompt** once analyzed (display only; null
  before), **`params` = `WanItemParams`** (the new column): `name`, `seconds` (the client's probe), the
  overrides `notes` / `extra` / `duration`, then `analysis`, `analysisUsd`, `analyzedAt`,
  `analysisBilled`, and `job` — the merged job generate-wan submits.
- **Routes** (`src/app/api/bulk/`): **`batch-wan`** — 401 · 428 `no_atlas_key` · character 404 · face
  400 · the outfit / background picks (2026-09-25b: `outfitId` absent = the character's default
  outfit, null = none, an id not in the user's wardrobe → 400; `backgroundId` likewise) · 1–50 clips ·
  every clip our storage · a clip over 15 s, by name · the settings · a clip's own
  length · a known clip length + the video within 30 s · notes / extra ≤ 10 000 → the batch + its
  items (an items failure deletes the batch); nothing is spent. **`analyze-wan {itemId}`**
  (`maxDuration 300`) — the Studio's `runAnalysis` on the app's OpenRouter key; the clip is downloaded
  once, measured on the server (over 15 s → refused before any Gemini call); a stored analysis is
  answered as is (idempotent); params + prompt are written only while `prompt` is null; any failure
  after the lookup fails the item with `error "analysis: …"`. **`generate-wan {itemId}`**
  (`maxDuration 300`) — skips an item whose generation is pending / processing / completed; 428; refuses
  a clip the batch wanted analyzed that has no analysis; `startWanJob` with the batch and the character
  → row `batch_id` + `params.bulk {batchId, itemId, idx}` + `character_id` + the character's folder;
  Gemini's cost rides on the first row only (`params.analysisBilled`); a failure → `error "submit: …"`
  (a row already written stays linked, so a running prediction is never paid twice); success → the
  item links the row, the batch goes preparing → running. `/api/bulk/caption` and `/api/bulk/generate`
  answer 400 "not an image batch" for Wan items. `next.config.ts` traces ffmpeg for both per-item
  routes. **`startWanJob`** (`src/lib/wanStart.ts`) is `/api/video`'s old POST core moved verbatim
  (compose → measure → row FIRST → Atlas uploads → submit → stamp; proven by a 32-scenario before/after
  differential), shared by `/api/video` and generate-wan; `WAN_REFERS_DIRECT_R2` moved with it, still
  `false`.
- **Engine** (`batchEngineCore.ts` `runWan`, inside `runLoop`): phase 1, only when `params.analyze` —
  every clip without an analysis (never analyzed, or failed with `analysis:`) → analyze-wan,
  `WAN_ANALYZE_PARALLEL = 3`, shown as "analyzing"; phase 2 — a refetch, then every clip that is ready
  (analyzed when asked — database truth) and never produced a generation row → generate-wan,
  `WAN_SUBMIT_PARALLEL = 2`. **A clip whose generation failed (or whose row is gone) is re-sent only by
  `retryLoop`** = the monitor header's "Retry n failed" (each resend is a new paid prediction on the
  user's key); `runLoop` (auto-resume, "Resume") never re-sends one, the per-row "retry" chip is hidden
  on Wan rows, the 6 s poll sends nothing. A failed analysis is re-run by every run, auto-resume
  included (≈ $0.01 of app spend each time). A 409 (cancelled) stops quietly; **a 428 stops the loop**
  (the ≤ 2 in flight finish) with "Save your Atlas key first — Studio › Video" and blames no clip. No
  credits move. Image batches keep re-sending a failed generation on any run, as before.
- **Settle / reconcile:** row-based exactly as v1 — `settleWanGeneration` from the Atlas webhook,
  `/api/reconcile` or the 04:00 cron; the mp4 is on R2 before the row completes; an item's state comes
  from its row. New limits: `reconcileUserGenerations(admin, uid, { budgetMs })` stops starting rows
  after **20 s** (`RECONCILE_BUDGET_MS`; the rest count as skipped and wait for the next sweep);
  `/api/reconcile` `maxDuration = 60`; the cron gives each user an even share of what is left of its
  60 s (15 s headroom, ≥ 1.5 s each) and reports the users that no longer fit as `deferred`.
- **Monitor / History / Costs:** a bulk Wan row belongs to its batch. Monitor rows: the clip's name, its
  composed prompt (a click unfolds it), the settings line `480p · 10 s · wan3 · ≈ $0.61 on your Atlas
  key`, "Gemini is watching the clip…" while analyzing, "reuse source". Monitor rail: "≈ $X on your
  Atlas key" + "$y Gemini (app)" (Σ the items' `analysisUsd`), the input snapshot, "Reuse these inputs
  in Bulk". Monitor header: "n clips · `<character>` · wan3 480p · started …". BatchDrawer and History ›
  Batches: chips character · wan3 · "480p · auto", cost "≈ $X Atlas" (Gemini in the title, summed from
  the rows — it can differ from the monitor's items sum for analyzed-but-unsent clips; accepted). Costs
  ledger: `batch_id` is checked before `isWanRow`, so a bulk Wan row joins "Bulk · `<batch>` · ≈ $X on
  your Atlas key" (the cost column = Gemini, app spend, completed rows only); the Content view's batch
  row carries the same note; **Studio Wan rows (no batch) keep their own "Wan 3.0 videos · on your
  Atlas key" line**. The Summary's "Wan 3.0 videos · on your Atlas key" figure counts every completed
  Wan row, bulk ones included (`summarizeSpend` unchanged). BulkLightbox shows a clip's composed prompt.
- **Board:** "Send to Bulk · Wan clips" in the selection bar (an all-video selection) and "Send B# clips
  → Bulk · Wan" in the bundle popover (the bundle's videos only — its pictures are ignored; the
  character supplies the references) → `sendBulkSeed({ sources: [], wan: { clips } })` → Bulk opens in
  clips mode. Over 50 → refused with a toast, never truncated; clips over 15 s go with a warning (Bulk
  flags them). `BoardCard.seconds` comes from the trim route, a player's `loadedmetadata` and the poster
  capture. The board's hint ends "selected clips → Bulk · Wan 3.0".
- **Reuse:** a Wan row (Studio or bulk — "reuse source", History, a character's Videos tile) → Studio ›
  Video with its job, settings and Subject 1's character. A Wan batch → "Reuse these inputs in Bulk"
  (monitor rail, BatchDrawer, History › Batches) → the `wan` seed (`BulkSeed.wan`): its clips (url,
  name, seconds), character, `outfitId` / `backgroundId` (a batch from before the wardrobe reuses
  with the default outfit and no background), notes, extra, describe, analyze, settings and the
  per-clip overrides keyed by clip url (a clip's "auto" length survives).

**(c) Migrations — Daniel applies them in the Supabase SQL editor** (agents never run SQL; either order
works): `supabase/phase-ab-characters.sql` (`characters`, `character_assets`, `generations.character_id`,
the indexes, select-own RLS, and two grant lines Slice G added after the contract's SQL — select to
`authenticated`, all to `service_role`, like every table here) and `supabase/phase-ac-bulk-wan.sql`
(`bulk_items.params jsonb`). Neither was applied when the slices ran (H and J saw `GET /api/characters`
→ 500). Since then Daniel applied `phase-ad-wardrobe.sql` (2026-09-25b), which needs phase-ab first —
so phase-ab is in; phase-ac is applied too (Fable's DB check 2026-09-25: `bulk_items.params` present; a Bulk Wan `batch-wan` that answers 500
`run supabase/phase-ac-bulk-wan.sql` means it is not).
Without them the app says so and writes nothing half-way:
- phase-ab missing: `/api/characters*` and a refs-scoped presign → 500 `run supabase/phase-ab-characters.sql`;
  `/characters` and `/characters/[id]` show "Characters needs its database tables · run
  supabase/phase-ab-characters.sql in the Supabase SQL editor"; Studio › Video offers only "— none —"
  and "Manage characters…" and otherwise works as before (a job without `characterId` never reads
  characters; the browser console logs the failed GET); Bulk clips mode blocks on "no characters yet —
  create one in Characters"; `batch-wan` → 500 with the same message; `startWanJob` with a character
  but no `generations.character_id` column → 500 with the same message.
- phase-ac missing: `batch-wan` → 500 `run supabase/phase-ac-bulk-wan.sql` (the batch row it had just
  inserted is deleted again); `analyze-wan` / `generate-wan` → the same 500. Image and frames batches
  keep their exact queries (`params` is read for Wan batches only) and keep working.

**(d) Gates and records.** Each slice's gate, verbatim in NOTES.md: `npx tsc --noEmit` clean, `npm run
lint` 0 errors (the same 40 old warnings), `npm run wan:golden` 6/6, `npm run build` exit 0 with no
Turbopack warnings block. Harnesses: G in-process 166/166 (the 32-scenario `/api/video` before/after
differential, the characters routes, the presign scope, the Video tab's markup unchanged); H Playwright
53 passed (the no-migration paths for real + the whole flow against an in-browser stub), then the
real part B after the migration: 36/36 (Fable, 2026-09-25); I in-process 228/228 + 27/27 mutants caught + a seed type check (after its round 2); J
in-process 74/74 + Playwright 82/82 + its follow-up run 11/11. No paid call in any slice (0 Atlas, 0
Gemini); Queue and Generate were never pressed; J's Board runs put their test clips (and posters) on R2
and deleted their throwaway board.
Re-run for this refresh (Slice K, 2026-09-25): `npx tsc --noEmit` clean, `npm run lint` 0 errors / 40
warnings, `npm run wan:golden` 6/6, `npx tsx scripts/wan-sync.mts --check` in sync (no build — it
rewrites `next-env.d.ts`). Not exercised by anyone yet: the real DB / R2 paths (the migrations), a real
`batch-wan` POST from the UI, a live batch with Realtime, drag-and-drop onto the character slots, the
trim → `card.seconds` path. Where the records are: `opus5-changes/2026-09-25-characters-bulk-wan/` —
NOTES.md, a patch per slice (`slice-g`, `slice-h`, `slice-i` + `slice-i-round2`, `slice-j` +
`slice-j-followups`), the harness sources as `.txt` copies and their logs (untracked, never staged);
the Playwright drivers `design/showcase/h-clickthrough.mjs`, `j-clickthrough.mjs`, `j-followup.mjs`
(under the never-staged `design/`; `h-clickthrough`'s part B runs for real once phase-ab is in — it
creates a character with three pictures on R2 and deletes it through the page; the R2 files stay). The
harness working copies (`g/`, `i/`, `j/`) and the screenshots (`h-ui/`, `j-ui/`) sit in the session
scratchpad
`/private/tmp/claude-501/-Users-daniel-Projects-FABLE5-REALSTAGRAM/a5620535-8cbd-43a0-8eec-995674b70af8/scratchpad/`
— throwaway (a temp folder); the NOTES folder keeps the copies that matter.

**Code:** new — `src/lib/{characters,charactersServer,wanStart,bulkWan,bulkKind}.ts`,
`src/lib/wan/label.ts` (`wanRowLabel`), `src/app/api/characters/**`,
`src/app/api/bulk/{batch,analyze,generate}-wan/`, `src/app/(app)/characters/**`,
`src/components/characters/**`, `src/components/studio/WanSlot.tsx` (the Video tab's slot, lifted out).
Changed — Bulk's staging / inspector / footer / top bar / monitor / drawer / lightbox files and
`batchEngineCore.ts` + `bulkDerive.ts` + `useBatchEngine.ts`; `useWanVideo.ts`, `VideoTab.tsx`,
`useStudioState.ts`; `RailShell.tsx` + `(app)/layout.tsx`; `CostsNext.tsx`, `ContentCosts.tsx`,
`history/BatchesScope.tsx`; `motionboard.ts` + `BoardPage.tsx`; `uploadClient.ts` + the presign route;
`/api/video`; `generations.ts` + both reconcile routes; `/api/bulk/caption` + `/api/bulk/generate`;
`next.config.ts`; `rs.css` (two appended blocks). Per-slice file lists: NOTES.md.

Live-run facts (Gate 4 — Daniel runs the paid jobs in the UI, on his word; Fable fills these):
- Live: Studio video with a character: <pending Gate 4>
- Live: Bulk Wan batch (2 clips, analysis on): <pending Gate 4>

Open (the NOTES "For review" items still standing; follow-ups in `docs/TO_IMPLEMENT.md` §4): Atlas's
concurrency limit is unknown (2 submits in flight; a 429 storm shows as failed clips with Retry —
measure on the live batch); every clip uploads the character's pictures to Atlas again (v1's path);
the 45-min settle timer counts from the insert (a long Atlas queue may need `TIMEOUT_MS` raised —
measure first); two tabs can pay twice for one clip (no server-side item claim); `analyze-wan` does not
check `params.analyze` (the engine never calls it for an analysis-off batch); only Subject 1's
character reaches the server; no "refill from the character" in the Studio; no per-clip paid retry
("Retry n failed" re-sends every failed clip of the batch). Not doing (the plan): the LoRA / templates
↔ characters link and Krea images on the character page; a per-clip character; deleting R2 files on a
character's delete; design — every new screen uses the existing components as they are, and the
design agent's pass comes later.

### Wardrobe (2026-09-25b)
Daniel's decision, after the release above: outfits and backgrounds are **one account-wide library
with folders**, not per character. Contract: the "Wardrobe (2026-09-25b)" addendum at the end of
`docs/CHARACTERS_BULK_WAN.md` (it corrects §1–§8). Slices W1 server + lib → W2 finder + Studio +
character pages ∥ W3 Bulk UI; notes, patches (`w1` / `w2` / `w3.patch`), harness copies and logs:
`opus5-changes/2026-09-25b-wardrobe/NOTES.md` (untracked, never staged).
- **Data** (`supabase/phase-ad-wardrobe.sql`, one transaction, needs phase-ab; **applied by Daniel**):
  `wardrobe_items (id, user_id, kind outfit | background, folder, url, name, width, height, sort,
  created_at)` — `folder` is a path such as `anna/dresses`, `''` = the top (a DB check on the shape;
  the app also caps it at 200 characters and refuses `..`, control characters and empty names);
  select-own RLS, writes only through the service-role routes. A folder exists only as the path of
  the pictures in it: moving a picture is a row update, never an R2 rename. `characters.default_outfit_id
  → wardrobe_items (on delete set null)`; `character_assets.role` narrowed to `face | body |
  expressions`. The data move: every existing outfit / background asset became a wardrobe item with
  the same id, url, name, size, sort and created_at (its `characters/…` URL kept), in a folder named
  after its character (the name made a valid path; nothing left → `character-<first 8 of its id>`);
  each character's old default outfit (the flagged one, else the first by sort) became its
  `default_outfit_id`, matched by url; the moved asset rows were deleted.
- **R2:** new library pictures go to `wardrobe/{userId}/{outfit|background}/{ts}-{uuid8}{ext}`.
  `POST /api/upload/presign`'s `scope` is the union `{kind: "refs", characterId}` (→
  `characters/{uid}/{cid}/refs/`, ownership checked, 404 `character not found`) | `{kind: "wardrobe"}`
  (→ `wardrobe/{uid}/outfit/`) | `{kind: "backgrounds"}` (→ `wardrobe/{uid}/background/`): pictures
  only (400 `the wardrobe takes pictures`), no database read, a `characterId` sent with them is
  ignored; an unknown kind → 400 `bad upload scope`. Client: `wardrobeScope(kind)` in
  `src/lib/wardrobe.ts`.
- **API** `src/app/api/wardrobe/route.ts` (server helpers `src/lib/wardrobeServer.ts`): `GET
  ?kind=outfit|background` (absent = both) → `{items}` · `POST {kind, folder?, url, name?, width?,
  height?}` → `{item}` (the url must be ours and under `wardrobe/{uid}/`; the picture goes last in its
  folder) · `PATCH {id, folder?, sort?, name?}` → `{item}` (a new folder without a sort = last there) ·
  `PATCH {renameFolder: {kind, from, to}}` → `{moved}` (rewrites the path of every picture in and
  under the folder; a move into an existing folder merges; into itself → 400; one update per folder,
  not atomic) · `DELETE {id}` → `{ok: true}`. Answers: 401 · 404 `wardrobe item not found` (a
  stranger's id and a malformed one look the same) · 400 with a plain message · 500 `run
  supabase/phase-ad-wardrobe.sql`. Characters: `PATCH /api/characters {id, default_outfit_id}` — one of
  the user's OUTFIT items, null clears, anything else → 400 `That outfit is not in your wardrobe.`;
  every character is answered with `default_outfit` (the full item or null); `POST
  /api/characters/assets` refuses the old `outfit` / `background` roles (400). Client libs:
  `src/lib/wardrobe.ts` (types, folder helpers, the fetchers — client-safe), `src/lib/useWardrobe.ts`
  (reads when enabled and on every window focus), `src/lib/apiCall.ts` (the shared fetch wrapper,
  moved out of `characters.ts`); `characterToWan(c, pick)` takes resolved items (outfit = `pick.outfit
  === null ? none : pick.outfit ?? c.default_outfit`; background only when picked) and
  `resolveOutfit(c, wardrobe, pickId?)` maps an id to an item.
- **The finder** (`src/components/ui/WardrobeFinder.tsx`): `WardrobeFinder` — a window portalled into
  `<body>`, per kind: a folder list whose top row ("All outfits" / "All backgrounds") shows the whole
  library, a folder row its direct pictures; New folder… (a "/" makes several levels; the folder lives
  in the window until a picture lands in it), Rename… (the whole path: renames and moves), uploads by
  drop or pick into the current folder (R2 first, 3 at a time, then the row), a tile dragged onto a
  folder row moves it, × → confirm → remove; with `onPick` it picks and closes, without it it only
  manages. Esc closes (or cancels a folder name being typed); ⌘⏎ / Ctrl⏎ is swallowed while it is
  open (both footers queue paid work on it). `WardrobePickRow` = thumb · label (+ tag) · name · folder,
  then Choose… (its own finder, opened at the item's folder), the none button and, optionally,
  "default".
- **Where it opens:** Studio › Video — a browse control (folder icon, "choose from the wardrobe") on
  every Subject's **Outfit** slot and on the **Background** slot (`WanSlot` `onBrowse`; one finder in
  `VideoTab.tsx`; `pickOutfit(i, item | null)` / `pickBackground(item | null)` in `useWanVideo.ts` write
  the slot; the wardrobe / background chips are gone). Bulk › Clips · Wan 3.0, the Wan tab — a
  "Wardrobe" group with an **Outfit** row (tag default / picked / clip's clothes; "default" goes back
  to the character's default outfit; none = "No outfit") and a **Background** row (none = "Clip's
  background"), shown once a character is picked; a character change resets the outfit and keeps the
  background; a seed's ids wait for the library read ("loading your wardrobe…" blocker). The
  **character page** — a "Default outfit" row after References (sets `default_outfit_id`). The
  **Characters list** — "Wardrobe" and "Backgrounds" buttons before "New character" (manage mode).
- **Delete = rows only:** removing a picture deletes its row; the R2 file stays (old batches and
  videos reference it by URL); a character whose default outfit it was then has none (`on delete set
  null`). Bulk batches keep their `WanCharacter` snapshot, so an old batch is never changed.
- **Gates** (NOTES): tsc / lint (0 errors, 40 warnings) / `wan:golden` 6/6 + 6/6 / build (54/54 pages)
  on each slice; W1 in-process 266/266 + 44/44 mutants caught + Slice G's and I's harnesses re-run
  (172/172, 229/229); W2 Playwright 41 passed (real 15/15, the full flow against an in-browser stub
  24/24) · 15 pending the migration; W3 in-process 61/61 + hook 33/33 + Slice J's harness rewritten
  75/75 + 29/29 mutants, Playwright 9/9 real · 7 pending the migration (stubbed rehearsal 13/13). The
  migration landed after the slices; Fable then ran the real passes: `w2-clickthrough.mjs` part B
  36/36 and `w3-clickthrough.mjs` pass 2 22/22 (2026-09-25). No SQL run by an agent, no paid call.
- **Open** (NOTES "For review"): POST checks the `wardrobe/{uid}/` prefix, not the kind's subfolder;
  `renameFolder` is not atomic (a failure midway leaves the earlier folders renamed — atomic needs an
  RPC); the Studio's finder opens at the top, not at the picked picture's folder; an empty folder made
  in the window is gone after close; page toasts sit under the finder's scrim (it reports inline); the
  Background row has no tag; before a migration Bulk's footer still says "no characters yet"; the dark
  scrim barely darkens (design pass); keyboard-only moves are not possible (drag only). No search.

### Dev mode (2026-09-25c)
The focus is Wan 3.0 video: the Krea **image** features are not production-ready, so they are
**switched off for everyone — hidden in the UI and refused by the server** — except for an account
with dev mode on. Off: Studio › Image (Text→Img / Img→Img / Faceswap·beta), the template / LoRA
system, Bulk's Images and Video frames modes, Carousels. Stays: Studio › Video (Wan), Bulk › Clips ·
Wan 3.0, Characters + wardrobe, Board (Wan clips), Describe, History (old images still render),
Costs. Nothing is deleted. Plan: `~/.claude/plans/joyful-nibbling-kahan.md` (the dev-mode plan);
notes and `dm1.patch`: `opus5-changes/2026-09-25c-dev-mode/NOTES.md` (slices DM1 server + flag, DM2
hiding).
- **Who:** both must hold — the account's email is on the **allowlist** and its **`profiles.dev_mode`**
  is true. The allowlist is server-only (`src/lib/devModeServer.ts`, never imported by client code):
  env **`DEV_MODE_ACCOUNTS`** (optional; comma-separated emails, trimmed and lowercased) — when set it
  REPLACES the built-in default `admin@clients.realstagram.ai`, `daniel@clients.realstagram.ai`
  (keep both in it if you set it). `profiles.dev_mode boolean not null default false`
  (`supabase/phase-ae-dev-mode.sql`, **applied by Daniel**; no policy or grant change — profiles has
  no user UPDATE policy on purpose): written only by the service-role route, so with the default
  false images are off for everyone until an allowlisted account turns them on.
- **Toggle:** the rail's account popover (`RailShell.tsx`) — a check "Dev mode — images, templates,
  carousels", shown only when `allowed` → `POST /api/account/dev-mode {on}` → toast "Dev mode on/off —
  reload other tabs" (a failed POST → "Dev mode not changed"). `GET /api/account/dev-mode` → `{allowed,
  on}` (`on` is false when not allowed, whatever the column says); POST: 401 · 403 `not allowed` · 400
  `on must be true or false` · 404 `profile not found` · 500 `run supabase/phase-ae-dev-mode.sql`
  before the migration.
- **Server gate** `requireDevMode(user)` right after each route's 401 check → 403 `Images are switched
  off — dev mode only.` (500 with the migration's name while the column is missing; the allowlist is
  checked first, so a non-allowlisted account gets 403 without a DB read; any other read error fails
  closed = off). Gated (12 routes, 20 method / paths): `generate` POST (auth + gate moved to the top, so
  `?dryRun=1` now needs a signed-in dev-mode account), `faceswap` POST, `i2i/describe` POST,
  `bulk/batch` POST, `bulk/caption` POST, `bulk/generate` POST, `templates` GET / POST / PATCH /
  DELETE, `carousels` GET / POST / PATCH / DELETE, `carousels/analyze` GET / POST, `carousels/retry`,
  `carousels/poll`, `carousels/settle` (POST). **Deliberately open** (Wan uses them): `PATCH
  /api/bulk/batch` (batch status), `GET /api/bulk/caption` (the key probe behind the Wan footer),
  `/api/carousels/key` (the Atlas BYOK panel); also untouched: `GET /api/i2i/describe`, `describe*`,
  `video*`, `bulk/*-wan`, presign, `characters*`, `wardrobe`, reconcile, webhooks, crons, credits.
  The Bulk engine (`batchEngineCore.ts`) stops on a 403 from caption / generate with the notice (no
  item marked failed); the Wan loop is untouched.
- **Client flag** `src/lib/useDevMode.tsx`: `DevModeProvider` (once, in `src/app/(app)/layout.tsx`)
  reads the GET on mount and on window focus; `useDevMode() → {loaded, allowed, on, images (= on),
  setOn, refresh}`; any failure → off (fail closed). **The layout waits for the flag:** the rail renders
  at once, the page (`children`) only once `loaded` (a bare `<main aria-busy="true" />` meanwhile), so
  Studio / Bulk mount effects (`?reuse=`, seeds) never run before it is known.
- **Hidden when off** (DM2): the rail's Carousels item; Studio — Video only (the tab is derived, so
  going off mid-session can't leave it on an image tab), no template chip, reuse of an image /
  faceswap row → toast "Images are switched off — dev mode only.", no Reuse on image rows in the
  Lightbox and the Ledger (the Ledger's header "Reuse exact inputs" chip stays visible but disabled
  on an image row); Bulk — clips mode only, Wan tab only, image / frames seeds refused (same toast),
  Retry / Resume and auto-resume only on video batches, old image batches open read-only; Board — only the Wan-clips send (read at init: a toggle
  on the Board applies after a reload); `/carousels` and `/carousels/[id]` → "Carousels are switched
  off"; History — no Carousels scope; Describe — no "Use as prompt" / "Send to Bulk". The Bulk seed is
  now taken before (and independently of) the templates read — which also fixed the old "templates
  failed → seed dropped" bug.
- **Bringing images back later:** per account — put the email on the allowlist (the default two, or
  `DEV_MODE_ACCOUNTS` in Vercel) and switch dev mode on in the account menu. For everyone — remove
  the `requireDevMode` calls from the 12 routes and make `useDevMode().images` true (or drop its
  consumers); flipping the column's default alone is not enough (the allowlist is checked first).
  The column and route can then stay or go. Tracked in `docs/TO_IMPLEMENT.md` §4.
- **Gates** (NOTES): DM1 tsc / lint (0 errors, 40 warnings) / golden / build (55/55 pages) + in-process
  239/239 (each gated method / path off → 403, not allowlisted → 403, pre-migration → 500, on →
  reaches its next check; the open routes never read `dev_mode`; the engine stop) + the same harness
  on the pre-DM1 route copies: 94 checks fail as they should + a signed-out smoke; DM2 in-process 45/45
  + 6/6 mutants; the browser OFF walk ran only as a rehearsal (25/25) because the migration was not
  applied yet; after it Fable ran the real toggle walk (`dm2-clickthrough.mjs`): 41/41, OFF and ON,
  dev mode left OFF on the daniel account. The non-allowlisted case (no toggle, POST → 403) is
  proven by DM1's harness; no browser run with a non-allowlisted account (no password at hand).
- **Open** (NOTES): "Retry" on a DONE image batch would PATCH it back to `running` before the caption
  403 (hidden in the UI when off, so unreachable today); a network blip on a focus refresh hides
  images until the next focus (fails closed); other open tabs pick the toggle up on focus, the Board
  only after a reload.

## 2026-09-24 release — OpenRouter for every LLM call · SKY removed · Wan 3.0 video
Plan: `~/.claude/plans/joyful-nibbling-kahan.md` (Guarantees, Phases 1–4, Not doing — that file now
holds the 2026-09-25 plan; this one is gone from it). Wan 3.0 port contract: `docs/WAN30_PORT.md`. The
agents' file-by-file notes, deviations and gate output (slices A core · B server · C Studio UI · D
polish · E docs · F per-resolution pricing): `opus5-changes/2026-09-24-wan30/NOTES.md`. Built
local-first on top of `d484950`, one push on Daniel's word (committed locally as `1b7e1e2`, `0ca5d6b`,
`9dc414c`; not pushed as of 2026-09-25). **No DB migration**: no new table or column; every SKY column
and row stays.

**(a) Every LLM call → OpenRouter → `google/gemini-3.8-flash`.** `src/lib/openrouter.ts` is the only
LLM transport (`chat` / `chatJson` / `visionWithInlineFallback`); model ids live only in
`src/lib/llm-models.ts` (five slots, all the same model):
- bulk captions (`/api/bulk/caption`) + Studio "Describe → prompt" (`/api/i2i/describe`):
  `captionForCharacter`, the same verbatim system prompt as before;
- the Describe tab (`/api/describe`, `describeImage`): rows now store the serving model slug in
  `describes.model` and the real cost in `describes.usage.usd`;
- the carousel planner (`src/lib/carouselPlan.ts` `planCarousel`): same metaprompt, strict JSON-schema
  reply (the fence-stripping retry is gone), on the APP's key; the Atlas key is still required (428)
  because the Nano Banana slide edits bill it;
- the two Wan 3.0 analysis calls (c).

Each call sends `usage:{include:true}` and gets its real cost back from `usage.cost`. It is stored only
for Describe rows and Wan analyses (`params.analysisUsd`); Costs still shows describes at the flat
`EST_DESCRIBE_USD` $0.01, and caption/planner costs are not recorded. Carried over from grok.ts: the
inline data-URL resend when the provider can't fetch the image, one retry on 429/5xx/network, the
110 s / 45 s / 60 s budget inside `maxDuration=120`. New: a refusal guard (a `content_filter` finish, a
`refusal`, a safety-worded provider error or an "I can't… / Sorry," reply → 422, never retried, never
stored as a caption). Gate: caption A/B on 20 real bulk sources that held Grok captions
(`scripts/caption-ab.mts`): 20/20 ok, 0 refusals, ≈ $0.004 per caption. **Gone:** Grok
(`src/lib/grok.ts`, xAI `grok-4.6`, env `GROK_API`) and Luna (Atlas chat `openai/gpt-5.6-luna`,
`lunaAnalyze`). Env: **`OPENROUTER_API_KEY`**, server-only, must be in Vercel before the push.

**(b) SKY removed** (the RunPod ComfyUI SCAIL-2 video worker, model `sky`). Gone: the Studio SKY video
tab (its pose / prompt / WAN-LoRA controls included); Bulk's **Videos** (pairs) mode; the Board's
resolution/fps controls in the bundle popover, "Send B# to Bulk · Videos" / "Send bundles → Videos" and
the SKY `jobs` block of the Export-zip manifest; the SKY `/api/video`; `/api/bulk/batch-video`;
`/api/bulk/generate-video`; `src/lib/video-submit.ts`; `src/lib/video-presets.ts`; `PairList.tsx`; the
`sky` payload in `persistAndSubmit` / `runpod.ts` (`Model = "turbo" | "raw"`); the per-video credit
cost (`getVideoCost`, app_settings `credit_cost_per_video`); the template WAN-LoRA fields
(`wan_hf_url` / `wan_strength` are no longer read or written); env `RUNPOD_SKY_ENDPOINT` +
`RUNPOD_SKY_ENDPOINT_AGENCY`.
Stays: old SKY rows render as videos in the gallery, History, Lightbox and Costs (generic video code:
`mode='video'`, the `[video]` prompt prefix); **Reuse of an old SKY row pre-fills the Wan 3.0 flow**
(driving clip → the clip, reference image → Subject 1's face; toast "SKY was removed — inputs loaded
into the Wan 3.0 flow"); old SKY video batches stay viewable but can't be re-staged or resumed. The
Board keeps drop / trim / bundles (a visual grouping then; since 2026-09-25 they send their videos to
Bulk · Wan clips) / Send to Bulk ▸ frames or images / Export zip. The DB is untouched (columns + rows
stay). Historical record on disk: the worker source
`~/Projects/comfyui-test-bench/sky_api/` (no git) and the `~/Projects/sky-serverless-infra` package.
Ops after the push: the sky endpoints `pqsh8ifjsf22qs` (owner) and `5ht3w7dyd03cvy` (agency) can be
deleted (workersMin 0, no idle cost meanwhile).

**(c) Wan 3.0 — the Studio Video tab.** Replaces one to three people in a clip with the user's
characters; Wan keeps the clip's movement, camera and sound. Model
`alibaba/wan-3.0-prime/reference-to-video` on **Atlas Cloud, on each user's OWN Atlas key** (BYOK: the
same encrypted `atlas_keys` row carousels use). The key gates only Generate — a job can be prepared and
analysed without one. The flow:
1. **Files → R2, as always**: the clip; per person a face (required) + optional body, expression sheet,
   outfit; an optional background — `uploadFile` → `uploads/{userId}/…`. The draft (R2 URLs only) lives
   in `localStorage["rs.wan.draft"]`, so a refresh loses nothing.
2. **Live prompt in the browser**: `compose()` (`src/lib/wan/compose.ts`, the SAME pure code the server
   runs) on every change — read-only, `@ImageN` / `@Video1` tokens highlighted, upload order listed.
3. **Optional Analyze** (`POST /api/video/analyze`, the app's OpenRouter key, nothing persisted): two
   parallel Gemini calls with strict JSON schemas — who's who (clip + notes + faces + outfits +
   background → who replaces whom, who stays, clip notes, requested changes, a description) and body
   sizes (each woman's body picture → a size per scale, enums from `bodyWords`). Needed with 2–3 people
   (the prompt must say whom each one replaces). Gemini only fills slots; every prompt word comes from
   the templates. Gemini gets pictures as JPEG ≤ 1024 px and a clip over 8 MB re-encoded to ≤ 720 px;
   Atlas gets the originals.
4. **Generate** (`POST /api/video`, `maxDuration 300`): auth → own-storage URL guard (`isOwnStorageUrl`,
   SSRF) → the user's key, else **428 `no_atlas_key`** → the server re-composes (the browser's prompt is
   a preview) and measures the clip with ffmpeg → **the `generations` row is inserted FIRST**, under the
   Studio card's own id (a UUID in the body, so the Realtime INSERT lands on that card; an id already
   taken → 409, nothing written) → each file is fetched from R2 and uploaded to Atlas (`uploadMedia`;
   pictures in `@Image` order, then the clip) → `generateVideo` (`submitWan`, with `webhook_url` when
   `ATLAS_WEBHOOK_BASE_URL` is set) → the row becomes `provider_job_id "atlas:<id>"`, `processing`. A
   failure after the insert fails the row (502). Since 2026-09-25 the steps from compose to the stamp
   live in `src/lib/wanStart.ts` `startWanJob` (moved verbatim, shared with Bulk's generate-wan), and
   the body may name a `characterId` (the section above).
5. **Settle** (`src/lib/wanSettle.ts` `settleWanGeneration`): the Atlas webhook (`/api/webhooks/atlas`:
   when no carousel slide matches, it looks up `generations.provider_job_id = "atlas:" + session_id`)
   when the base URL is set; reconcile (`/api/reconcile`, which the Studio feed polls every 12 s while a
   job is active, and the 04:00 cron) as the safety net and the local-dev path. Done → **the mp4 is
   mirrored to R2 at `generations/{userId}/{id}/output_0.mp4`** (= `${r2_prefix}/output_0.mp4`; a video
   made with a character goes under `characters/…/videos/{id}/` since 2026-09-25) before the row
   completes (never an Atlas URL); failed, cancelled, expired or timed out at Atlas → failed at once
   with Atlas's reason; processing > 45 min → failed; no prediction id after 15 min → failed; Atlas not
   answering or the mirror failing → retried, failed after 2 h; no saved key → stays in flight. Writes
   are conditional on pending/processing (idempotent). Reconcile hands Wan rows to this path FIRST,
   and `/api/status` answers `atlas:` refs from the row, so RunPod's fetchStatus, pools, artifact rescue
   and refunds never see them.

**Row format** (`generations`): `endpoint:"atlas"`, `model:"wan3"`, `mode:"video"`,
`sampler_backend:"atlas"`, `provider_job_id:"atlas:<id>"`, `r2_prefix: generations/{user}/{id}`,
`prompt` = the label `[video] wan3 · {n}s · {res} — {first 80 chars of the notes or the extra
instruction}`. `params` = `{wan: true, job, prompt, uploads, settings, analysis: {people, assignments,
keep, notes, changes, problems}, atlasUsd, analysisUsd, creditCost: 0, seed, width, height}`. `job`
holds every file as an R2 URL, the clip's measured length and Gemini's merged outputs, so **Reuse**
(`video.loadJob`) restores it and the same inputs compose the same prompt. `width`/`height` are nominal
(the resolution's short side + the ratio or the clip's shape). Since 2026-09-25: with a character,
`character_id` + `params.characterId` and `r2_prefix: characters/{user}/{character}/videos/{id}`; a
Bulk clip's row also carries `batch_id` + `params.bulk {batchId, itemId, idx}`.

**Pricing:** per second of output, by resolution: 480p $0.0612 · 720p $0.126 · 1080p $0.252
(`WAN_USD_PER_SECOND`, `estWanUsd(seconds, resolution)`; Atlas's unit price on 2026-09-25, 10% under
its list price), billed by Atlas to the user's own key → `params.atlasUsd` (the estimate for the row's
resolution and length: 10 s ≈ $0.61 / $1.26 / $2.52), shown separately —
"Wan 3.0 videos · on your Atlas key" in Costs (Summary + Content), "≈ $x on your Atlas key" in the
footer, Lightbox and Ledger — never in `totalUsd` or credits. The Gemini analysis (≈ $0.01,
`params.analysisUsd`) is app spend and counts in `totalUsd` (a Wan row's `rowUsd` = its `analysisUsd`).

**Limits** (refused, never silently dropped): clip ≤ 15 s · clip + video ≤ 30 s · ≤ 10 pictures (the
refusal gives the count per person) · 1–3 people · prompt ≤ 20 000 chars · length 2–30 s or auto (= the
clip, capped by the 30 s rule) · 480p (default) / 720p / 1080p · ratio adaptive (default) / 9:16 / 16:9
/ 1:1 / 4:3 / 3:4 · audio on · seed only when set.

**Wording — source of truth:** `/Users/daniel/Projects/WAN3.0/prompts/wan30-replace-template/`
(`HANDOFF.md` — §2 = Daniel's 16 hard rules — plus `job.txt`, `character.txt`, `analyze.prompt.txt`,
`analyze_body.prompt.txt`, `body_words.json`, the Python it was ported from, `golden/`, `runs/`).
Copied VERBATIM into `src/lib/wan/templates.ts`, `bodyWords.ts` and `golden/` by `scripts/wan-sync.mts`
(each source's SHA-256 in the header); never edit those by hand — the procedure is in the `templates.ts`
header. **Golden gate:** `npm run wan:golden` (6/6 prompts byte for byte + 6/6 upload orders against the
Python) and `npx tsx scripts/wan-sync.mts --check` (the copies still equal their sources);
`npx tsx scripts/wan-analysis-dryrun.mts` checks Gemini message parity against a recorded run
(`--live` adds one real analysis, ≈ $0.01).

**Code:** `src/lib/wan/` — `types`, `templates`, `bodyWords`, `render`, `compose`, `settings` (pure,
isomorphic), `analyze` + `media` (server only), `request` (untrusted body → a clean job);
`src/lib/wanSettle.ts`; `src/lib/atlas.ts` (+ `uploadMedia`, `submitWan`, a browser-like User-Agent on
every Atlas call — Cloudflare 1010); `src/app/api/video/route.ts` + `analyze/route.ts`;
`src/components/studio/useWanVideo.ts` (state + draft, exposed as `s.video`) + `tabs/VideoTab.tsx`;
`src/components/ui/AtlasKeyPanel.tsx` (lifted from Carousels, shared). `next.config.ts` traces the
ffmpeg binary for both video routes. (2026-09-25: the `/api/video` core moved to `src/lib/wanStart.ts`,
the Video tab's `Slot` to `src/components/studio/WanSlot.tsx`.)

**Bulk Wan mode** (many clips × one character, Board bundles feeding it) was v2 here — **shipped
2026-09-25** (the section above); what is left of v2 is in `docs/TO_IMPLEMENT.md` §4.

Live-run facts (first real run, 2026-09-24, Daniel in the local UI):
- Atlas webhook on generateVideo: not testable locally (no public URL; `ATLAS_WEBHOOK_BASE_URL` unset, reconcile settled the run in ~2 min). Confirm in production after the push: a Wan row should complete via `/api/webhooks/atlas` before the next reconcile tick.
- Direct R2 URLs in refers (WAN_REFERS_DIRECT_R2): untried; the switch stays `false` (the upload path is the one proven live on 2026-09-24: 480p · 10 s · 5 pictures, row `b8523a0d`, completed in 2 min 10 s, 5.1 MB mp4 mirrored to R2).

## What Realstagram is
An AI image-generation web app: studio UI → **Krea2 → RunPod serverless → Cloudflare R2** pipeline;
video (since 2026-09-24) = **Wan 3.0 on Atlas Cloud** on the user's own key, mirrored to R2 — from the
Studio, or in Bulk as one saved character × many clips (2026-09-25). Since 2026-09-25c (not pushed
yet) the image features are **dev mode only** — off for everyone but an allowlisted account.
**Live and invite-only** at **realstagram.ai** (Vercel). Closed POC with a few clients; payments frozen,
accounts provisioned by hand. Daniel is preparing to **market it** (invite-only, manual onboarding, no
landing page — socials/DMs link to /login) and to start "big content" production.

## Product surfaces (all shipped; live except the 2026-09-24 and 2026-09-25 releases — not pushed yet)
**Dev mode (2026-09-25c):** Studio › Image (Text→Img / Img→Img / Faceswap·beta), templates, Bulk's
Images and Video frames modes and Carousels are hidden and refused by the server for everyone except
an allowlisted account with dev mode on (the 2026-09-25 section, "Dev mode (2026-09-25c)"). What
follows describes them as they work with dev mode on.
- **Studio** (`/`): two processes in the inspector. **Image** (dev mode only) = tabs Compose | Engine | **Faceswap·beta**;
  **Video** = Wan 3.0 character replacement (2026-09-24; it was SKY 9:16 before).
  - Text→Img / Img→Img (switched inside Compose): ONE engine — raw Krea2 + always-on turbo-LoRA on the
    plain KSampler (turbo/grid/clown removed Phase P; `/api/generate` 400s anything else pre-deduct).
    Studio defaults = Daniel's standard recipe (2026-08-22): res_2s + sgm_uniform · cfg 1.2 · turbo
    0.85 · 2 MP; t2i runs 12 steps, templates/i2i 10 steps · denoise 0.67. **No default prompts
    anywhere** (2026-08-27): Compose starts empty, empty prompts submit.
  - **Faceswap·beta** — removed 2026-08-22, **back 2026-08-26** (`4fa50be`) as a lowkey third Image
    tab, its only surface. `/api/faceswap` → `persistAndSubmit` with `mode='faceswap'` on the SAME raw
    endpoint; the worker builds the swap graph from a `faceswap` params object (schema-validated:
    `src/lib/faceswap-schema.json` + `param-spec.ts`; curated client surface = prompt, seed,
    sampler.*, mask.expand, resize.megapixels — everything else hard-400s). Target image = the
    shared source slot; character = HF LoRA (+ optional `extraLoras` chain turbo → extras →
    character); 1× standard cost; single submit. The route ALWAYS sends `prompt` (even empty) so the
    worker's baked `lillyof` leftover can never apply. Reuse restores the full inputs for every
    `mode='faceswap'` row (~240 historical + new). **The face DETAILER stays removed** (~217
    historical `params.detailer` blocks remain readable in History/Costs).
  - **Video** (Wan 3.0, 2026-09-24): clip + 1–3 people (face required; body / expression sheet /
    outfit optional) + optional background → live prompt → optional Gemini Analyze → Generate on the
    user's Atlas key. Since 2026-09-25 each person can be filled from a saved character (a Character
    select; Subject 1's character is stored on the row); since 2026-09-25b the Outfit and Background
    slots also open the account-wide wardrobe (a browse control; the chips are gone). Detail: the two
    release sections above. _Historical (removed 2026-09-24): the SKY video tab — driving video +
    reference image → mp4 on RunPod; advanced groups (2026-08-26/27)
    **Source identity** = `poseStrength` 0.2–2 / `poseEnd` 0.2–1 → `raw_overrides` on the three SCAIL
    chunk samplers 215/216/217 (sent only when off default), **Prompt** = node 283 (≤1000 chars, blank =
    graph default), WAN character LoRA (Phase X); all persisted in params, so old rows still carry
    them._
- **Bulk** (`/bulk` + `/bulk/[batchId]`): three modes since 2026-09-25 — Images, Video frames (both
  dev mode only since 2026-09-25c) and
  **Clips · Wan 3.0** (one saved character × ≤ 50 clips → one Wan 3.0 video per clip on the user's Atlas
  key; the 2026-09-25 section); two on 2026-09-24, three from Phase Z6 (2026-08-19) until SKY left.
  **Images**: stage ≤500 (uploads, reuse seeds) → Gemini captions (Grok until 2026-09-24) → template
  recipe → batch generations (template snapshot frozen into the batch).
  **Video frames**: ≤50 videos, one captured frame each → same image path; `params.frameOrigins`
  (frame → source video) survives Reuse across all three producers (drawer / History / monitor rail,
  `35deb93`). _Historical (removed with SKY 2026-09-24): **Videos** — ≤50 video+image PAIRS → one SKY
  generation per pair, PER-PAIR resolution+fps+maxSeconds + prompt (stored in `bulk_items.prompt`, the
  unused caption column), pose overrides + WAN LoRA batch-global, no repeats; `/api/bulk/batch-video` +
  `/api/bulk/generate-video` shared payload construction with the old `/api/video` via
  `src/lib/video-submit.ts`. Old video batches stay viewable but can't be re-staged or resumed. A Wan
  3.0 Bulk mode was v2 — shipped 2026-09-25 as Clips · Wan 3.0._
- **Board** (`/board`, rail "BD"; de-branded from "MotionBoard" 2026-08-20 — that name now belongs to
  the open-source LightBoard, other agent's repo; Phase Z7/Z7b 2026-08-19/20): the local whiteboard as a
  framework-free client island (`src/components/board/motionboard.ts` + `motionboard.css`, `.mb`
  scoped, root-local pointer math). Boards = one jsonb doc each in `motion_boards` (Z7) with
  OPTIMISTIC saves via `rev` + denormalized `card_count` (Z7b) — a stale tab 409s and reloads
  instead of clobbering a batch import. Saves are serialized (2026-08-25, `dc7554b`: one save on the
  wire, `saveAgain` follow-up, beacon only when dirty, bfcache `pageshow` resync — no more
  self-conflicts). Trim = server ffmpeg (`ffmpeg-static`, `/api/board/trim`, reads the R2 URL directly
  via range requests; demuxer forced from extension — no auto-probe SSRF).
  Bridges: selbar sends all-videos→Bulk frames / all-images→Bulk images (both only with dev mode on,
  2026-09-25c) / all-videos→Bulk · Wan clips (2026-09-25); bundles lost their per-pair SKY Videos send, `BulkSeed.pairs` and the res/fps popover
  with SKY (2026-09-24) and since 2026-09-25 send their videos to Bulk · Wan clips ("Send B# clips →
  Bulk · Wan"; over 50 refused); batch monitor "Send to Board" imports results onto a board — with
  an "Include inputs" toggle laying one ROW per source (frames batches show the ORIGINAL video via
  `params.frameOrigins`) through per-item x/y on `/api/board/import`. Export zip = SELECTION exactly
  (its manifest no longer carries the SKY `jobs`/res/fps block).
  Perf (LightBoard contract): CDN thumbs, client-captured posters persisted in the board jsonb +
  3-worker backfill pump, no `<video>` at rest (click → LIVE_MAX=10 LRU player pool), pan/zoom = one
  transform, delta selection, 6-parallel drops. Inline rename, two-step delete, B over a multi-bundle
  selection unbundles them all. LOCAL fallback tool: ~/Projects/motionboard-legacy (boards don't transfer).
- **Characters** (`/characters` + `/characters/[id]`, rail "Characters" after Board; 2026-09-25, not
  pushed yet): saved people for Wan 3.0 — name, gender, references (face / body / expression sheet), a
  default outfit, default notes / extra instruction / video settings, and the videos made with each.
  Studio › Video and Bulk · Wan clips fill a person from one. **Wardrobe** (2026-09-25b): outfits and
  backgrounds are one account-wide library with folders (`wardrobe_items`), managed and picked in the
  wardrobe finder — from the Characters list ("Wardrobe" / "Backgrounds"), a character's "Default
  outfit" row, the Studio's Outfit / Background slots and Bulk's Wan tab. Needs
  `supabase/phase-ab-characters.sql` + `phase-ad-wardrobe.sql` (both in). Detail: the 2026-09-25 section.
- **Library REMOVED entirely 2026-08-18** ("generation, simple and clear"): the whole /imports
  surface, Apify integration, import_* tables (Z5), and the R2 imports/ prefix (wiped — historical
  bulk/carousel rows referencing those URLs 404 by accepted decision). `/imports` redirects to `/`.
- **Carousels** (`/carousels`; dev mode only since 2026-09-25c — otherwise the page says "Carousels
  are switched off", and `/api/carousels/key`, the Atlas key panel Wan uses, stays open): one photo →
  the planner writes 4 slide instructions (Gemini 3.8 Flash
  via OpenRouter on the app's key since 2026-09-24; Luna on Atlas before) → Nano Banana renders on the
  user's Atlas key → R2 mirror. BYOK Atlas keys (AES-GCM in `atlas_keys`, shared with Wan 3.0 video),
  $0 in-app, Ed25519 webhooks.
- **Describe** (`/describe`): synchronous Gemini via OpenRouter (Grok until 2026-09-24), free to the
  user (its "Use as prompt" / "Send to Bulk" hand-offs only with dev mode on). **History**
  (`/history`): Generations/Batches/Describes/Carousels scopes (Carousels only with dev mode on). **Costs**
  (`/credits`): Summary (real-dollar mode or credit packs) + **Content view**
  (`src/components/costs/ContentCosts.tsx`): cost-oriented content history, Day/Week/Month regroup,
  per-batch rows with SUMMED real costs, per-item green cost badges + lightbox cost pane, 60-day
  load-older windows; carousels excluded (BYOK); Studio Wan 3.0 videos get their own "on your Atlas
  key" line/group (BYOK, never in the spend total — their Gemini analysis is); a bulk Wan row sits in
  its batch's line with an "≈ $X on your Atlas key" note (2026-09-25). Studio gallery holds the
  last 100 and the Video/Images filters fetch their KIND. Nav rail + studio chrome use Lucide icons
  (pass 1, 2026-08-25); the Studio rail item is the Realstagram **corners mark** (the aperture glyph
  belongs to the local PostFX tool, which is NOT in the app — removed 2026-08-27, never re-propose).
- **Models feature REMOVED entirely 2026-08-13** (commit `4d512da`; DB tables dropped via
  `supabase/phase-z4-drop-models.sql`). `/models` redirects to `/`.

## Architecture spine (unchanged, proven)
`persistAndSubmit` (src/lib/submit-generation.ts): resolve `profiles.compute_pool` → `assertPoolReady`
(named pool NEVER falls back) → `deduct_credits` → INSERT `generations` (pool+creditCost frozen into
params) → RunPod `/run` + webhook URL. Exactly one payload shape per job: `workflow` (patched ComfyUI
graph, t2i/i2i) or `faceswap` (params object) — the `sky` video params left with SKY 2026-09-24.
Terminal status ONLY via idempotent `applyTerminalStatus` (src/lib/generations.ts); webhook primary,
session `/api/reconcile` + daily cron + R2-artifact rescue as fallbacks; failures refund
`params.creditCost`. Supabase Realtime pushes rows to the UIs. House rule: session check via cookie
client, ALL writes via service-role client scoped `.eq(user_id)`. `checkHfLora` (src/lib/hf-lora.ts)
is a fail-fast optimization that fails OPEN on transient HF errors — the regex + the worker's
public-HF rule are the real guards. **Wan 3.0 video rows are off this spine** (2026-09-24): no deduct,
no pool, no RunPod — `startWanJob` (`src/lib/wanStart.ts`; called by `/api/video` and, since 2026-09-25,
by `/api/bulk/generate-wan`) inserts the row and submits to Atlas on the user's key;
`settleWanGeneration` (src/lib/wanSettle.ts) settles it from the Atlas webhook or the same reconcile +
cron, and Realtime pushes it like any row.

## App structure (post 2026-08-13 perf pass)
- **One `(app)/` route group layout** owns the `.rs-app` grid + RailShell + the single client auth
  check; pages are bare feature-component mounts. Rail items are `<Link>` (prefetch on hover).
  Server-side gate = `src/middleware.ts` (session refresh, /login redirect, `profiles.is_active` kill
  switch; public: /login /signup /auth /api/webhooks /api/cron).
- Grids: `.rs-hgrid` (History) is **4 per row**, 400-wide thumbs; videos NEVER autoplay
  (LazyVideo: paused first frame, muted hover-play, ▶ badge via Tile/GridTile);
  `content-visibility:auto` on tiles.
- jszip is dynamic-imported; Batches history scope skips its 15s drain when idle.
- Thumbs: `thumbUrl()` widths capped at **64|200|400** (type-enforced). Originals NEVER touched —
  downloads/lightbox-stage/drag/generation-inputs always use the raw URL (Daniel's hard requirement).

## Key infrastructure facts
- **RunPod**: raw endpoint `z7bhioeqqkeb37` (`diobrando0/krea-faceswap` image — serves BOTH the
  ComfyUI-graph contract and the `faceswap` params contract); turbo endpoint DELETED. **SKY video —
  historical, removed from the app 2026-09-24**: owner endpoint `pqsh8ifjsf22qs` (template
  `h8k41st8de`), agency-pool endpoint `5ht3w7dyd03cvy` (template `eungvfejwc`), image `sky-api` — last
  digest `004dd8b5…` (2026-08-27: LoRA-download curl hardened h1.1 + 5 retries + resume, fixes
  intermittent exit 92) on top of `64305d55…` (2026-08-26: silent driving videos no longer crash —
  ffprobe → `_has_audio` → optional audio input dropped); both endpoints can be deleted after the
  release push. SKY worker source = `comfyui-test-bench/sky_api/` on disk (no git);
  `reference/handler.py` mirrors the krea handler.
  **Rollout dance** (drain alone does NOT move the fleet): GraphQL `saveTemplate` re-saving the
  endpoint template with env verbatim → drain workersMax N→0→N → version probe. Build box = a vast.ai
  Docker box Daniel spins up when needed (the old 159.48.242.1 box is dead).
  Compute pools via env suffix (`RUNPOD_API_KEY_AGENCY`…); pool frozen into
  `generations.params.pool` at INSERT.
- **Atlas Cloud** (carousel slides + Wan 3.0 videos): always the user's OWN key — `atlas_keys`,
  AES-GCM with `ATLAS_KEY_SECRET`; there is no server-side Atlas key. Webhooks when
  `ATLAS_WEBHOOK_BASE_URL` is set — it must be `https://www.realstagram.ai` (the apex 308s to www and
  Atlas doesn't follow redirects); unset (local dev) → polling. Every Atlas request carries a
  browser-like User-Agent (Cloudflare 1010).
- **OpenRouter**: every LLM call, one model `google/gemini-3.8-flash`, on the app's key
  (`OPENROUTER_API_KEY`).
- **Dev mode allowlist** (2026-09-25c): `DEV_MODE_ACCOUNTS` — optional, server-only, comma-separated
  emails; when set it replaces the built-in default (`admin@clients.realstagram.ai`,
  `daniel@clients.realstagram.ai`, in `src/lib/devModeServer.ts`). Unset = the default two. Not
  needed in Vercel unless the list changes.
- **Supabase** `ufjvirqpzggpmxshkssd`: hand-run phase SQL files (B→Z7b, then AB + AC written
  2026-09-25, AD `phase-ad-wardrobe.sql` 2026-09-25b and AE `phase-ae-dev-mode.sql` 2026-09-25c —
  AB, AC, AD and AE all applied — Fable's DB checks 2026-09-25) — Daniel applies, agents never do. Tables: profiles
  (+ `dev_mode`, AE), generations, describes, bulk_batches/items, templates, carousels,
  carousel_slides, atlas_keys, motion_boards, characters (+ `default_outfit_id`, AD) +
  character_assets (AB; roles face / body / expressions since AD), wardrobe_items (AD), credit_*
  (+app_settings). models/model_items/uploads
  DROPPED (Z4, 2026-08-13); import_accounts/jobs/items DROPPED (Z5, 2026-08-18). `templates.detailer`
  column exists but is unused, and so (since 2026-09-24) do the SKY-era `templates.wan_hf_url` /
  `wan_strength` and the `bulk_items` pair columns. Wan 3.0 rows live in `generations`;
  `generations.character_id` (AB) links a video to its character and `bulk_items.params` (AC) holds a
  Bulk Wan clip's data.
- **R2**: bucket `realstagram` at storage.realstagram.ai. Prefixes: generations/ (Wan 3.0 mp4s too, as
  `…/output_0.mp4`), uploads/, carousels/, describe-inputs/, characters/ (2026-09-25:
  `{user}/{character}/refs|wardrobe|backgrounds/…` and the character's videos,
  `…/videos/{generationId}/output_0.mp4`; since 2026-09-25b new uploads there are `refs/` only),
  wardrobe/ (2026-09-25b: `{user}/outfit|background/…`, the account-wide library). imports/ +
  preserved/ wiped 2026-08-18.
  Carousel slides are ~2.8MB JPEGs named .png.
- **Cloudflare image transforms**: quota blew Aug 2026 (`cf-resized: err=9422` → tiles fell back to
  multi-MB originals = "everything slow"). Daniel bought **Images+Stream Bundle basic 2026-08-13** —
  transforms now paid and working. Hosted-Images/Stream parts of the bundle are unused (media on R2).
- **Crons** (Vercel Hobby = exactly 2, daily-only or deploy REJECTED): `/api/cron/reconcile` 04:00
  (settles Wan 3.0 rows too; since 2026-09-25 time-boxed — each user's sweep gets a share of the 60 s,
  users that no longer fit are `deferred` to the next run), `/api/cron/carousels` 04:30.
- **Deploys**: push to GitHub main (`workordie/realstagram`, origin is SSH) → Vercel. TWO known
  failure modes: (1) Vercel silently drops push events — remedy: empty commit; (2) Vercel REJECTS
  deploys whose commit author email isn't valid — identity must be
  `DanielBartolic <daniel.bartolic@gmail.com>` (set globally 2026-08-13 after a placeholder email
  blocked a day of deploys). Verify a deploy landed: grab the `/login` etag before pushing, watch it
  change (`curl -sI https://www.realstagram.ai/login`). `/models` and `/imports` both 307 → `/`.
- **Payments**: frozen (`PAYMENTS_ENABLED=false`); NOWPayments intact; Stripe is the chosen future
  rail. Billing display = real dollars ($0.00044/GPU-s). Describes still display the flat
  `EST_DESCRIBE_USD` $0.01 per call (the Grok-era note "Describe under-charges ~2.5× on output tokens"
  predates Gemini); each Describe row now stores its real cost in `describes.usage.usd` — reprice from
  it before payments ever turn on.

## Dev environment (this machine)
- Node 22 via **nvm** (no system node; every shell needs `. ~/.nvm/nvm.sh` unless profile loaded).
- Dev server: `npm run dev -- -p 3005` (port 3005 is the convention). If Turbopack panics with
  "Next.js package not found": `rm -rf .next node_modules && npm ci` fixes it.
- `.env.local`: its `SUPABASE_SERVICE_ROLE_KEY` read the DB fine on 2026-09-24 (`scripts/caption-ab.mts`
  pulled `bulk_items` with it; on 2026-08-29 the API had rejected it as stale); R2 S3 creds work. It holds
  `OPENROUTER_API_KEY` and no `ATLAS_WEBHOOK_BASE_URL` (local Atlas jobs settle by polling); its
  `GROK_API` / `RUNPOD_SKY_ENDPOINT` lines are dead.
- Git (local refs, 2026-09-25): `origin/main` = `d484950` (2026-08-29); `main` is 3 commits ahead —
  `1b7e1e2` the 2026-09-24 release, `0ca5d6b` Wan pricing per resolution, `9dc414c` the REPORT
  live-run lines — committed, NOT pushed (the push waits for `OPENROUTER_API_KEY` in Vercel and
  Daniel's word; `git status -sb` shows whether it has gone). The 2026-09-25 release (with the
  wardrobe and dev mode) is uncommitted in the working tree on top of `9dc414c`; its new files stay
  untracked until that commit:
  `docs/CHARACTERS_BULK_WAN.md`, `supabase/phase-ab-characters.sql`, `supabase/phase-ac-bulk-wan.sql`,
  `src/app/(app)/characters/`, `src/app/api/characters/`,
  `src/app/api/bulk/{batch,analyze,generate}-wan/`, `src/components/characters/`,
  `src/components/studio/WanSlot.tsx`, `src/lib/bulkKind.ts`, `src/lib/bulkWan.ts`,
  `src/lib/characters.ts`, `src/lib/charactersServer.ts`, `src/lib/wanStart.ts`, `src/lib/wan/label.ts`;
  the wardrobe's `supabase/phase-ad-wardrobe.sql`, `src/app/api/wardrobe/`,
  `src/components/ui/WardrobeFinder.tsx`, `src/lib/{apiCall,wardrobe,wardrobeServer,useWardrobe}.ts`;
  dev mode's `supabase/phase-ae-dev-mode.sql`, `src/app/api/account/` (the dev-mode route),
  `src/lib/devModeServer.ts`, `src/lib/useDevMode.tsx`. Last gates: the slices' (NOTES.md) and a re-run for this refresh — `npx tsc --noEmit` clean,
  `npm run lint` 0 errors (40 old warnings), `npm run wan:golden` 6/6,
  `npx tsx scripts/wan-sync.mts --check` in sync.
- Uncommitted on purpose: `workflows/krea2_raw_i2i.json` (`er_sde`→`erw_sde`, an invalid sampler
  name; dormant since callers always send a sampler; Daniel's to revert or keep) + `next-env.d.ts`.
  Untracked on purpose: `design/`, `opus5-changes/`, `.claude/`, `workflows/MODELS.md`,
  `workflows/krea2_faceswap_raw.json`. Untracked scratch of unknown purpose (Aug 22–28, Daniel's):
  `workflows/krea2_raw_i2i_simple.json` (10-step recipe template, nothing loads it),
  `UPDATED_KREA_WORKFLOW_API.json` + `aria-i2i-runpod-payload.json` (an "aria" LoRA i2i test at
  denoise 0.67), `grok-metaprompt-aria.txt` + `grok-request-aria.json` (a scene-recreation captioner
  prompt for a character LoRA).
- `opus5-changes/`: STANDING RULE — every Opus change gets an entry + patch for Fable's review
  before it ships. All entries before the Wan 3.0 release are reviewed and shipped (`8419a98`,
  `73bce7e`, `93a83d1`, `35deb93`). `2026-09-24-wan30/NOTES.md` holds the Wan 3.0 slices (A core,
  B server, C Studio UI, D polish, E docs, F per-resolution pricing), gated by Fable; their code is
  committed locally (`1b7e1e2`, `0ca5d6b`), not pushed. `2026-09-25-characters-bulk-wan/NOTES.md`
  holds the Characters · Bulk Wan slices (G foundation, H Characters UI + Studio picker, I Bulk Wan
  server + engine + its round 2, J Bulk Wan UI + Board + Costs + its follow-ups, K docs), gated by
  Fable; `2026-09-25b-wardrobe/NOTES.md` the wardrobe (W1–W3) and `2026-09-25c-dev-mode/NOTES.md` dev
  mode (DM1–DM2). Their code is uncommitted. Never staged.
- Known stale bits: code comments still naming Luna as the carousel planner
  (`carousels/retry/route.ts`, `bulkCarouselCore.ts`, `carouselEngineCore.ts`, `CarouselNext.tsx`,
  `credits.ts`, `pricing.ts`); `/api/cron/reconcile`'s header comment says Vercel runs it "every 10
  minutes" — `vercel.json` runs it daily at 04:00. (The old-SKY-batch reuse toast listed here before is
  fixed: it says "videos now run on Wan 3.0 in the Studio Video tab".)

## Open / parked
- **Cybersecurity pass**: Daniel's call for the 2026-08-29 session; no commit came from it before the
  Wan 3.0 release — ask Daniel where it stands.
- **Characters · Bulk Wan · wardrobe · dev mode after the release (2026-09-25)**: phase-ad and phase-ae
  are applied, phase-ab and phase-ac too (Fable's DB checks). Before the commit (the dev-mode plan's §6):
  the gates on the merged tree, the click-throughs that waited on the migrations (W2 part B, W3 pass
  2, DM2's toggle walk) and the `fable-e2e` check (no toggle; `POST /api/account/dev-mode` and `POST
  /api/generate` → 403) — none recorded as run yet. Then Gate 4 (the plan's
  Verification: paid runs in the UI on Daniel's word — one Studio video with a character ≈ $0.61, one
  Bulk Wan batch of 2 clips with analysis on ≈ $1.25 + $0.02; Fable checks the rows, R2, the monitor,
  History, Costs, Reuse, a reload mid-batch and the cancel path) fills the two `Live:` lines in that
  section; ONE commit of the whole stack on Daniel's word; push with the 2026-09-24 commits once `OPENROUTER_API_KEY` is in
  Vercel. Open points: the end of the 2026-09-25 section and `docs/TO_IMPLEMENT.md` §4.
- **Wan 3.0 after the 2026-09-24 release**: Gate 3 ran on 2026-09-24 (row `b8523a0d`, the live-run
  lines in that section). Bulk Wan mode and Board bundles → videos shipped 2026-09-25; left in
  `docs/TO_IMPLEMENT.md` §4: an Analyze-only cost record, the handoff §9 vague-changes prompt tweak
  (Daniel's OK) and the 2026-09-25 follow-ups. Open questions from the 2026-09-24 slices (NOTES.md):
  ⌘⏎ also starts a paid Wan job from the Video tab; more people than the clip has → Gemini leaves one
  without a target and the UI blocks;
  `Gallery.tsx` labels a failed Wan card "refunded" (nothing was charged); History's `GenRail` shows
  the credit unit for every completed row in credits mode, Wan included; `uploadMedia`'s size/type
  limits (the 200 MB clip cap is ours), the real output sizes and Atlas's real status strings for a
  cancelled/expired prediction are unseen. (Slice D fixed the duplicate card during Generate and
  credits-mode History `dayCost` for Wan rows.)
- **14-day retention**: designed (`docs/RETENTION_14D_PLAN.md`), PARKED again 2026-08-13. Scope:
  carousels undecided (Library no longer exists). Rollout order in the doc is critical.
- **Stripe payments**: future work; invite-only launch doesn't block on it.
- `docs/TO_IMPLEMENT.md`: items 0 (silent video) and 1 (WAN LoRAs) shipped and are moot since SKY
  left (history only); what's left there is retention (§2), small items (§3) and the Wan 3.0 items
  (§4 — Bulk Wan mode and Board bundles → videos done 2026-09-25; the rest and the 2026-09-25
  follow-ups open). Face-detailer t2i port DROPPED with the detailer.
- Drop-12 design round two queued (`design/NOTES-12-FOR-DESIGNER.md`); hueless sigma chart awaits
  designer verdict. `design/consistency/walker.mjs` has stale `/Users/danielbartolic/` paths.
- The "big plan feature" Daniel mentioned 2026-08-13 (wanted before big content production) is
  still unspecced.

## How to work here (Daniel's conventions)
- Terse, direct; short answers when he asks short questions. He reads diffs, not summaries.
- Never commit `.env*`; server-only keys never `NEXT_PUBLIC_`. Hand him migration SQL — never apply.
- Workflow JSON templates are the ComfyUI specialist's domain — re-copy when given, don't hand-build.
- **Originals are sacred**: full-quality media always preserved and downloadable; only previews
  downscale. No lossy re-encoding of stored masters (decision 2026-08-13).
- Worker/RunPod changes ship only via Daniel's build box + the rollout dance above; log any live-state
  change (DB writes, endpoint edits) in the phase doc or `opus5-changes/`.
- **Wan 3.0 wording is Daniel's, copied verbatim**: change it in the WAN3.0 folder and re-sync (the
  `src/lib/wan/templates.ts` header), never by hand here; `npm run wan:golden` must stay 6/6. A real
  Wan generation costs money on the user's Atlas key — run one only on Daniel's word (a Bulk Wan batch
  is one per clip, plus ≈ $0.01 of Gemini per clip with the analysis on).
- Read order for a cold start: this file → `CLAUDE.md` → the specific doc for the task.
