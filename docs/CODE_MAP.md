# Code map — where things live (read this before touching code)

One page for an agent starting cold. Paths are from the repo root. Checked against `main` at 44e5e83 on 2026-11-19.
When you move or add something a future agent would look for, fix the line here in the same commit.

## How to read this repo cheaply
- **Don't read `REPORT.md` or `docs/CHANGELOG.md` in full** (1 600 and 1 400 lines of history). The first ~40 lines of
  REPORT.md are the current state; that is enough.
- **File headers are changelogs.** Most files open with 10–40 lines of `//` history (slice codes like `LB6`, `TM1`, `PK1`,
  quotes from Daniel). Skip to the first `import`/`export`. The code below the header is ordinary.
- **Slice codes** in comments and commits (`SR7`, `LB5`, `EM4`, …) map to `docs/changes/<date>-<name>-<code>.md`;
  `ls docs/changes | grep -i <code>` finds the reasoning in one page.
- **Pattern used everywhere:** a thin `page.tsx` → one big client component in `src/components/<area>/` → a pure
  `*Model.ts` / `*View.ts` next to it (logic, testable) → reads go **straight to Supabase from the browser** (RLS =
  select-own, `src/lib/supabase/client.ts`) → writes go through **`/api/*` routes** that use the service role
  (`src/lib/supabase/server.ts` `createAdminClient`) and gate with `src/lib/apiRoute.ts` (`requireUser` /
  `requireActiveUser`, team role, kill switch).
- `src/middleware.ts` gates every request (session, cross-site write refusal `src/lib/crossSite.ts`, legacy-host 308).
  Machine paths (webhooks, MCP, crons, tick, trending push) are exempt — the list is in `crossSite.ts`.
- `src/app/(app)/layout.tsx` = the logged-in shell (server): user, provider-key states, team seed → `components/shell/AppShell.tsx`.

## Navigation (what the person sees → where it is)
Top strip, `src/components/shell/dest.ts` (`STRIP_GROUPS`): **Feed** · **Create** (Studio, Edit, Carousel, Blueprints, Tutorials) · **Media** (Characters, Saved, Library, History, Trash) · **Playground** · **Trending Hub**. Account menu (`shell/AccountMenu.tsx`): Costs
(`/credits`), Settings, Library, theme. Not in the strip: `/runs` (redirects to /history), `/` (redirects to /feed), `/workflows` and `/workflows/*` (308 to /studio; the editor was removed 2026-11-19). `/reviews` and
`/agent` redirect to /history (the Reviews board was removed 2026-11-19; its `reviews` table stays, unread).

## Sections
Tables are Supabase (`public.*`). "Docs" = the contract to read before a real change in that area.

