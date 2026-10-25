# Realstagram — how to work here (read first)

**Cold start, in this order:** (1) this file → (2) `REPORT.md` — "Current state" at the top is the map;
release history is `docs/CHANGELOG.md` → (3) the `realstagram-current-state` memory → (4) the doc the
current task points at. Don't re-derive or ask what those already record.

## What it is
**Realstagram** (realstagram.ai, Vercel, invite-only, accounts provisioned by hand) makes Instagram-style
videos of saved AI characters: **Wan 3.0 on Atlas Cloud** on each user's own key (BYOK), prompts composed
from Daniel's templates with an optional "Prompt enhance" step (Gemini 3.8 Flash via OpenRouter, app
spend ≈ $0.01). **Since the Hairline redesign (2026-10-13, branch `hairline`; plan `docs/HAIRLINE_PLAN.md`):** users work in the
Feed (every output), Workflows (the editor is the library; a run starts from its Run popover) and the Agent tab (reviews;
the agent drives the MCP); Playground, Characters + the Library, Trending (display only) and History (runs merged in)
around them. The Studio, the bars, Bulk and `/models` are gone (redirects); there is no manual mode. Stack: Next 16 / React 19, Supabase (RLS select-own, service-role writes), Cloudflare R2
(`storage.realstagram.ai`). The older **image** pipeline (Krea2 → RunPod serverless → R2, "dev mode") was
**REMOVED 2026-09-26** on Daniel's decision (Krea2 needs an overhaul; a new model is to be researched). It
stays visible at the git tag `image-pipeline-final` and in `archive/image-pipeline/` (README = how it worked,
the RunPod contract, the docs and Krea2 workflow JSONs). Old image rows still render in History and Costs.

## Working model (Daniel's rule since 2026-09-24)
- **Fable orchestrates**: understands Daniel, writes the plan / contract / slice briefs, reviews every
  agent diff, runs the gates and the walks. **Opus 5.5 agents code** (`Agent` tool, `model: "opus"`,
  `general-purpose`); they may spawn ≤ 2 **Sonnet** subagents for bounded mechanical work (walks, rename
  sweeps, harnesses) and stay responsible for the result. Fable may make 2–3-line glue edits and says so.
