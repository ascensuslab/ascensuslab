# 2026-12-07 · OP5a · A finished paid video is saved even when the faststart copy fails (NE-5)

**Ask.** The 12-07 audit (NE-5), overnight brief section A1, on Bartolic's overnight word of 12-07 ("merge and apply
anything … dont spend any money"). Nothing paid was called to build or prove this.

**What was wrong.** Both Atlas settles (`settleWanRow` for Wan / upscale rows, `settleRun` for model runs) had their
own copy of: `fetch(url, { signal: AbortSignal.timeout(45_000) })`, Content-Length ≤ 60 MB → read the whole body →
faststart remux → put. The 45 s also covered reading the body, a response with no Content-Length was buffered whole
whatever its size, and ANY failure left the row in flight; after 2 h the row failed and the paid video was lost to the
person (recoverable only by hand from the prediction id).

**What it does now.** One helper, `mirrorVideoToR2` (`src/lib/faststart.ts`), used by both settles:
- provider answer not 2xx → throws at once, the row stays in flight as before (no second request);
- no Content-Length, an unreadable one, or over 60 MB → the already-open body is streamed to R2 as is (no remux, no
  second request);
- otherwise as before: read whole under 45 s, faststart remux when the moov sits at the end, put — **what is stored
  when this works is unchanged** (remux vs provider bytes stays Bartolic's decision, NE-6 / PF-12);
- ANY failure of that buffered copy (time-out, body read, put, a network error before the headers) → the provider's
  file is fetched again and streamed to the SAME key in the same attempt. Only a failure of that stream keeps the row
  in flight.
- `streamBodyToR2` (`src/lib/r2.ts`) is the one streaming writer; `mirrorUrlToR2` now uses it.

**Killed mid-stream.** The webhook route has `maxDuration` 120, the reconcile routes 60. `@aws-sdk/lib-storage`
`Upload` makes the object visible only on PutObject / CompleteMultipartUpload, so a function killed mid-stream leaves
no half object under the final key (stray multipart parts are never listed as objects). The row is still
pending/processing, so the next webhook retry, `/api/reconcile` or the cron sweep settles it again, same key. A slow
provider can still exceed a 60 s reconcile (45 s buffered + the stream); the webhook's 120 s is the main path.

**Proof without paying.** `scripts/video-mirror-golden.mts` (`npm run video-mirror:golden`): a local HTTP server as
the provider, the R2 client's `send` stubbed, the database a stub, the time limit shortened to 400 ms
(`videoMirrorLimits`). The settle is driven as the webhook drives it. Cases: healthy (stored faststart, as before) ·
no Content-Length (provider bytes, completed) · body stalls (fallback, completed in the same attempt, 2 GETs) ·
buffered put throws (fallback, completed) · provider 404 / 500 (in flight, nothing stored, no write) · model run with
a stalled body (completed, `params.run.outputs`). **On main 3a6870c: 10 of 20 fail** (no-length stored remuxed, stall
→ in flight after 45 s, put failure → in flight, model run stall → in flight); on the branch 20/20.
What could NOT be proven without a paid call: a real Atlas CDN's behaviour (whether it sends Content-Length, its
speed) — the code no longer depends on either.

**Gates.** `npx tsc --noEmit` 0 · eslint on the changed files 0 · `wan:golden` 7/7 · all goldens on a clean main
worktree vs the branch: identical except the new suite; models-run and workflows-parity failing lines identical after
normalising ports and random ids (the "same bytes" failures that are red on main stay red — that is the remux
decision's alarm, not repinned).

**Files.** `src/lib/faststart.ts`, `src/lib/r2.ts`, `src/lib/wanSettle.ts`, `scripts/video-mirror-golden.mts`,
`package.json`.

**Migration?** None.
