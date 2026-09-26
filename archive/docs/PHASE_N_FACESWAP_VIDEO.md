# Phase N — Turbo freeze, Faceswap in the studio, /video admin surface

> **Faceswap REMOVED 2026-08-22 (Daniel).** The studio runs three things:
> text-to-image, image-to-image and video. `/api/faceswap`, `src/lib/faceswap*`,
> the Faceswap tab and its param surface are all deleted. Historical
> `mode='faceswap'` rows stay readable everywhere; Reuse restores them onto
> image-to-image with a caveat toast. The rest of this phase (turbo freeze,
> /video) is unaffected. This document stays as the historical record.

Follows `PHASE_M_FIXES.md` (infra). This phase is the app side: what clients see.
Decisions confirmed by Daniel 2026-07-28: faceswap = 4th studio mode tab with the FULL
parameter surface at 100 cr; the wan/scail test page is admin-only until the client
subset is curated; turbo stays frozen but lives on in the codebase.

## 1. Turbo + Grid freeze — SHIPPED (`7dd0c43`)

One flag, `src/lib/frozen.ts` (`TURBO_FROZEN = true`):
- Studio defaults to Raw; Turbo button + Grid tab disabled with a "temporarily
  unavailable" note (grid runs on the turbo image, so it freezes with it).
- Reuse of an old turbo/grid row restores onto Raw with a notice instead of silently
  arming a dead submit.
- `/api/generate` 400s turbo/grid submits **before any deduct** — stale clients fail
  cleanly instead of burning a submit→404→refund cycle. `?dryRun=1` stays open (costs
  nothing; the parity tooling exercises turbo graphs).
- Un-freezing = recreate the endpoint, point `RUNPOD_TURBO_ENDPOINT` at it, flip the flag.

## 2. Faceswap — 4th studio mode tab (uncommitted, E2E green)

Runs on the SAME raw endpoint (the unified krea image serves both contracts, Phase M).

### How it works
- `src/lib/faceswap-schema.json` — GENERATED from the worker's node schema
  (comfyui-test-bench `list_params krea_faceswap --json`, slimmed). Enums/ranges are
  literally what ComfyUI accepts. Regenerate when the worker graph changes.
- `src/lib/param-spec.ts` — the shared validation engine (type/enum/range check +
  dotted→nested), used by faceswap AND the video surfaces.
- `src/lib/faceswap.ts` — spec + blocklist. Everything is client-editable EXCEPT
  plumbing: `model.*` (one valid file each, baked), `output.filename_prefix` (R2 path
  logic), `detect.model_name` (single detector), `sampler.seed` (aliased by root `seed`).
- `/api/faceswap` — validates every override against the spec (unknown/blocked = hard
  400), HF-regex + HEAD-checks the character LoRA BEFORE any deduct, resolves the seed
  app-side (reproducible rows), then the exact studio flow via `persistAndSubmit`
  (`mode: "faceswap"`, no DB migration — mode is unconstrained text). Worker returns
  `images`, so webhook/Realtime/history needed zero changes.
- UI: `FaceswapPanel` (character picker from the shared `characters` table + HF URL +
  strength + trigger; `ParamSurface` renders the full surface grouped: sampler [denoise
  = swap strength], mask, detect, resize, composite). The tab reuses the studio's
  image staging, job cards, credits, history, and Reuse (params store the flat override
  map + image + character — restore round-trips).

### Verified (test account, real spend)
Playwright E2E through the dev UI: tab renders (engine hidden, target field shown),
image staged by URL, Aria via public HF URL, `sampler.denoise: 0.5` override → **run
completed in 45 s**, output at the production per-user R2 path
(`generations/<user>/<gen>/output_0.png`), exactly 100 cr, and the DB row carries
mode/params/creditCost/override exactly as Reuse needs.

## 3. /video admin surface — BUILT, VERIFIED, THEN REMOVED (Daniel, 2026-07-28)

A full admin-only wan/scail test page (all 141/87 generated params, dropzones, presigned
driving-video uploads, results as video cards) was built and E2E-verified the same day —
then Daniel asked for the video functionality to be **completely removed** from the app.
Everything was deleted: the page + its component, both API routes, the video schemas and
libs, the admin gate, the wan/scail transport extensions, the mp4 rendering, the env
entries, the presigner dep, and the test video rows in the DB. The app has ZERO
video code. What remains: the RunPod infra (wan/scail endpoints + images, Phase M — 
untouched and working), the generated TS types in comfyui-test-bench, and the shared
`ParamSurface` component (kept — the faceswap tab uses it).

## 4. Env additions

None remaining — the video env entries were removed with the feature. Faceswap needs
nothing new (`GROK_API`, RunPod raw endpoint, R2 all already set).

## 5. Files

```
new:  src/lib/frozen.ts                      turbo freeze flag           (shipped 7dd0c43)
new:  src/lib/param-spec.ts                  shared spec validation engine
new:  src/lib/faceswap.ts + faceswap-schema.json
new:  src/app/api/faceswap/route.ts
new:  src/components/FaceswapPanel.tsx
new:  src/components/ParamSurface.tsx        generic generated-param renderer
mod:  src/app/page.tsx                       faceswap tab + freeze UI
mod:  src/app/api/generate/route.ts          freeze guard
mod:  src/lib/submit-generation.ts           faceswap submit shape
mod:  src/lib/runpod.ts                      faceswap input shape
mod:  src/app/globals.css                    .fsw-* + mode-tabs-4
```