- **Sonnet 5 directly** (Daniel's ask, trialled 2026-09-26: Phase 1 reorg in 13.5 min, 0 wrong edits) for
  large, mechanical, gate-verifiable jobs: inventories and searches, file moves + link sweeps (gate: a
  grep of every old path = 0), walks and screenshots, measurement runs, pattern repeats after Opus fixed
  one file (gate: old-token grep = 0 + build + screenshot pairs). Never for judgment calls, "simple" type
  errors, deciding what is dead, or anything in wan / RunPod-R2 / migrations / auth / credits / jobs
  state. Every Sonnet brief carries a bounded file list, forbidden zones, a step recipe and the
  acceptance check it must paste; it stops and reports on any decision. Inside an Opus code slice the
  hand-off rarely pays — the Opus agents kept their mechanical parts themselves.
- Every agent logs to `opus5-changes/<date-slug>/<slice>/NOTES.md` + a patch (untracked, **never
  staged**; no `.mts` files there — lint scans it).
- **Daniel's decisions are final and instant**; record them in the docs, don't relitigate. He is terse;
  answer short. **Originals are sacred**: stored media is never downscaled or re-encoded, only previews.
- One session per day: `/clear` every morning; "wrap up" = the end-of-day routine in the
  `daily-session-routine` memory (no agents running, gates, REPORT + memory updated, then safe to clear).

## Hard rules
- Never commit `.env*`; never print env **values** (names are fine); server-only keys never `NEXT_PUBLIC_`.
- **Migrations** = SQL files under `supabase/` that **Daniel applies by hand** in the Supabase editor;
  agents never touch the schema. Write them idempotent, with the "FOR DANIEL TO REVIEW AND RUN" header.
- **Never stage**: `.claude/`, `design/`, `opus5-changes/`. `next-env.d.ts` stays modified-uncommitted on
  purpose (the build rewrites it); `archive/local/` is gitignored (local zips, payload samples, old agent
  logs live there). The `workflows/` folder is gone since 2026-09-26 (its files are in
  `archive/image-pipeline/workflows/`).
- **Commit and push only on Daniel's explicit word.** Author `DanielBartolic <daniel.bartolic@gmail.com>`
  (Vercel silently rejects other author emails). Deploy verify: take the `/login` etag before the push,
  watch `curl -sI https://www.realstagram.ai/login` flip, **then hit one sharp route (`GET /api/workflows` — its module graph loads sharp; `/api/video` was retired 2026-10-13) and
  one ffmpeg route (`POST /api/video/trim`) logged in** — Vercel-only failures (native modules, npm 11's
  blocked install scripts) show only in prod (2026-09-26 lesson; `design/showcase/prod-api-session-check.mjs`).
  **Workflow steps run on the Trigger.dev worker, deployed SEPARATELY: every push that touches `src/lib/workflows/**`,
  `src/lib/wan/**`, `src/lib/seedance/**`, `src/lib/swap*`, the character / model nodes or the built-ins is followed by
  `npm run trigger:deploy` (TRIGGER_ACCESS_TOKEN from `.env.fable`), else production runs the OLD step code (2026-10-25
  lesson: the Extras round was live on Vercel while the worker still ran the old character node).**
- **No paid generation by agents or by Fable** (the auto-mode classifier blocks Fable too): Daniel runs
  paid gates in the UI; Fable verifies via the DB (service key), R2 HEAD and ffmpeg. One ≈ $0.01
  Prompt-enhance call is allowed in a walk when the brief says so.
- `src/lib/wan/**` prompt wording is Daniel's: `npm run wan:golden` stays byte-identical (7/7); wording
  changes only through a reviewed plan.
- Sanitize `user_id` / `generation_id` / names in storage paths; own-storage URLs only reach ffmpeg.

## Contracts (where the detail lives)
- Image (Qwen 2.1 BFS swap on RunPod, 2026-09-29): `docs/SWAP_QWEN21.md` (worker contract, routes, the one-click flow, the
  Studio UI as built — the Studio itself was retired 2026-10-13), `docs/SWAP_PROMPT.md` (the prompt writer), `docs/BULK_SWAP.md` (Bulk › Photos); the worker repo is
  `~/Projects/qwen21-bfs-worker` (`github.com/workordie/qwen21-bfs-worker`).
- Video: `docs/WAN30_PORT.md` (the Wan 3.0 port), `docs/CHARACTERS_BULK_WAN.md` (characters, wardrobe,
  Bulk clips, props + editable prompt, per-clip looks, thumbnail), `docs/REDESIGN_2026-09.md` (the Stone
  UI + "As built"), `design/redesign-refs/PROMPT_CONTEXT.md` (how the prompt is built, for the designer).
- Images — **removed 2026-09-26**: `archive/image-pipeline/README.md` (what it was, the RunPod contract,
  compute pools, the docs `PIPELINE.md` / `WORKFLOWS_EXPLAINED.md` / `PRODUCTION_ROADMAP.md` and the Krea2
  workflow JSONs), working code at `git checkout image-pipeline-final`. Bringing it back = revert that
  removal commit (named in REPORT) while it still applies cleanly.
- Follow-ups and parked items: `docs/TO_IMPLEMENT.md`; retention design: `docs/RETENTION_14D_PLAN.md`.
- History: `archive/` — frozen PHASE_*/FABLE_* specs, old reference code, Aug 2026 design handoffs (moved
  2026-09-26; never edit; links inside refer to the old layout); credit economics: `docs/CREDITS.md`.

## Fable's direct access (since 2026-09-26)
Tokens live in the gitignored **`.env.fable`** (mode 600; Next never loads it): `SUPABASE_ACCESS_TOKEN`
(Management API — `POST /v1/projects/{ref}/database/query` runs SQL incl. DDL), `CLOUDFLARE_API_TOKEN` +
`CLOUDFLARE_ACCOUNT_ID` (R2 buckets `realstagram`, `realstagram-internal`), `VERCEL_TOKEN` (project
`realstagram`: env vars, deployments, logs). **Only Fable uses them, from the shell (`set -a; source
.env.fable; set +a`), never an agent, never printed.** Reads are free. Writes only on Daniel's word, each
time: a migration is still a reviewed SQL file under `supabase/` and Fable applies it on "apply" (PITR is
OFF on the project — confirm a backup in the dashboard before the first DDL); R2 deletes are dry-run first
and listed by key (originals are sacred); Vercel env changes and any redeploy on Daniel's word. Verify a
token with a read-only call before relying on it.

## Gates (every slice, before Fable accepts it)
`npx tsc --noEmit` 0 · `npm run lint` 0 errors · `npm run wan:golden` 7/7 · `npm run build` with no
"Turbopack build encountered … warnings" block · a logged-in Playwright walk (`design/showcase/`,
`chromium.launch({ channel: "chrome" })`, dev server `npx next dev -p 3005`, node via nvm, account
`daniel`, password from Daniel as `WAN_PASS` — never written into files), 0 console errors, no page scroll,
never Generate / Queue. Reference renders of the designer's prototypes: `design/showcase/proto-shots.mjs`.
