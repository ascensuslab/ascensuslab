# Realstagram — how to work here (read first)

**Cold start, in this order:** (1) this file → (2) `REPORT.md` — "Current state" at the top is the map;
release history is `docs/CHANGELOG.md` → (3) the `realstagram-current-state` memory → (4) the doc the
current task points at. Don't re-derive or ask what those already record.

## What it is
**Realstagram** (realstagram.ai, Vercel, invite-only, accounts provisioned by hand) makes Instagram-style
videos of saved AI characters: **Wan 3.0 on Atlas Cloud** on each user's own key (BYOK), prompts composed
from Daniel's templates with an optional "Prompt enhance" step (Gemini 3.8 Flash via OpenRouter, app
spend ≈ $0.01). Stack: Next 16 / React 19, Supabase (RLS select-own, service-role writes), Cloudflare R2
(`storage.realstagram.ai`). The older **image** pipeline (Krea2 → RunPod serverless → R2) still exists but
is **dev mode only** (hidden + 403 unless `profiles.dev_mode` on an allow-listed account).

## Working model (Daniel's rule since 2026-09-24)
- **Fable orchestrates**: understands Daniel, writes the plan / contract / slice briefs, reviews every
  agent diff, runs the gates and the walks. **Opus 5.5 agents code** (`Agent` tool, `model: "opus"`,
  `general-purpose`); they may spawn ≤ 2 **Sonnet** subagents for bounded mechanical work (walks, rename
  sweeps, harnesses) and stay responsible for the result. Fable may make 2–3-line glue edits and says so.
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
- **Never stage**: `.claude/`, `design/`, `opus5-changes/`, `workflows/MODELS.md`,
  `workflows/krea2_faceswap_raw.json`, `workflows/krea2_raw_i2i_simple.json`. `next-env.d.ts` and
  `workflows/krea2_raw_i2i.json` stay modified-uncommitted on purpose; `archive/local/` is gitignored
  (local zips, payload samples, old agent logs live there).
- **Commit and push only on Daniel's explicit word.** Author `DanielBartolic <daniel.bartolic@gmail.com>`
  (Vercel silently rejects other author emails). Deploy verify: take the `/login` etag before the push,
  watch `curl -sI https://www.realstagram.ai/login` flip.
- **No paid generation by agents or by Fable** (the auto-mode classifier blocks Fable too): Daniel runs
  paid gates in the UI; Fable verifies via the DB (service key), R2 HEAD and ffmpeg. One ≈ $0.01
  Prompt-enhance call is allowed in a walk when the brief says so.
- `src/lib/wan/**` prompt wording is Daniel's: `npm run wan:golden` stays byte-identical (7/7); wording
  changes only through a reviewed plan.
- Sanitize `user_id` / `generation_id` / names in storage paths; own-storage URLs only reach ffmpeg.

## Contracts (where the detail lives)
- Video: `docs/WAN30_PORT.md` (the Wan 3.0 port), `docs/CHARACTERS_BULK_WAN.md` (characters, wardrobe,
  Bulk clips, props + editable prompt, per-clip looks, thumbnail), `docs/REDESIGN_2026-09.md` (the Stone
  UI + "As built"), `design/redesign-refs/PROMPT_CONTEXT.md` (how the prompt is built, for the designer).
- Images (dev mode): `docs/PIPELINE.md`, `docs/WORKFLOWS_EXPLAINED.md`, `docs/PRODUCTION_ROADMAP.md` (config
  reference). RunPod contract: `POST https://api.runpod.ai/v2/{endpoint}/run` with
  `{ input: { workflow, r2_prefix?, custom_lora_url? } }`, poll `/status/{id}`; outputs land under
  `generations/{retention_tier}/{user_id}/{generation_id}` on R2. **Compute pools** = one RunPod account
  per pool, named by env-var suffix (`RUNPOD_API_KEY_AGENCY` …); `profiles.compute_pool` holds only the
  name (service-role update, no user policy on purpose); a named pool never falls back to the default;
  each job remembers its pool in `generations.params.pool`; `RUNPOD_WEBHOOK_TOKEN` is ours, never suffixed.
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
