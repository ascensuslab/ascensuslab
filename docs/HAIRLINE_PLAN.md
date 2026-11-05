# HAIRLINE — the build plan (2026-10-12) — THE BINDING PLAN

_Fable, for Daniel's go. Inputs: `docs/HAIRLINE_2026-10.md` (the review: facts, questions, the agent's flows),
`design/design_handoff_realstagram_desktop-12oct/` (Hairline, 7 screens), `design/handoff-agent-2026-10-12/` (round 7:
the Agent surfaces, the Library, the run view, sign in, the Workflows states, agency names; `CHANGES.md` = the spec,
`Flow.dc.html` = every screen). Nothing here is built. Daniel says "go" → day one below._

## 1 · Decisions (final, 2026-10-12)
| # | Decision |
|---|---|
| D1 | The 2026-10-08 density pass is discarded (patch → `archive/local/density-2026-10-08.patch`). |
| D2 | Phone: DESIGNED (the designer's phone package `design/handoff-phone-2026-10-12/`, 43 prototypes, 42 shots, arrived 2026-10-12 evening; Daniel: "looks amazing, lets go with this design"). Below 700 px every screen follows that package: the 52 px strip with the tab's switch (Feed ∣ Trending, Workflows ∣ Models, Thread ∣ Reviews), the 64 px tab bar Feed · Workflows · Agent · History · Characters, the 80 px bottom action bar on task screens, bottom sheets, 44 px targets, 16 px inputs. The shared phone frame is a U0 follow-up (the shell); every slice builds its own screens' phone layout from the package's CHANGES section; slices already running get the phone as a follow-up once their desktop lands. The earlier "cheap phone" is void. |
| D3 | Light is the default; dark from `mac.css`; a toggle in the account menu. |
| D4 | System font (SF Pro stack), system mono for ids and numbers. Figtree / JetBrains Mono go. |
| D5 | The in-app agent runs on the **Anthropic API directly** (Daniel, 2026-10-12: "we get bonus stuff"; the key is in `.env.local`, server-only, → Vercel on his word), **Haiku 5.5** (`claude-haiku-5-5`, pinned in one constant), the SDK's tool runner over the same handlers the MCP uses, with the native extras: prompt caching on the tool schemas + system, server-side compaction (beta) with the threshold under Haiku's 100 K cheap tier, clearing of old tool results, the memory tool for the per-user notes ("training it while you talk"), strict tool schemas, streaming. A daily cap per user; the model a per-account setting. Later: billed by the subscription; the Atlas key optional (the app's by default, the user's if given). The provider sits in one module (`src/lib/agent/provider.ts`) so OpenRouter stays a fallback. |
| D6 | Script node stays JavaScript (node:vm sandbox as is); scripts move to a WASM interpreter or the worker at the commercial step. |
| D7 | Voice: the empty tile ships; the player and the asset role later (VO1 2026-11-01: the agency's voices play; the asset role still later). |
| D8 | Reference versions per model: BUILT in this release — a `for_use` tag on a character asset (`any` · `video` · `image` · a model id), the picker rule in the character node and the plan rows, "Main · every model" / "For Qwen 2.1" labels. |
| D9 | Bulk starts from the Run popover's Change inputs (the clip picker: Trending · History · Upload) or from a Plan review. Trending is display-only; the Selbar goes. |
| D10 | Retire in this release: the Studio (`/`), Bulk + the batch monitor, the old Models page, the Runs pages, the dock, the bars' code; one redirect each; old rows keep rendering; git tag `stone-final` first. |
| D11 | One release from the branch `hairline`; Vercel preview URLs after each phase; prod only when every gate is green. |
| D12 | No purchases now. A nightly database dump to R2 (`realstagram-internal`, a second daily Vercel cron) before the first migration. Pro plans at the commercial step. |
| D13 | Top up dropped; "2 running" opens History filtered to Running; the 50-file zip cap stays. |
| D14 | Agency names: a character carries `agency_names[]`; one name belongs to at most one character (the picker greys "on {character}"); the agency's names never display; a reel's own names win over its profile's; two characters on one reel → the first match; a name the agency drops stays on the character, marked "not on the agency's list"; matching is case-insensitive; Trending gets a Character filter (small, not drawn); the full list of names = the trending meta endpoint's `model` values (Fable checks; else Daniel asks Adam). |
| D15 | Paid actions inside a Results review (Upscale, Redo the rest, Make carousels) open the Run popover with the price; one click confirms. "An unanswered paid question is not a yes." |
| D16 | While the agent works: one tinted line naming the tool it is calling; no spinner. Outfit names show the Library slug. Queue locks the review, no confirm step (the price is on the button). |
| D17 | The engine track runs in parallel with the UI from day one: the bulk failures are fixed by retries (E1) and by the worker (E5), both in R1. |
| D18 | Autonomy (Daniel, 2026-10-12): Fable runs the paid gates itself on the admin account (CLAUDE.md), the walk password lives in `.env.fable`; agents still never spend. |

## 2 · Three tracks, one branch
**U · the UI** (Hairline + round 7) · **E · the engine** (the agent's wishlist, reliability, the worker) · **A · the agent**
(reviews, search, the in-app agent). U and E start together; A1 needs E1's data. Everything on `hairline`; one release
(R1) when U + E1–E3 + A1 + A2 are green; the in-app agent (A3) and the worker (E5) are R2.

### Track U — the UI (in order; each slice = one Opus agent, one `opus5-changes/2026-10-xx-hairline/<slice>/`)
| Slice | Scope | Spec | Touches |
|---|---|---|---|
| U0 shell | `hairline.css` from `mac.css` (tokens, light + dark, the glass recipe, the popup rule, hairline scrollbars, the ambient background); the top strip (tabs, Search field, "2 running", view tools, account menu with Costs / Atlas key / Connect / theme / Sign out); the phone collapse (D2); toasts; the `(app)` layout without the dock | Hairline README "App shell" + round 7 CHANGES §1 | `src/app/(app)/layout.tsx`, `src/components/rail/` → `src/components/shell/`, `stone.css` → `hairline.css` |
| U1 feed | Feed: justified rows / squares, 5 sizes, Show (everything · by run · by day), the filter popover, running / failed tiles; the Panel lightbox + Trending variant | Hairline §1–2, CHANGES §1 (Feed props) | `src/components/feed/`, `ui/MediaLightbox` |
| U2 history | History with Runs merged: List / Board / Strips, sections, expand, Failed → the run view, Download all; the run view page (`/history/<run>/<item>`); Costs restyled (no Top up) | Hairline §8–9, CHANGES §7 (Run view, History) | `src/components/history/`, `runs/` → `history/run/`, `costs/` |
| U3 workflows | the restyle + the sidebar tabs (workflows with presets · nodes with prices), toolbar (preset switcher, Save preset, Copy N ids, Stop), node states (RGB sweep, done, failed line, missing input, refused wire, agent writing), no inspector (every argument on the node), the Run popover with the priced breakdown + Change inputs (Trending · History · Upload) + over-balance "Run the first N", the `board` field | CHANGES §8 (854 lines — the biggest slice; split U3a sidebar + toolbar + popover, U3b nodes + states + wires) | `src/components/workflows/`, `run/` (the clip picker) |
| U4 playground | the catalogue (filters by input / output, used-in, grid / list) + the one-model page (inputs left, output right, Runs strip, versions) | Hairline §4–5 | `src/components/models/` → `playground/` |
| U5 characters | cards; the one-character page (References with `for_use` versions (D8), the Voice tile, Made with, the ▾ switcher, Agency names row + picker (D14)); the Library window (folders; opened from the character node, a plan card, the Run popover) with the kinds → folders migration | Hairline §6, CHANGES §7 (Library), §9 | `src/components/characters/`, `ui/WardrobeFinder` → `library/` |
| U6 trending | display-only: Trending ∣ Profiles, the single filter (platform logos, region, tags, recreated, sort, + Character), Done per our character, the profiles table with For; the Selbar removed; the agency `models` sync (webhook `profile.updated` + `?since=` in the daily reconcile) | Hairline §7, CHANGES §9 | `src/components/trending/`, `api/trending/*` |
| U7 login | Sign in / link sent / create account with invite, on the tokens | CHANGES §3 | `src/app/login`, `signup`, `components/auth/` |
| U8 retire | the retirements (D10): delete the Studio, Bulk, the batch monitor, the old Models page, the Runs pages, the dock, the bars; redirects; every dead end re-pointed (UX_MAP "Cross-cutting"); the `/api/bulk/*` and the bar-only routes go when nothing calls them (the MCP `generate_*` shortcuts call the workflow runner instead); the old-route grep = 0 | review §2 | everything under `studio/`, `bulk/`, `bar/`, `models/`, `runs/` |
| ST1 studio (2026-10-17, round 10) | the Studio tab next to Feed (the Agent tab gone — R2): `/studio`, Video mode (inputs ∣ the prompt ∣ the stage; Prepare ≈ $0.01 → the prompt with its @tokens lit, edits marked, Revert; Run = ONE workflow run with `promptOverride` + `analyze:false`), the phone's tabs + action bar, Do manually opens it (M1's layer moved out of the Playground); Carousel mode = ST2 | `design/handoff-studio-2026-10-17/`, docs/STUDIO.md | `src/components/studio/`, `src/lib/studio/`, `/api/studio/*`, the shell |

### Track E — the engine (independent of the UI; E1 first)
| Slice | Scope |
|---|---|
| E0 backup | a second daily Vercel cron `/api/cron/backup`: every table as gzipped JSON to `realstagram-internal/backups/<date>/` via the service role; a restore note. Lands BEFORE the first migration (D12). |
| E1 reliability | `run_workflow` items: concurrency default 8 (stated in the schema); auto-retry once of a prompt-writer timeout and of the Wan "Ran out of time sending the files" step; every job stores the references it used (`sent` filled); `get_run` returns the item ↔ source ↔ outputs map with a per-item `label`; `list_jobs` by id prefix + a cursor past 100; `cancel_run` without the hidden confirm. |
| E2 references + sources | the `for_use` tag on character assets + rename / label (D8); a done mark for scraped / local sources (handle + post id), not only feed items; batch `copy_trending_media`; add / remove a followed profile. |
| E3 guards + export | pre-flight checks before paid steps (picture ≥ 240 px, formats) in `validate_workflow` and the Library upload; export with naming (a zip from job / slide ids with a pattern); upscale requires an explicit resolution; carousel listings with slide URLs + "this photo will keep failing"; the image editors missing from the catalog (`wan-2.7/image-edit`, pro); say whether a refused edit is billed; **an atomic in-flight + daily-cap guard in the database** (a locking function; today's guard is best-effort — docs/MCP.md known gaps). |
| E4 the agency sync | `models[]` + `models_updated_at` on trending profiles; `profile.updated` in the webhook route; `?since=` in the reconcile; the names list from the meta endpoint (D14). |
| E5 the worker (R1, right after E1 — Daniel 2026-10-12: "let's do trigger dev now") | a worker with no clock: one task per run calling `advanceRun(admin, runId, { budgetMs: ∞ })`; when a step waits on a provider the task sleeps until `next_wake_at` or ends and the settle hook re-triggers it; the minute tick stays as the net and triggers tasks instead of advancing; the floors then relax. Host: **Trigger.dev v4** (free: $5 compute credits / month, 20 concurrent runs in prod, no timeouts, waiting free, DEV runs free; tasks in `trigger/`, deploys with `TRIGGER_ACCESS_TOKEN` from `.env.fable`) or **Cloudflare Containers + a Durable Object alarm** (GA 2026-04; Workers Paid $5 / month incl. 375 vCPU-min; a Dockerfile + wrangler) — Daniel picks (§8). The real fix for the bulk failures at scale. **Plus observability:** error tracking on the app and the worker, a stuck-runs view (runs past their `next_wake_at`), alerts to Daniel. |
| E6 commercial (later) | scripts to a WASM interpreter; Vercel Pro + Supabase Pro; the subscription billing path (D5). |

### Track A — the agent
| Slice | Scope |
|---|---|
| A1 reviews | the `reviews` table (user, kind, title, settings, items, decisions, status, run_ids, locked_at); MCP `present_review` (kind, title, settings, items[] with the blocks' knobs) → id + URL, `get_review` → decisions; the Agent tab: Thread (reviews as cards, tool lines for Claude-over-MCP are the review events) ∣ Reviews board by state; the five opened templates as boards by decision (Plan with the Library swap + Own clothes + More settings; Sources; Results with Download / Make carousels / Upscale / Redo via the Run popover (D15); Compare; Custom from the blocks); Queue = `run_workflow` with the approved items, the run ids back on the review; the app makes a Results review itself when a run settles; Connect section. |
| A2 search | ⌘K: a search route over runs, outputs, characters, workflows, models, reviews, trending handles and tags, notes and prompt text (Postgres prefix + trigram); grouped results; "Ask the agent about this" → the Agent tab prefilled (with A3) or copies the id (before A3). |
| A3 in-app agent (R2) — **RETIRED 2026-10-15 (R1, Daniel: "remove the whole agent API thing"; docs/AGENT.md): the Agent tab is the reviews only; Claude over MCP is the agent** | the Anthropic API with the tool runner (D5): `agent_threads` + `agent_messages` tables (the full content blocks kept, compaction blocks included), the chat box, streaming, the tool lines, the working line (D16), the memory tool backed by a per-user notes row, server-side compaction + context clearing, the daily cap, the cost shown only when it costs; the same handlers as the MCP. |

## 3 · Migrations (SQL files under `supabase/`, idempotent, "FOR DANIEL TO REVIEW AND RUN"; Fable applies on "apply", after E0 ran once)
`phase-ap-library-folders.sql` (wardrobe kinds → top-level folders) · `phase-aq-character-agency-names.sql` (`agency_names text[]` + unique per user, case-insensitive) · `phase-ar-asset-for-use.sql` · `phase-as-reviews.sql` · `phase-at-trending-profile-models.sql` · `phase-au-agent-threads.sql` (R2) · `phase-av-search-indexes.sql` (pg_trgm) · the drop migrations for the retired tables after R1 is live and Daniel confirms.

## 4 · Order and the previews
Day one: tag `stone-final`; branch `hairline`; D1 (the density patch out); E0; the worker host wired (a hello task deployed). Then U0 → U1 → U2 (preview 1 for Daniel) → E1 → E5 → U3a/U3b → U4 (preview 2) → E2 → U5 → U6 → U7 → A1 → A2 (preview 3) → E3 → E4 → U8 → **R1 release** (deploy verify as always: etag, the sharp + ffmpeg routes, the cron tick, the prod walks). Then A3 → **R2**. The phone (D2) is checked at every preview at 390 × 844 against the phone package's shots.

## 5 · Gates (every slice, before Fable accepts it)
`npx tsc --noEmit` 0 · `npm run lint` 0 errors · all goldens (`wan:golden` 7/7 byte-identical, nodes, workflows, builtins, mcp) · `npm run build` with no warning block · a logged-in Playwright walk at 1440 × 900 and 390 × 844, 0 console errors, no desktop page scroll · for U8 a grep of every old route and class token = 0 · for E-slices the engine walk (`workflows-walk.mjs`) and, on Daniel's word, one paid gate. Design parity: each slice ships a before / after shot pair against the handoff's screenshot of the same screen.

## 6 · Working model (unchanged)
Fable writes each slice's brief (the CHANGES section, the file list, the forbidden zones, the acceptance check) and reviews every diff; Opus 5.5 agents code; Sonnet for the sweeps (the old-route grep, the token rename, the shots). Every slice logs to `opus5-changes/2026-10-xx-hairline/<slice>/NOTES.md` + a patch. Commit and push only on Daniel's word; no paid generation by agents.

## 7 · Not in R1 (parked, named)
The invite store + sign-up route (accounts stay provisioned by hand; U7 built the view — replaced by EM1, 2026-11-05: invite by email) · custom SMTP + the token-hash email template · The voice player · Seedance / transcribe · the Vercel / Supabase Pro plans · the worker (R2) · WASM scripts · the subscription billing path · the step-by-step task flows the designer listed.

## 8 · Scale (Daniel, 2026-10-12: "are we thinking a hundred users, a thousand?")
**Scales as is:** stateless Vercel functions; Postgres with RLS and service-role writes; R2 with direct presigned uploads and free egress; paid generation on each user's own key (provider rate limits per user); posters once at settle; the agency feed is one sync for everyone.

| Ceiling | Bites at | The fix | Where |
|---|---|---|---|
| the minute tick + 300 s functions advance every run | ~100 daily users with batches | the worker: parallel pullers of due runs, no clock; more instances at 1 000 | E5 |
| the money guard is best-effort | any abuse or two parallel paid calls | an atomic guard in the DB | E3 |
| `node:vm` scripts in the app's process | multi-tenant | a WASM interpreter with memory + CPU limits, or scripts on the worker with no credentials | E6 |
| Supabase Free: 500 MB, no backups, few sign-in emails per hour; Vercel Hobby: non-commercial, 300 s, 100 GB | the commercial step | Pro plans + custom SMTP for auth mail; until then the nightly dump | E0 · E6 |
| no error tracking, no stuck-runs view | ~100 users | error tracking + a stuck-runs view + alerts | E5 |
| the Anthropic org rate limit for the agent | hundreds of concurrent chats | a higher tier; caching keeps tokens low | A3 |
| search on trigram indexes | millions of rows | indexes per user; still Postgres | A2 |
| app-billed generation (a pooled provider key + a margin) | the subscription product | NOT designed — parked by Daniel until commercial | E6 |
