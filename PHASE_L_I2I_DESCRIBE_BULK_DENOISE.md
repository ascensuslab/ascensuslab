# Phase L — i2i character describe + per-run bulk denoise

Everything since `PHASE_K_BULK_GENERATION.md`. Two parts: post-spec deltas that already
shipped inside the Phase K commit (`eedc157`), and two new features currently in the
working tree. Reviewed/cleaned by Fable 5 on 2026-07-26.

---

## 1. Post-spec deltas already live in `eedc157`

The Phase K spec doc predates these; the commit includes them:

- **Bulk denoise recalibrated 0.31 → 0.46.** §1's table says 0.31; a blind 2-rater
  ranking study (elena + anna, 42 images × 6 values, 2026-07-24) showed high denoise
  wins with no correlation to subject size — a fixed value beats auto-denoise. 0.46 is
  the calibrated default (now in `src/lib/bulk-defaults.ts`, see §3).
- **Zip download hardened against the Cloudflare edge-cache trap.** Images cached at the
  edge *before* the bucket CORS rule existed (or from no-Origin `<img>` loads) are served
  without `access-control-allow-origin` forever — `cache: "reload"` can't reach past the
  edge. The zip fetch now appends a unique `?cors=` param (forces a MISS → R2 → correct
  headers) + retries ×3. Ops side: `storage.realstagram.ai` has a bucket CORS policy
  (GET/HEAD for `realstagram.ai`, `www.`, `localhost:3000/3005`).

---

## 2. i2i character describe (studio) — NEW, uncommitted

"The bulk describe, but inside the Img → Img tab, for exactly one image, without
switching tabs." Grok only; the Describe tab (WaveSpeed) is untouched, as are t2i,
grid, and `/api/generate`.

### Flow

```
source image (already staged to R2) → POST /api/i2i/describe {imageUrl, features}
  → Grok scene caption (same system prompt as bulk, verbatim)
  → final prompt = Prefix + caption
  → auto:   queue() through the normal studio i2i submit (current studio settings)
  → review: fills the prompt box; user edits, then hits Generate
```

### The panel (i2i tab only, between Source image and Prompt)

| Control | Behavior |
|---|---|
| **Character picker** | Saved characters (same `characters` table as bulk). Picking one fills the studio's custom-LoRA field (+strength), Prefix (= `trigger, `), and Features. All stay editable per run — the saved row is never mutated. |
| **Prefix** | Free text, literally prepended to Grok's caption. NOT bulk's camera text — if you want `Iphone 16 PRO max, HDR quality,` you type it. Note: literal means literal — a bare `ariaof` with no trailing comma/space concatenates directly. |
| **Features** | The `[INPUT CHARACTER FEATURES]` substitution for Grok. |
| **Describe + Generate** | Auto path: caption → immediate submit with the prompt override (`queue(promptOverride)` — avoids the setState flush race). |
| **Describe** | Review path: caption → prompt box only. The "check before you spend" button. |
| **Save character** | Persists LoRA URL + Prefix(→trigger, trailing comma stripped) + Features to `characters` (server re-validates the HF URL with HEAD). |

- Describe costs nothing (Grok absorbed, like bulk captions); the generation is a
  normal 100 cr studio generation at **your current i2i settings** (model, sampler,
  denoise, LoRA stack) — Grok only writes the prompt.
- Editing Prefix/Features deselects the picker (so re-picking the character is a
  "reset to saved"); the LoRA field it filled stays.
- No LoRA selected at all is valid: features + prefix alone still describe + generate.

### Server

- `src/lib/grok.ts` — the ONE Grok captioner: xAI `grok-4.3-latest`, max_tokens 4096,
  temp 0.7, `detail: "high"`, public URL (no base64), 55s abort, system prompt verbatim
  from Phase K §2. Bulk's caption route and the new route both call it — the prompt
  can never drift between bulk and studio.
- `src/app/api/i2i/describe/route.ts` — session-gated, stateless, `{imageUrl, features}`
  → `{prompt}` (raw caption; the client prepends its prefix). `GET` = `{keySet}` health.
  `maxDuration = 60`.
- `src/app/api/bulk/caption/route.ts` — refactored onto `grok.ts`, behavior identical
  except one improvement: a missing `GROK_API` key now marks the item failed
  (retryable) instead of returning a bare 500.

### Verified (test account, real spend)

Picker filled all three fields from one pick; review filled the prompt box with a real
prefixed caption; auto ran Grok → one i2i generation → completed on R2 at exactly
100 cr with `params.imageUrl` persisted (Reuse-ready) and **denoise 0.85 = the studio
control**, proving studio settings are honored (not bulk's recipe).

## 3. Per-run bulk denoise — NEW, uncommitted

Denoise is now the one §1 knob exposed per bulk run.

- `/bulk` setup: **Denoise** slider + typed number (0.01 step, mirrors the grid-denoise
  control), default 0.46 labeled "· calibrated" until changed.
- Snapshotted into `bulk_batches.params.denoise` at create — **no DB migration**
  (rides the existing jsonb), and a running batch can't be skewed by later edits,
  same isolation as trigger/features.
- `/api/bulk/generate` reads it via `normalizeBulkDenoise`: valid (0, 1] passes
  (rounded to 2 dp); invalid/absent — including every pre-feature batch — **falls back
  to 0.46** (fallback, not clamp: `1.5` becomes 0.46, not 1).
- Batch page header now shows the run's value (`… · denoise 0.72 · 12 images`), so
  past batches are self-documenting.
- `src/lib/bulk-defaults.ts` — `BULK_DEFAULT_DENOISE` + `normalizeBulkDenoise`, shared
  by the setup UI and both API routes.

Verified: normalizer 8/8 (pass-through, rounding, junk/legacy fallback); the value
lands on the KSampler with the rest of §1 untouched (chain order re-asserted);
live UI syncs slider↔number; batch stored 0.72; hostile `denoise: 99` stored as 0.46;
header renders it. Probe batches deleted, zero credits spent.

## 4. Review cleanups (Fable 5, this pass)

- Removed dead `BULK.denoise` from `/api/bulk/generate` (both use sites read the
  per-batch value; the field was write-only — an editing trap) + its now-unused import.
- Corrected comments claiming the denoise is "clamped" (it falls back to the default).
- Fixed `1 images` pluralization on the batch page header.
- Audited the rest of the diff: `queue(promptOverride)` threads the override through
  all three prompt sites; the main Generate button is wrapped (`() => queue()`) so the
  MouseEvent can't become the override; `window.prompt` correctly dodges the `prompt`
  state shadow; caption-failure semantics unchanged. No further issues found.

## 5. Files touched since `eedc157`

```
new:  src/lib/grok.ts                      shared Grok captioner (system prompt lives here)
new:  src/lib/bulk-defaults.ts             calibrated denoise default + normalizer
new:  src/app/api/i2i/describe/route.ts    studio describe endpoint
mod:  src/app/page.tsx                     i2i describe panel + queue(promptOverride)
mod:  src/app/api/bulk/caption/route.ts    → grok.ts
mod:  src/app/api/bulk/batch/route.ts      accepts + snapshots denoise
mod:  src/app/api/bulk/generate/route.ts   per-batch denoise; dead config removed
mod:  src/app/bulk/page.tsx                denoise slider + number control
mod:  src/app/bulk/[batchId]/page.tsx      denoise in header; plural fix
mod:  src/app/globals.css                  .describe-panel styles
```

No DB changes. No new env vars (`GROK_API` already on Vercel). tsc / lint / build clean.
