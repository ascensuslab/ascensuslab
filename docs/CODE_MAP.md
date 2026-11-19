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
Top strip, `src/components/shell/dest.ts` (`STRIP_GROUPS`): **Feed** · **Create** (Studio, Playground, Workflows) ·
**Media** (Characters, Saved, Library, History) · **Trending Hub**. Account menu (`shell/AccountMenu.tsx`): Costs
(`/credits`), Settings, Library, theme. Not in the strip: `/reviews`, `/runs` (redirects to /history), `/` (redirects to /feed).

## Sections
Tables are Supabase (`public.*`). "Docs" = the contract to read before a real change in that area.

| Section · URL | Page → main component | Logic / lib | API routes | Tables | Docs |
|---|---|---|---|---|---|
| **Feed** `/feed` | `app/(app)/feed/page.tsx` → `components/feed/FeedNext.tsx` | `feed/useJobsFeed.ts`, `feedItems.ts`, `lib/jobs.ts` (row shape `ROW_COLUMNS`), `lib/poster.ts`, `lib/thumb.ts` | `export/zip`, `reconcile`, `swap/status`, `workflows/runs` | `generations` (the outputs table, read direct), `workflow_runs` | REDESIGN_2026-09, HAIRLINE_2026-10 |
| **Studio** `/studio`, `/studio/[wan\|seedance\|image\|carousel]` | `studio/page.tsx` → `components/studio/door/StudioDoor.tsx`; mode → `studio/StudioPage.tsx` → `VideoMode` / `ImageMode` / `CarouselMode` / `bulk/BulkMode` | `studio/useStudio.ts` (+`studioView.ts`, 2 100 lines), `useImage.ts`, `useCarousel.ts`, `lib/studio/prepare.ts`, `lib/wan/**` (Wan prompts — **Daniel's wording, golden-locked**), `lib/seedance/**`, `lib/carousel/**` | `studio/prepare`, `studio/clip`, `models/run`, `workflows/runs/[id]`, `trending`, `trending/copy` | `generations`, `workflow_runs`, `bulk_batches`, `bulk_items`, `carousel_slides` | STUDIO, CHARACTERS_BULK_WAN, CAROUSELS, BULK_CAROUSELS, WAN30_PORT, SEEDANCE25_PORT |
| **Playground** `/playground`, `/playground/[...id]` | `components/playground/Catalog.tsx`, `ModelPage.tsx`, `LlmModelPage.tsx` | `lib/models/**` (`catalog.ts` + `catalog.snapshot.json`, `unified.ts`, `run.ts`, `quote.ts`), `lib/workflows/llmCatalog.ts` | `models`, `models/run`, `models/estimate`, `models/info`, `models/favourites` | `model_prices`, `model_favourites`, `generations` | MODELS |
| **Workflows** `/workflows`, `/workflows/[id]` | `components/workflows/editor/Editor.tsx` (+`useEditorState.ts`, `graph.ts`, `Canvas.tsx`) | engine `lib/workflows/**`: `runner.ts` (advanceRun), `nodes/*` (model · llm · gpu=runpod · character · template · script · measure), `builtins/*` (the built-in workflows Studio uses: video, seedance, image, imageEdit, carousel, upscale), `store.ts`, `tick.ts`, `worker.ts`, `settleHook.ts`, `client.ts` (browser calls) | all `workflows/*` → one file `app/api/workflows/_lib/handlers.ts` | `workflows`, `workflow_runs`, `workflow_steps`, `workflow_presets` | WORKFLOWS, WORKFLOWS_RAW, WORKER |
| **Characters** `/characters`, `/characters/[id]` | `components/characters/Characters.tsx`, `CharacterPage.tsx` (References, Templates, Turn, Voice tabs) | `lib/characters.ts` (client), `lib/charactersServer.ts` (1 250 lines), `lib/characterSlots.ts` (the 18 reference slots), `lib/swap/sheet.ts`, `lib/imageEdit/sheet.ts` | `characters`, `characters/assets`, `characters/roles`, `characters/uses`, `trending/agency-names`, `trending/voices` | `characters`, `character_assets`, `character_agency_names` | CHARACTER_REFERENCES, `scripts/references/` |
| **Saved** `/saved` | `components/saved/SavedPage.tsx` | `lib/saved/{store,model,trash,trashModel,route}.ts` | `saved/folders`, `saved/items`, `saved/trash`, `saved/trash/restore` | `saved_items`, `saved_folders` (+ soft-delete on `generations`) | SAVED |
| **Library** `/library` (references: clothes, backgrounds, props) | `components/library/LibraryPage.tsx` → `LibraryBody.tsx` | **called "wardrobe" in code**: `lib/wardrobe.ts`, `wardrobeServer.ts`, `wardrobeLinks.ts`, `wardrobeUses.ts`, `wardrobeDescribe.ts`; `library/libraryModel.ts` | `wardrobe`, `wardrobe/links`, `wardrobe/uses`, `upload/presign` | `wardrobe_items`, `wardrobe_folders`, `wardrobe_uses` | LIBRARY |
| **History** `/history`, `/history/[run]/[item]` | `components/history/HistoryPage.tsx`; one run → `history/run/RunView.tsx` | `history/historyModel.ts`, `useHistoryData.ts`, `useHistoryRuns.ts`; still imports the old `components/runs/runModel.ts` | `history/note`, `history/sent`, `workflows/runs/[id]` | `generations`, `workflow_runs`, `workflow_steps` | — (UI notes in HAIRLINE_2026-10) |
| **Trending Hub** `/trending` (Adam's agency feed) | `components/trending/TrendingPage.tsx` (+`TrendingGrid`, `TrendingProfiles`, `TrendingReels`, `RecreateSheet`, `panel/`, `copy/`) | `lib/trending/**` (`store.ts` the mirror store, `webhook.ts`, `mirror.ts`, `copy*.ts` copying a reel into our storage, `hub*.ts` the Trend Hub OAuth + calls, `live.ts` realtime ring) | `trending`, `trending/*` (14 routes), `trending/webhook` (Adam's push in), `agency/*` (OAuth connect) | `trending_items`, `trending_profiles`, `trending_highlights`, `trending_sync`, `trending_account_types`, `trending_model_briefs`, `trending_copies`, `copy_jobs`, `source_marks` | TRENDING, TRENDING_HUB_PLAN, `docs/agency/` |
| **Settings** `/settings` | `components/settings/SettingsPage.tsx` — **its boxes live in `components/costs/`** (`KeysBox`, `MembersBox`, `HubConnectBox`, `ConnectPanel`) | `lib/providerKeyStore.ts`, `providers.ts`, `team.ts`, `teamStore.ts`, `memberCap.ts`, `accountEvents.ts` (who-did-what log), `mail.ts` (Resend) | `account/*` (keys, key-balances, members, switch, profile, events, api-tokens), `agency/*` | `profiles` (`account_id` = the team), `account_members`, `api_tokens`, `app_settings` | SETTINGS, TEAM, PROVIDER_KEYS |
| **Costs** `/credits` | `components/costs/CostsNext.tsx` | `lib/credits.ts`, `pricing.ts`, `useSpend.ts`, `useKeyBalances.ts` | `credits/checkout` (payments off), `account/key-balances` | `credit_transactions`, `credit_packs`, RPCs `claim_spend` / `settle_spend` / `release_spend` | CREDITS |
| **Reviews** `/reviews` (agent shows options, Daniel picks) | `components/reviews/ReviewsBoard.tsx`, `ReviewPage.tsx` | `lib/reviews/**` | `reviews`, `reviews/[id]`, `…/queue`, `…/send` | `reviews` | REVIEWS |
| **Search** ⌘K | `components/shell/Palette.tsx`, `components/search/` | `lib/search/**` | `search` | many (read) | — |
| **Auth** `/login` `/signup` `/reset` `/welcome` | `components/auth/*` | `lib/loginLookup.ts` (sign in by name), `firstPassword.ts` | `auth/sign-in`, `auth/forgot` | `profiles` | TEAM |
| **MCP connector** (Claude drives the app) | — | `lib/mcp/server.ts` + `lib/mcp/tools/*.ts` (92 tools; `workflows.ts` 2 100 lines) | `mcp/[token]` | via the libs above | MCP, MCP_CHEATSHEET |

## How a generation flows (the one path to understand)
1. UI (Studio mode, Workflows Run popover, Playground Run) → `POST /api/workflows/runs` (or `/api/models/run`)
   → `handlers.ts` → `lib/workflows/store.ts` writes `workflow_runs` + `workflow_steps`.
2. `wakeRun` → Trigger.dev task **`workflow-run`** (`src/trigger/workflowRun.ts` → `lib/workflows/worker.ts`) loops
   `runner.advanceRun`. Without `WORKFLOWS_WORKER=trigger` + `TRIGGER_SECRET_KEY` the app runs in **tick mode** instead
   (inline advance + the minute tick `POST /api/workflows/tick`, called by Supabase `pg_cron`/`pg_net`). Both modes are
   live code paths — `docs/WORKER.md` has the table.
   **Recipes (2026-11-19, replacing the graph engine in stages — `docs/RECIPES.md`):** a run stamped `params.recipe`
   (today: a single `builtin:video` run) is run by its recipe in `src/lib/recipes/` (`runtime.ts` + `video.ts`) inside the
   same task; `advanceRun` only wakes it.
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
- **Two run engines in one:** tick mode and Trigger mode share `runner.ts` but wake differently; a change to waking,
  leases or settling must hold in both (`docs/WORKER.md`).
- **Giant files:** `studio/studioView.ts` 2 150, `mcp/tools/workflows.ts` 2 140, `library/LibraryBody.tsx` 1 520,
  `studio/useStudio.ts` 1 450, `studio/VideoMode.tsx` 1 410, `workflows/runner.ts` 1 350, `workflows/editor/graph.ts` 1 340,
  `charactersServer.ts` 1 260, `api/workflows/_lib/handlers.ts` 1 240. Grep inside them; don't read them whole.
- **"Library" means three things:** the Library page (= `wardrobe_*` tables and `lib/wardrobe*.ts`), the workflow
  editor's library of workflows (`lib/workflows/client.ts` `getLibrary`, `LibraryCard`), and the folder `components/library/`.
- **Misplaced code:** Settings' boxes live in `components/costs/`; History still depends on the retired `components/runs/`;
  `package.json` is still named `realstagram-scaffold`; storage paths/env names keep `realstagram` words on purpose (in-place rename).
- **Every Studio mode runs a built-in workflow** (`lib/workflows/builtins/`), so a Studio change is often an engine change.
- **No CI gates** (above) and two agents on `main`: a broken push goes live; fix forward or revert within 15 min.
- **Wan prompt text** (`lib/wan/**`) is Daniel's wording, locked by `wan:golden`; change only through a reviewed plan.

## Docs that disagree with the code (as of 2026-11-19)
- `CLAUDE.md` "Cloudflare" and "The switch" describe Phase 2/3 as ahead (old `realstagram` bucket in the old account).
  They are done: the old buckets were deleted 2026-10-31, storage is `ascensuslab` on `storage.ascensuslab.com` (REPORT.md head).
- `CLAUDE.md` "Contracts" says PK1 is "on branch `pk1`". PK1 and PV1 are on `main` and live.
- `REPORT.md` heading says "Current state (2026-10-31 evening)" but its LIVE line is d44e724 of 2026-11-13.
- `src/app/(app)/page.tsx` header says "the Studio is retired"; the Studio came back (round 11, `/studio` door + modes).
- `src/app/(app)/runs/page.tsx` says "U8 removes the route"; the redirect is still there.
- `CLAUDE.md` "Gates" says Playwright is not installed: true on the Mac clone; cloud containers have it preinstalled.
- `trigger.config.ts` header says the worker is deployed "by Fable only" by hand; it is deployed by the Action.
