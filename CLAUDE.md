# Ascensus Lab — how to work here (read first)

**Cold start, in this order:** (1) this file → (1b) `docs/CODE_MAP.md` — where every section's code, routes and tables live; read it before searching the tree → (2) `REPORT.md` — "Current state" at the top is the map; release history is
`docs/CHANGELOG.md` → (3) `docs/WORKING_TOGETHER.md` (two agents, one repo) → (4) the `switch-in-place-2026-10-30` and
`providers-plan-2026-10-30` memories → (5) the doc the current task points at. Don't re-derive or ask what those record.

## What it is
**Ascensus Lab** (www.ascensuslab.com) is the agency's app: Instagram-style videos and pictures of saved AI characters,
built from workflows (the editor is the library; a run starts from its Run popover), with the Feed, Playground, Characters,
Trending (Adam's agency feed), Saved and History around them. Stack: Next 16 / React 19 on Vercel, Supabase (RLS select-own,
service-role writes), Cloudflare R2 for media, a Trigger.dev worker for workflow steps, Atlas Cloud (Wan 3.0 / Seedance /
image models) on each user's own key, OpenRouter for LLM steps, RunPod for the Qwen face swap. **It is Realstagram renamed
in place on 2026-10-30** (Daniel: "a full rebranding, I wanna keep all my subscriptions"): the same database, bucket, Vercel
and Trigger projects, Adam's feed connection and every user's keys. Realstagram is the backup: the git tag `realstagram-final`
(= c717f79, the last Realstagram commit) and the old folder `~/Projects/FABLE5-REALSTAGRAM`, whose session changes nothing
any more. The brand is an environment setting (`src/lib/brand.ts`; `docs/BRAND.md`).

**People and agents.** Daniel (owner; terse; decisions final and instant — record them, don't relitigate; originals are
sacred: stored media is never downscaled or re-encoded, only previews) and Adam (owner — Daniel, 2026-10-31: "it's always owner, we are owners"; owns the agency feed and the
RunPod account). Each has a Claude Code agent on his own machine; this folder is Daniel's. The one code home is
`github.com/ascensuslab/ascensuslab` (the GitHub organisation `ascensuslab`, Daniel its owner, since 2026-10-31; the old `workordie/…` URL redirects); both agents push to `main`; `docs/WORKING_TOGETHER.md` is how they meet.