| Section · URL | Page → main component | Logic / lib | API routes | Tables | Docs |
|---|---|---|---|---|---|
| **Feed** `/feed` | `app/(app)/feed/page.tsx` → `components/feed/FeedNext.tsx` | `feed/useJobsFeed.ts`, `feedItems.ts`, `lib/jobs.ts` (row shape `ROW_COLUMNS`), `lib/poster.ts`, `lib/thumb.ts` | `export/zip`, `reconcile`, `swap/status`, `workflows/runs` | `generations` (the outputs table, read direct), `workflow_runs` | REDESIGN_2026-09, HAIRLINE_2026-10 |
| **Studio** `/studio/images` + `/studio/videos` (CS1, 2026-12-01, the designer's handoff: one page, Image \| Video (\| Blueprint, CS4: its own row below), results feed above, docked composer below; `/studio` opens the last used) | `studio/images/page.tsx`, `studio/videos/page.tsx` → `components/studio/create/StudioRoute.tsx` → `CreateStudio.tsx` (`useComposer` the draft / settings / price / Generate / "Use these inputs", `PicGrid`, `TagPrompt` the chips + @ menu over `ChipText` (the chip text box both boxes share), `create.css`; the feed is `FeedNext` with its `studio` prop; CS2 the helper box, left of the composer: `helper/HelperBox.tsx` = the tools list `HELPER_TOOLS` (one entry per tool: tab, panel, folded lines), `helper/PromptTool.tsx` (Prompt), `useHelper.ts` (its draft, models, templates, the call), `LlmMenu.tsx`, `TemplateText.tsx`, `TemplatesDialog.tsx`, `helper.css`; CS3 Keyframe `helper/KeyframeTool.tsx` + `useKeyframe.ts` (stills from `blueprints/frame`), Cut-out and Depth `helper/ImageTool.tsx` + `useImageTool.ts`, the box's state `helper/useHelperBox.ts`, `calls.ts` (start / poll a helper run), `store.ts`, `toolIcons.tsx`; the filmstrip `components/ui/useFilmstrip.ts`) — tags `lib/studio/tags.ts`; the helper's pure logic `lib/studio/helper.ts` (slots @N / {{look}} / {{note}}, the five built-ins in the reel recipe's words, the one-step llm definition), its templates `lib/studio/helperTemplates.ts` (server); the picture tools `lib/studio/helperTools.ts` (pure: models, drafts, stamps, the tray); reused from `components/studio/play/`: `EnginePicker`, `PickSheet`, `ShapePicker`, `useStudioRuns`, `useMediaSize`, `shared.tsx`; `TemplatePicker`, `TemplatesPage` = /studio/templates and `useTemplates` stay for Edit and the templates page; the Playground's settings rows — `panelOf`, `InputsPanel`'s `Setting`); Carousel = `/studio/carousel` (Create menu; CR1: its own page `studio/carousel/page.tsx` → `CarouselMode.tsx` + `carousel.css`, the Image Studio's look) | `lib/studio/play.ts` (the draft, the `params.studio` stamp, `openedDraft`, the template rules), `lib/studio/templates.ts` (ST2 prompt templates, server) | `workflows/run-definition`, `studio/templates`, `studio/helper-templates` (CS2), `models?providers=openrouter&kind=llm`, `trending`, `studio/clip`, `blueprints/frame`, `video/trim`, `models/estimate` | `workflow_runs` (`params.source` "studio"), `generations`, `workflow_presets` (`workflow_slug` "studio:prompt" = a prompt template; `values.prompt`, `values.characters` = its character tags, ST2c; `values.engines` = its engine families, TE1; `values.kind` = "image" | "video", the Studio it belongs in, TE2 — `lib/studio/templateKind.ts`; "studio:helper" = a helper template, CS2: `values.text` / `needs` / `examples` / `builtin`; `values.hidden` = a default the account deleted, CS2b); a helper call = a one-step llm run stamped `params.studio.page` "helper" (kept out of the feed); a Cut-out / Depth run = the model's one-step Atlas run stamped `params.studio` { page "helper", tool, model, input } (CS3) | STUDIO_PLAYGROUND (`docs/changes/2026-11-26-studio-playground.md`) |
| **Edit** `/edit` (ED1, 2026-11-27: draw on a picture, then an image-edit model) | `app/(app)/edit/page.tsx` → `components/edit/EditPage.tsx` (`MarkCanvas` the drawing tools, `Compare` the before / after line, `render.ts` paints the marks on the full-size copy, `useFit`); reuses the Studio's `PickSheet`, `TemplatePicker`, `ShapePicker`, `useStudioRuns("edit")`, `shared.tsx` | `lib/edit/edit.ts` (the models list `EDIT_MODELS`, the marks, the draft, the stamp `page: "edit"`, `MARKS_LINE`) | `workflows/run-definition`, `upload/presign`, `models/info`, `models/estimate`, `studio/templates` | `workflow_runs` (`params.studio.page` "edit"), `generations` | `docs/changes/2026-11-27-edit-page.md` |
| **Studio, old modes** `/studio/[wan\|seedance\|image\|carousel]` (no longer linked from /studio; removal pending) | mode → `studio/StudioPage.tsx` → `VideoMode` / `ImageMode` / `bulk/BulkMode` (carousel: its own page since CR1) | `studio/useStudio.ts` (+`studioView.ts`, 2 100 lines), `useImage.ts`, `useCarousel.ts`, `lib/studio/prepare.ts`, `lib/wan/**` (Wan prompts — **Daniel's wording, golden-locked**), `lib/seedance/**`, `lib/carousel/**` | `studio/prepare`, `studio/clip`, `models/run`, `workflows/runs/[id]`, `trending`, `trending/copy` | `generations`, `workflow_runs`, `bulk_batches`, `bulk_items`, `carousel_slides` | STUDIO, CHARACTERS_BULK_WAN, CAROUSELS, BULK_CAROUSELS, WAN30_PORT, SEEDANCE25_PORT |
| **Playground** `/playground`, `/playground/[...id]`, `/playground/runs` (every Playground run, PR1) | `components/playground/Catalog.tsx`, `ModelPage.tsx`, `LlmModelPage.tsx`, `RunsPage.tsx` + `usePlaygroundHistory.ts` | `lib/models/**` (`catalog.ts` + `catalog.snapshot.json`, `unified.ts`, `run.ts`, `quote.ts`), `lib/workflows/llmCatalog.ts` | `models`, `models/run`, `models/estimate`, `models/info`, `models/favourites` | `model_prices`, `model_favourites`, `generations` | MODELS |
| **Blueprint mode** `/studio/blueprint` (CS4, 2026-12-01, handoff 9: the Studio's third tab — one blueprint on many reels with one character = a batch; `/blueprints` redirects here, keeping `?reels=&for=` from Trending's / Saved's Select) | `studio/blueprint/page.tsx` → `components/studio/blueprint/BlueprintMode.tsx` (the line under the bar, the Reels row, check rows, chips, Run for N) + `useBlueprintMode.ts` (the draft in the browser, the batch read / polled, ticks, presses, the hand-off) + `blueprint.css`; the switch `components/studio/create/StudioKinds.tsx` | `lib/blueprintMode/spec.ts` (the blueprints: steps grouped into checks and chips; what a press runs and where it stops), `view.ts` (pure: a batch → rows, tiles, words, Run for N and its price), `pictures.ts` (pure: her pictures each check sends, what is missing, the words; expressions = her Expressions picture, else her Faces template), `server.ts` (start inputs, read a batch, the list, OK, run a check; `ensurePictures` at each press); the reel recipe `lib/reels/**` + `lib/recipes/reel.ts`; `continueItems` in `lib/workflows/cancel.ts`; the old test page's shared leftovers: `lib/blueprints/model.ts` (model-input helpers), `lib/blueprints/index.ts` (daily models), `components/blueprints/{bits,FramePicker,PromptBox,useTries}`, `blueprints.css` | `blueprints/batches` (GET list + prices, POST start), `blueprints/batches/[id]` (+ `/ok`, `/run`), `workflows/runs/[id]` (DELETE = leave a reel out), `studio/clip`, `blueprints/frame` | `workflow_runs` (`params.source` "batch", `params.batch` { v, blueprint, settings }; a child per reel: `params.label`, `params.ok` = the checks OK'd, `stop_after`), `workflow_steps` | `docs/changes/2026-12-01-blueprint-mode.md` (BLUEPRINTS = the old test page, history) |
| **Tutorials** `/tutorials` (TU1, 2026-11-30: a recipe shown on one real run, every step, read-only; Create › Tutorials) | `app/(app)/tutorials/page.tsx` → `components/tutorials/TutorialsPage.tsx` + `tutorials.css` | `lib/tutorials/{types,index,ariaReel,carouselSwap}.ts` (a tutorial is plain data, all shown on the one page; `ariaReel.ts` = run 6d5019ed's prompts, answers, settings and files, made from a read of its rows; `carouselSwap.ts` = carousel test 2, source 2) | — (none: the page reads no API) | — | changes/2026-11-30-tutorials-tu1 |
| **Workflows engine** (no page: `/workflows` redirects to /studio) | — | the runs: `lib/recipes/**` (`runtime.ts` runTask / runRecipe, `batch.ts`, one file per recipe); `lib/workflows/**`: `rows.ts` (the run and step rows: read, write, settle, cost), `nodes/*` (model · llm · gpu=runpod · character · template · script · measure · media = ffmpeg on the worker), `builtins/*` (the built-in workflows Studio uses: video, seedance, image, imageEdit, carousel, upscale), `store.ts`, `tick.ts`, `worker.ts`, `cancel.ts`, `settleHook.ts`, `client.ts` (browser calls), `modelNames.ts` | `workflows/*` (GET the built-ins, run a `builtin:<slug>`, run-definition, runs, presets, tick; no authoring) → one file `app/api/workflows/_lib/handlers.ts` | `workflows`, `workflow_runs`, `workflow_steps`, `workflow_presets` | WORKFLOWS, WORKFLOWS_RAW, WORKER |
| **Reels** (RL1, 2026-11-30: the approved reel recipe, one click; no page yet) | — | `lib/reels/{prompts,definition,workflow}.ts` (the words · the outline · the validated outline), `lib/recipes/reel.ts` (the steps), `lib/workflows/nodes/media.ts` (ffmpeg: trim + caption blur, frame, 1×4 export); `scripts/reels-run.mts` (the launcher: one run per reel, all at once), `scripts/reels-golden.mts` | — (runs through `workflows/*`) | `workflow_runs`, `workflow_steps` | changes/2026-11-30-reel-pipeline-rl1 |
| **Characters** `/characters`, `/characters/[id]` | `components/characters/Characters.tsx`, `CharacterPage.tsx` (References, Templates, Turn, Voice tabs) | `lib/characters.ts` (client), `lib/charactersServer.ts` (1 250 lines), `lib/characterSlots.ts` (the 18 reference slots), `lib/swap/sheet.ts`, `lib/imageEdit/sheet.ts` | `characters`, `characters/assets`, `characters/roles`, `characters/uses`, `trending/agency-names`, `trending/voices` | `characters`, `character_assets`, `character_agency_names` | CHARACTER_REFERENCES, `scripts/references/` |
| **Saved** `/saved` | `components/saved/SavedPage.tsx` | `lib/saved/{store,model,trash,trashModel,route}.ts` | `saved/folders`, `saved/items`, `saved/trash`, `saved/trash/restore` | `saved_items`, `saved_folders` (+ soft-delete on `generations`) | SAVED |
| **Library** `/library` (references: clothes, backgrounds, props) | `components/library/LibraryPage.tsx` → `LibraryBody.tsx` | **called "wardrobe" in code**: `lib/wardrobe.ts`, `wardrobeServer.ts`, `wardrobeLinks.ts`, `wardrobeUses.ts`, `wardrobeDescribe.ts`; `library/libraryModel.ts` | `wardrobe`, `wardrobe/links`, `wardrobe/uses`, `upload/presign` | `wardrobe_items`, `wardrobe_folders`, `wardrobe_uses` | LIBRARY |
| **Trash** `/trash` (everything deleted, 30 days) | `app/(app)/trash/page.tsx` → `components/trash/TrashPage.tsx` | `lib/trash/{model,store}.ts` (`trashDelete` — every delete of a picture, character, reference, Saved folder / save goes through it) | `trash`, `trash/restore` | `trash_items` (+ the Feed's `generations.trashed_at`) | TRASH |
| **History** `/history`, `/history/[run]/[item]` | `components/history/HistoryPage.tsx`; one run → `history/run/RunView.tsx` | `history/historyModel.ts`, `useHistoryData.ts`, `useHistoryRuns.ts`; still imports the old `components/runs/runModel.ts` | `history/note`, `history/sent`, `workflows/runs/[id]` | `generations`, `workflow_runs`, `workflow_steps` | — (UI notes in HAIRLINE_2026-10) |
| **Trending Hub** `/trending` (Adam's agency feed) | `components/trending/TrendingPage.tsx` (+`TrendingGrid`, `TrendingProfiles`, `TrendingReels`, `RecreateSheet`, `panel/`, `copy/`) | `lib/trending/**` (`store.ts` the mirror store, `webhook.ts`, `mirror.ts`, `copy*.ts` copying a reel into our storage, `hub*.ts` the Trend Hub OAuth + calls, `live.ts` realtime ring) | `trending`, `trending/*` (14 routes), `trending/webhook` (Adam's push in), `agency/*` (OAuth connect) | `trending_items`, `trending_profiles`, `trending_highlights`, `trending_sync`, `trending_account_types`, `trending_model_briefs`, `trending_copies`, `copy_jobs`, `source_marks` | TRENDING, TRENDING_HUB_PLAN, `docs/agency/` |
| **Settings** `/settings` | `components/settings/SettingsPage.tsx` — **its boxes live in `components/costs/`** (`KeysBox`, `MembersBox`, `HubConnectBox`, `ConnectPanel`) | `lib/providerKeyStore.ts`, `providers.ts`, `team.ts`, `teamStore.ts`, `memberCap.ts`, `accountEvents.ts` (who-did-what log), `mail.ts` (Resend) | `account/*` (keys, key-balances, members, switch, profile, events, api-tokens), `agency/*` | `profiles` (`account_id` = the team), `account_members`, `api_tokens`, `app_settings` | SETTINGS, TEAM, PROVIDER_KEYS |
| **Costs** `/credits` | `components/costs/CostsNext.tsx` | `lib/credits.ts`, `pricing.ts`, `useSpend.ts`, `useKeyBalances.ts` | `credits/checkout` (payments off), `account/key-balances` | `credit_transactions`, `credit_packs`, RPCs `claim_spend` / `settle_spend` / `release_spend` | CREDITS |
| **Search** ⌘K | `components/shell/Palette.tsx`, `components/search/` | `lib/search/**` | `search` | many (read) | — |
| **Auth** `/login` `/signup` `/reset` `/welcome` | `components/auth/*` | `lib/loginLookup.ts` (sign in by name), `firstPassword.ts` | `auth/sign-in`, `auth/forgot` | `profiles` | TEAM |
| **MCP connector** (Claude drives the app) | — | `lib/mcp/server.ts` + `lib/mcp/tools/*.ts` (84 tools; `workflows.ts` 1 830 lines) | `mcp/[token]` | via the libs above | MCP, MCP_CHEATSHEET |

## Shared pieces
- **The design kit** (DS1): `docs/DESIGN.md` — the corners, heights, title row and colours every page uses, as tokens at
  the top of `src/app/hairline.css` (`--r-*`, `--h-*`, `--m-green/blue/amber/red`). A page's CSS uses the tokens, never its own numbers.
- **Dropping pictures on an area** (DD1): `components/ui/useMediaDrop.tsx` (`useMediaDrop`, `DropHint`, `uploadPics`) +
  `lib/mediaDrop.ts` (`readDrop`, `PIC_DRAG_TYPE`, `dragPicProps`). Use it for any new area that takes pictures.
- **The 480p warning** (LR1): `lib/models/lowRes.ts` (the rule) + `components/ui/lowResConfirm.ts` (`lowResOk`). Call it
  before any new place sends a video with a resolution.

## How a generation flows (the one path to understand)
1. UI (Studio mode, Playground Run) → `POST /api/workflows/runs` (or `/api/models/run`)
   → `handlers.ts` → `lib/workflows/store.ts` writes `workflow_runs` + `workflow_steps`.
2. `store.createRun` stamps the recipe (`params.recipe`: every built-in Studio mode — video, seedance, image,
   image-edit, carousel, upscale — each item of a "Run all" batch, and the Playground's unsaved one-step runs: `one`;
   anything else → 400 "This workflow has no recipe."), then `wakeRun` → Trigger.dev task **`workflow-run`**
   (`src/trigger/workflowRun.ts` → `lib/recipes/runtime.ts` runTask): the recipe in `src/lib/recipes/` runs step by
   step (`docs/RECIPES.md`, `docs/WORKER.md`). It is the only path: without `TRIGGER_SECRET_KEY` the run route answers
   503. The minute tick `POST /api/workflows/tick` (Supabase `pg_cron`/`pg_net`) only wakes stuck runs and ends runs of
   the old engine. Saved workflows no longer start: the run route and the MCP's run_workflow / run_preset take a
   `builtin:<slug>` only (an unsaved one-step definition still runs through run-definition).
3. A node starts a provider job, always on the **acting account's own key** (`lib/providerKeyStore.ts`; missing key → 428):
   - **Atlas Cloud** `lib/atlas.ts` — video/image models (Wan 3.0 `lib/wanStart.ts`, Seedance, Nano Banana, upscale `lib/upscaleStart.ts`).
   - **OpenRouter** `lib/openrouter.ts` — the `llm` node, clip analysis, swap prompt writer (`lib/swapPrompt.ts`).
   - **RunPod** `lib/runpod.ts` — the `gpu` node, the Qwen 2.1 face swap (`lib/swapStart.ts`; worker repo `~/Projects/qwen21-bfs-worker`, Mac only).
4. The provider calls back: `/api/webhooks/atlas` (→ `lib/atlasWebhook.ts`, `wanSettle.ts`) or `/api/webhooks/runpod`
   (→ `swapSettle.ts`). Settling **copies the output to R2** (`lib/r2.ts`, paths `lib/storagePath.ts`; public host
   `storage.ascensuslab.com`, `lib/media.ts` `isOwnStorageUrl`) and writes the `generations` row → `settleHook.ts` wakes
   the run. Missed webhooks: `/api/reconcile` and the daily `/api/cron/reconcile` (`vercel.json`).
5. Feed / History read `generations` + `workflow_runs` directly (Realtime: `lib/useUserRowsChannel.ts`).

Other Trigger tasks (`src/trigger/`): `trending-mirror-hourly`, `trending-reconcile-daily`, `trending-copy`,
`model-prices-daily`, `hello` (smoke). Vercel crons: `/api/cron/reconcile` 04:00Z, `/api/cron/backup` 03:30Z.

## Run, check, ship
- **Install:** `npm ci` (Node 24 in CI). Env names the app reads: `grep -rhoE "process\.env\.[A-Z0-9_]+" src | sort -u`.
  Values live only in `.env.local` on the Mac (never commit, never print). A cloud thread has no env, so it can type-check,
  lint and run goldens but cannot run the app against production.
- **Gates** (the full list and walk rules are in `CLAUDE.md` → "Gates"): `npx tsc --noEmit` · `npm run lint` ·
  `npm run wan:golden` (must stay 7/7, byte-identical) · the goldens for what you touched (`npm run` lists ~70;
  names match the area, e.g. `saved:golden`, `workflows:golden`, `trending-*`) · `npm run build`.
- **Generated files — regenerate, don't hand-edit:** `lib/workflows/builtins/scripts.generated.ts`
  (`npm run workflows:scripts`), `lib/seedance/texts.generated.ts` (`npm run seedance:texts`), model/LLM catalogs
  (`npm run models:sync`, `npm run llm:sync`).
- **Ship:** a push to `main` = production. `.github/workflows/deploy.yml` deploys Vercel, and the Trigger worker only if
  `src/lib/`, `src/trigger/`, `trigger.config.ts` or `package-lock.json` changed. Pushes touching only `docs/`, `*.md`,
  `supabase/`, `scripts/ops/` deploy nothing. **The Action runs no tsc / lint / goldens** — the gates are on you.
  `git pull --rebase origin main` right before pushing; Adam's agent pushes to `main` too (`docs/WORKING_TOGETHER.md`).
- **Every slice** adds `docs/changes/<date>-<slice>.md` (one page) and one `docs/CHANGELOG.md` entry, committed with the code.
- **Schema:** `supabase/schema.sql` is the base; changes are `supabase/phase-*.sql` and the dated folders
  (`switch-2026-10/`, `team-2026-11/`, `one-storage-2026-11/`), each idempotent with the "FOR DANIEL TO REVIEW AND RUN"
  header. Only Daniel's agent applies them, on his word. No migration tool, no ordering beyond the letters.

## Where else things are
- `scripts/` — goldens (`*-golden.mts`, pure tests with fake DBs), ops (`scripts/ops/`), references tooling, catalog syncs.
- `archive/` — frozen history, never edit. `docs/TO_IMPLEMENT.md` — parked features. `docs/BRAND.md` + `lib/brand.ts` — brand is env-driven.
- **Only on Daniel's Mac** (not in git): `opus5-changes/` (briefs and logs; content pipeline notes in
  `opus5-changes/2026-11-12-content/` PIPELINE.md, RULES.md, GAPS.md), `design/` (incl. the deploy check
  `design/showcase/prod-api-session-check.mjs`), `.env.local`, `.env.fable`.
- Branches: `krea2` is paused work (Krea 2 LoRAs). `pk1` and `pv1` are **already merged and live** — leftover branches.

## Fragile or messy (know before you change)
- **Waking is the whole engine:** a run moves only in its task; a missed wake waits for the tick's stuck net (10 min).
  A change to waking, claims or settling: `docs/WORKER.md`, `npm run workflows:worker:golden`.
- **Giant files:** `studio/studioView.ts` 2 150, `mcp/tools/workflows.ts` 1 830, `library/LibraryBody.tsx` 1 520,
  `studio/useStudio.ts` 1 450, `studio/VideoMode.tsx` 1 410,
  `charactersServer.ts` 1 260, `api/workflows/_lib/handlers.ts` 1 000. Grep inside them; don't read them whole.
- **"Library" means two things:** the Library page (= `wardrobe_*` tables and `lib/wardrobe*.ts`) and the folder
  `components/library/`; `lib/workflows/client.ts` `getLibrary` is only the list of built-in workflows and presets.
- **Misplaced code:** Settings' boxes live in `components/costs/`; History still depends on the retired `components/runs/`;
  `package.json` is still named `realstagram-scaffold`; storage paths/env names keep `realstagram` words on purpose (in-place rename).
- **Every Studio mode runs a built-in workflow** (`lib/workflows/builtins/`), so a Studio change is often an engine change.
- **No CI gates** (above) and two agents on `main`: a broken push goes live; fix forward or revert within 15 min.
- **Wan prompt text** (`lib/wan/**`) is Daniel's wording, locked by `wan:golden`; change only through a reviewed plan.

## Docs that disagree with the code
- None known (the 2026-11-19 list was fixed by the comment cleanup, `docs/changes/2026-11-19-comment-cleanup.md`).
  Code comments describe the code as it is now; the past lives in git and `docs/changes/`.
