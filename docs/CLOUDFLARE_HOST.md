# One host: Cloudflare instead of Vercel (and Trigger.dev) — the research (2026-10-30)

Daniel asked whether Cloudflare can replace Vercel ("this would be amazing"). Short answer: **yes, for this app, with
one condition** — the handful of server modules that run a binary (ffmpeg) or a native addon (sharp) cannot run in a
Worker; they go into a **Cloudflare Container** that the Worker calls. With that, Trigger.dev goes too (Cloudflare
Workflows), and the stack is Cloudflare + Supabase + OpenRouter + RunPod + Resend + GitHub. Sources are in the last
section; "not stated" marks what the docs do not say.

## What a Worker is, and why the web app does not drop in as is
A Worker is a V8 isolate with a Node compatibility layer (`nodejs_compat`), not a Node process: no `child_process`,
no native `.node` addons, no real disk, 128 MB per isolate, 5 min CPU per request on Workers Paid (wall-clock unlimited
while the client is connected; the Free plan's 10 ms CPU is below one Next render). Everything else the web app does
fits: Supabase (fetch), R2 (S3 SDK over fetch, or the binding), OpenRouter / Atlas / RunPod (fetch), presigned uploads
(the browser PUTs straight to R2 — the server never sees the bytes), streaming responses, Realtime, the webhooks,
the two crons (Cron Triggers), the middleware (ours is the edge kind, which OpenNext supports; Node middleware is not).

## The Node-only surface in this code (measured on c717f79)
Six modules, found by grepping for `ffmpeg-static`, `sharp`, `child_process`, `node:fs`, `tmpdir`:
| Module | What it does | Reached from (web side) |
|---|---|---|
| `src/lib/trimServer.ts` | ffmpeg cut, temp file | `POST /api/video/trim` (the Feed's trim, the Studio) |
| `src/lib/posterServer.ts` | one frame → JPEG | `GET /api/media/poster`, `wanSettle` (the poster at settle) |
| `src/lib/videoSeconds.ts` | a clip's length by URL | the Studio's Prepare, `trending/copyRun` |
| `src/lib/wan/media.ts` | the clip's 720p re-encode + measure, temp folder | `wanStart`, `mcp/analyzeClip`, `models/run` |
| `src/lib/swapPrompt.ts` | sharp decode of the reference picture | the swap start (Studio, MCP) |
| `src/lib/workflows/nodes/llm.ts` | frames for the llm node (ffmpeg), pictures (sharp) | mostly the worker; `llmCatalog` imports it |
Plus the Trigger.dev tasks (`src/trigger/*`), which run the same engine with the same ffmpeg / sharp.

## The target shape
1. **Web**: the Next app on **Workers Paid** ($5 / month) through **OpenNext** (`@opennextjs/cloudflare`: wraps the
   normal `next build`; supports every Next 16 minor; R2 incremental cache; Cloudflare Images binding for
   `next/image`). Cloudflare now recommends **vinext** (its own Vite reimplementation of the Next API) as the default,
   but vinext is 1.0 beta, Next 16 only, with "less coverage of the long tail" — for an app with native deps and 60+
   routes, OpenNext first; vinext when it is 1.0 and the app has no Node-only route left.
2. **Media container**: ONE Docker image (node 22 + ffmpeg + sharp, `linux/amd64`) exposing an HTTP API over the six
   modules — `POST /trim`, `POST /poster`, `POST /seconds`, `POST /prep-clip` (the 720p + measure), `POST /decode`
   (the swap's picture), `POST /frames` (the llm node). The Worker reaches it through a Durable Object binding
   (`getContainer(env.MEDIA, name)` → `container.getTcpPort(8080).fetch(...)`); requests stay **synchronous** — the trim
   route answers as today, only the work happens next door. Instance `basic` (¼ vCPU, 1 GiB, 4 GB disk) or
   `standard-1` (½ vCPU, 4 GiB); cold start 1–3 s; `sleepAfter` 10 min default; the outbound body limit of 100 MiB per
   request is fine because ffmpeg reads the source **by URL with range requests** (it already does — nothing is
   downloaded whole) and writes results to R2 itself.
3. **Steps**: the Trigger.dev tasks become **Cloudflare Workflows**. The engine is host-agnostic by design; the glue is
   one file (`src/lib/workflows/worker.ts`: `tasks.trigger` → `env.WORKFLOW.create`, `wait.until` → `step.sleepUntil`)
   plus the six task files. Workflows: unlimited wall time per step, `step.sleep` up to 365 days, 10,000 steps per
   instance, 50,000 concurrent instances on Paid, CPU per step 30 s default / 5 min max, payload 1 MiB per step result
   (our steps pass ids and URLs, not files). The ffmpeg inside the steps → the container (2.).
4. **Crons**: `vercel.json`'s two crons → Cron Triggers on the Worker (`/api/cron/backup`, `/api/cron/reconcile`, the
   same handlers, `CRON_SECRET` unchanged); the trending daily walk → a Workflow on a cron schedule.
5. **Deploy**: `opennextjs-cloudflare build && deploy` from the shell, or Workers Builds from the repository (3,000 free
   build minutes a month; whether a **private organization** repository is accepted on the Free / Paid plan is not
   stated in the docs — if not, a GitHub Action running wrangler is the supported path and costs nothing).
6. **Env**: the same names; `NEXT_PUBLIC_*` still inlined at build time; secrets as Worker secrets (128 per Worker on
   Paid, 5 KB each — ours fit); the container gets its own env list (R2, Supabase service role, OpenRouter).

## What stays exactly as it is
Supabase (Postgres, RLS, auth, pg_cron, Realtime — D1 is SQLite, not a replacement), Resend (the Workers email binding
sends only to verified addresses), OpenRouter (AI Gateway proxies providers, it is not one; Workers AI has no Gemini),
RunPod (no custom GPU containers on Cloudflare), the agency feed, GitHub, R2 and the zone (already here).

## Money
| | today (Vercel Hobby + Trigger Free) | later on Vercel (Pro + Trigger Hobby) | Cloudflare |
|---|---|---|---|
| hosting | $0 | $20 (+$20 a second deploying seat) | Workers Paid $5 |
| steps | $0 | $10 | in the $5 (10 M requests, 30 M CPU-ms, 500 k steps included) |
| media | — | — | container: 25 GiB-h memory + 375 vCPU-min included; a `basic` instance warm all month ≈ $6 |
| | **$0** | **$30–50** | **≈ $5–15** |
Plus: no "Pro to deploy an organization's private repo" condition, no commit-author rule.

## Risks, in order
1. **Bundle size.** The Worker limit is 64 MiB uncompressed (Workers limits, 2026-10-29). Our `.next/server` is 92 MB
   on disk, but that is every route's chunks plus duplicates; the OpenNext bundle is one server bundle. **First step of
   the slice: `opennextjs-cloudflare build` on a branch and read the "Total Upload" line.** Over the limit → split
   (the MCP server and the API as a second Worker behind a service binding).
2. **The container path is new to this code.** Prove it with ONE route first (`/api/media/poster`: smallest, no user
   input beyond a key), then trim, then the rest.
3. **Memory on the web Worker.** Any route that buffers a whole file must stream or hand the work to the container
   (`/api/export/zip` — check it streams; the walk's `prod-api-session-check.mjs` covers trim and sharp already).
4. **OpenNext vs the long tail**: `serverExternalPackages`, `outputFileTracingIncludes` (the ffmpeg binary — gone with
   the container), the `after()` use (supported), `maxDuration` exports (ignored — fine).
5. **Cold starts**: a Worker is ~0; the container 1–3 s on the first media call after 10 idle minutes — keep it warm
   with a Cron Trigger ping if that matters.

## Order (an Opus slice; Fable-style gates)
1. Branch `cf-host`. `opennextjs-cloudflare build` → the size line (risk 1). Stop and decide if over 64 MiB.
2. The media container: Dockerfile (node 22, ffmpeg, sharp), the six modules behind HTTP, `wrangler.jsonc`
   `containers` + the Durable Object; `/api/media/poster` through it on a preview Worker → the prod-check routes.
3. Trim, seconds, prep-clip, decode, frames — one by one, each with its golden.
4. Workflows: `worker.ts` glue + the six tasks; the trending copy / reconcile / daily; a paid Wan run end to end on the
   admin account (Daniel's gate).
5. Cron Triggers, the env, the domain on the Worker (`www.ascensuslab.com` route; the apex redirect as a Bulk Redirect),
   `prod-api-session-check.mjs` with `BASE=` the Worker's preview host, then the switch of the DNS.
6. Retire the Vercel project and the Trigger.dev project; `WORKFLOWS_WORKER` gets a third value or the setting goes.
Estimate: 3–5 agent-days plus the walks; nothing of it blocks the copy's launch on the known stack — do it after.

## Sources (read 2026-10-30)
- Workers limits (2026-10-29): https://developers.cloudflare.com/workers/platform/limits/
- Workers pricing: https://developers.cloudflare.com/workers/platform/pricing/
- OpenNext on Cloudflare (features, Next 16, Node middleware, images, R2 cache): https://opennext.js.org/cloudflare ·
  https://opennext.js.org/cloudflare/get-started · https://opennext.js.org/cloudflare/known-issues
- Cloudflare's Next.js guide (vinext recommended, OpenNext as the other path, 2026-08-25):
  https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/ · vinext: https://github.com/cloudflare/vinext
- Containers (instances, limits, lifecycle, pricing): https://developers.cloudflare.com/containers/ ·
  https://developers.cloudflare.com/containers/platform/limits/ · https://developers.cloudflare.com/containers/pricing/ ·
  https://developers.cloudflare.com/containers/concepts/architecture/
- Workflows (limits, pricing): https://developers.cloudflare.com/workflows/reference/limits/ ·
  https://developers.cloudflare.com/workflows/reference/pricing/
- Workers Builds limits: https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/
- Vercel Hobby and organization repositories: https://community.vercel.com/t/why-cant-hobby-accounts-deploy-from-organizations/10015