## The production stack (ids, no secrets)
- **Supabase** Pro project `ufjvirqpzggpmxshkssd` (eu-central-1, org REALSTAGRAM) — the ONLY ref this folder addresses.
- **Vercel** project `prj_SxaydcANZEEnS63wNd97PdlQKVf5` in Daniel's team `team_GqSdhspnwyVsmtGndGvoHHLD` (dashboard name
  **Ascensus Lab**, slug `ascensuslab`, renamed 2026-11-04) — **Pro since 2026-11-04** (Hobby paused the team on 11-03 20:05Z: fair-use limit, fluid CPU hours, after the
  one-storage flip's ≈ 130 k webhook events; Daniel upgraded 11-04 09:3xZ, the pause lifted at once); production deploys ONLY through
  `.github/workflows/deploy.yml` on a push to `main` (Vercel's Git integration is disconnected on purpose — the dashboard's "needs a
  connected Git repository" banner is expected; the Action deploys everyone's commits).
- **Trigger.dev** project `proj_qrsspcmbaidrfrpulkuu` (the worker); deployed by the same Action when worker files change.
- **Cloudflare**: everything is in the Ascensus Lab account `73a4…`: the zones `ascensuslab.com` (+ `ascensusapp.com`, spare)
  and `realstagram.ai` (moved 2026-10-31), the data bucket `ascensuslab` (served on `storage.ascensuslab.com`, and on
  `storage.realstagram.ai` for old links) and the backup bucket `ascensuslab-internal`. The old account `d4e4…` holds nothing
  (its two buckets were deleted 2026-10-31 on Daniel's word; its R2 + Images subscriptions end 2026-11-27).
- **The switch** (plan: `/Users/daniel/.claude/plans/swirling-stargazing-dusk.md`, Part A; `docs/BRAND.md` "Switching in
  place") is done: Phase 1 = the app host + brand (2026-10-30), Phase 2 = the storage transfer + the stored-URL rewrite
  (2026-10-30), Phase 3 = the realstagram.ai registration moved and the old buckets deleted (2026-10-31,
  `docs/changes/2026-10-31-phase3.md`). `www.realstagram.ai` stays attached and serves
  the machine paths (webhooks, MCP, cron, tick) while browser paths 308 to the new host (`LEGACY_APP_HOSTS`).
- **Staging** = the separate stack built on 2026-10-30 (Supabase Free `ycsjvrpgftelhpvbtwib` with the replayed schema,
  Vercel `prj_HwxVfOcEYK3jLXFh9OUUzVtQc6Qx` → `ascensuslab-staging`, Trigger `proj_iyuhbgjjrptbdeijujxd`), values in
  `.env.staging` + `.env.staging.fable`. `SETUP.md` is its record.

## Working model
- **Fable orchestrates**: understands Daniel, writes the plan / briefs, reviews every agent diff, runs the gates and the
  walks. **Opus agents code** (`Agent` tool, `model: "opus"`, `general-purpose`); they may spawn ≤ 2 Sonnet subagents for
  bounded mechanical work and stay responsible. Fable may make 2–3-line glue edits and says so. Max 3 agents in parallel
  on this machine, one dev server (port 3005), one `next build` at a time.
- Every slice has a brief and a log under `opus5-changes/<date-slug>/` (untracked, never staged) AND a tracked one-page
  `docs/changes/<date>-<slice>.md` committed with the code, so the other agent sees the reasoning.
- One session per day: `/clear` every morning; "wrap up" = gates, REPORT + memory updated, no agents running.

## Hard rules
- Never commit `.env*`; never print env **values** (names are fine); server-only keys never `NEXT_PUBLIC_`.
- **Migrations** = idempotent SQL files under `supabase/` with the "FOR DANIEL TO REVIEW AND RUN" header; **applied only by
  Fable on Daniel's "apply"**, on the Pro project, after confirming a daily backup (PITR is OFF). Adam's agent never runs
  DDL; a schema change it needs = a file + a request. The applying commit adds the APPLIED line. The reference fingerprint
  `supabase/REFERENCE_SCHEMA_FINGERPRINT_realstagram_c717f79.txt` + `scripts/schema-fingerprint.py` is the replay gate.
- **Never stage**: `.claude/`, `design/`, `opus5-changes/` (listed in `.git/info/exclude`). `next-env.d.ts` stays
  modified-uncommitted on purpose.
- **Commit and push on Daniel's word** — a per-commit word, OR a standing word he gives for a named program. **Standing
  word 2026-10-30 (Daniel: "I don't want to be asked for phases. I want all phases to be done without me intervening"):**
  everything in the approved plan — the switch's Phases 2 and 3, the provider slices PK1 and PV1, Adam's onboarding prep —
  runs without per-step asks: commits, pushes, deploys through the Action, migrations on the production project (after a
  backup check), env and account configuration. Fable still STOPS and asks for three things: deleting original media
  (the old buckets — dry-run listed by key first), new spending beyond the plan, and anything outside the plan. Fable
  reports at each milestone. Author `DanielBartolic <daniel.bartolic@gmail.com>` from this folder; `git pull --rebase origin main` right before every push; never `--force` on main; a red Action belongs to the
  pusher (fix forward or revert within 15 min). **Deploy = the Action**: nobody runs `vercel deploy --prod` or
  `npm run trigger:deploy` by hand (Fable did, once, during the switch). Deploy verify: the `/login` etag flips on
  www.ascensuslab.com, then `node design/showcase/prod-api-session-check.mjs` (sharp + ffmpeg routes 200, a storage-Origin
  POST 403) — `design/` is untracked, copy it from a machine that has it.
- **Landing on the half hour (DB2 — Daniel, 2026-12-14: "Batch every 30 minutes").** Approved changes reach `main` only at
  **:00 and :30** (by :05 / :35), all together: one push from a machine, pull requests merged back to back. Ships at once
  instead: Daniel's "now", a fix for something broken live, the revert of a red run. A push that starts no deploy (only
  `docs/**`, a top-level `*.md`, `supabase/**`, `scripts/ops/**`) may land any time. Why and how:
  `docs/WORKING_TOGETHER.md` "Landing on the half hour".
- **No paid generation by agents or by Fable**: Daniel runs the paid gates in the UI; Fable verifies via the DB (service
  key / Management API), R2 HEAD and ffmpeg. One ≈ $0.01 LLM call is allowed in a walk when the brief says so.
- `src/lib/wan/**` prompt wording is Daniel's: `npm run wan:golden` stays byte-identical (7/7); wording changes only
  through a reviewed plan. Sanitize `user_id` / `generation_id` / names in storage paths; own-storage URLs only reach ffmpeg.
- Originals are sacred: no delete in any bucket without a dry-run listing by key and Daniel's word.

## Fable's direct access (tokens in the gitignored `.env.fable`, mode 600; only Fable uses them, from the shell
`set -a; source .env.fable; set +a`; never an agent, never printed; reads are free, writes on Daniel's word)
`SUPABASE_ACCESS_TOKEN` + `SUPABASE_PROJECT_REF` (Management API: `POST /v1/projects/{ref}/database/query` runs SQL) ·
`CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` (the Ascensus Lab account: zones, the new buckets) · `CLOUDFLARE_API_TOKEN_OLD`
+ `CLOUDFLARE_ACCOUNT_ID_OLD` and the two Global keys (the old account; Phase 2/3 only; setup-only, to rotate) · `VERCEL_TOKEN`
+ `VERCEL_PROJECT_ID` + `VERCEL_TEAM_ID` · `TRIGGER_ACCESS_TOKEN` + `TRIGGER_SECRET_KEY_PROD` · `GITHUB_TOKEN` · `WAN_USER` /
`WAN_PASS` (the walks' account) · `VERCEL_TOKEN_ACTIONS` + `TRIGGER_ACCESS_TOKEN_ACTIONS` (the Action's dedicated tokens,
set as repository secrets). Verify a token with a read-only call before relying on it.

## Gates (every slice, before Fable accepts it)
`npx tsc --noEmit` 0 · `npm run lint` 0 errors · `npm run wan:golden` 7/7 · every golden the slice touches green (repins
named in the log) · `npm run build` with no "Turbopack build encountered … warnings" block · a logged-in walk at 1440
light + dark and 390 with 0 console errors, never Generate / Queue (Playwright is not installed in the Mac clone; cloud containers have it — headless
Chrome over CDP as BM1 did, dev server `npx next dev -p 3005`, node via nvm, account `WAN_USER` / `WAN_PASS` — never written
into files).

## Contracts (where the detail lives)
`docs/DESIGN.md` (the design kit — corners, heights, the title row, colours: every page, DS1) · `docs/WORKFLOWS.md` + `WORKFLOWS_RAW.md` (the engine, the nodes, the built-ins) · `docs/WORKER.md` (Trigger.dev) ·
`docs/MODELS.md` (the model catalog, the Playground) · `docs/TRENDING.md` (Adam's feed, the store) · `docs/SAVED.md` ·
`docs/STUDIO.md` · `docs/MCP.md` (the connector: Claude sees the Studio and writes its prompt, MC1) · `docs/PROVIDER_KEYS.md` (per-user keys,
slice PK1, live) · `docs/BRAND.md` (the brand settings, "Switching in place", "The mark") · `docs/CREDITS.md` ·
`docs/TO_IMPLEMENT.md` (parked items) · `docs/CHANGELOG.md` · `archive/` (frozen history; never edit). Image (Qwen 2.1 swap):
`docs/SWAP_QWEN21.md`, `docs/SWAP_PROMPT.md`; the worker repo `~/Projects/qwen21-bfs-worker`. Character reference
sets (18 slots from one face + one body picture; the prompts, what failed): `docs/CHARACTER_REFERENCES.md` + `scripts/references/`.
