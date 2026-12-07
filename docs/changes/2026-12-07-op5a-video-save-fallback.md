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

**A time bound on the whole copy (the audit's read).** `mirrorVideoToR2(url, target, { budgetMs })`: every request and
every stream (direct or fallback) listens to one clock for the whole call; when it ends the upload is aborted (no object
under the key) and the call throws into the settle's catch, so the row stays in flight and still fails with words past
`GIVE_UP_MS` (2 h) — the platform never kills the function mid-copy with the catch unrun. The buffered try takes at most
half the budget and never over 45 s. Each settle passes what its function leaves (`WanSettleOpts.mirrorBudgetMs`): the
Atlas webhook (maxDuration 120) until 105 s after its start; `/api/reconcile` (60) until 48 s; the cron sweep (60) until
5 s before its end (`reconcileUserGenerations(…, { endsAt })`, at least 5 s a row); the worker's poll
(`tick.ts serviceRun`, no platform limit) its own time, `pollMirrorBudget` = at least 25 s and at most 105 s; anything
else the smallest default, 25 s. The buffered put listens to the same clock (`putBytesToR2(…, signal)`), and the remux
(its own 15 s limit) runs only when that limit and a put still fit in what is left — else the provider's bytes are stored. One log line when a video is streamed for lack of / a large Content-Length (if Atlas sends no
length, every video would skip the faststart copy: the first real runs tell, then a capped read could replace the rule).
Nothing reaches the key before an upload completes; the next webhook retry / reconcile copies it again.

**Proof without paying.** `scripts/video-mirror-golden.mts` (`npm run video-mirror:golden`): a local HTTP server as
the provider, the R2 client's `send` stubbed, the database a stub, the time limit shortened to 400 ms
(`videoMirrorLimits`). The settle is driven as the webhook drives it. Cases: healthy (stored faststart, as before) ·
no Content-Length (provider bytes, completed) · body stalls (fallback, completed in the same attempt, 2 GETs) ·
buffered put throws (fallback, completed) · provider 404 / 500 (in flight, nothing stored, no write) · model run with
a stalled body (completed, `params.run.outputs`) · the provider stalls on every request (B: in flight within the 0.9 s
budget, nothing stored; a row past 2 h fails with the words; a stalled no-length stream cut too). **On main 3a6870c: 14 of 25 fail** (no-length stored remuxed, stall
→ in flight after 45 s, put failure → in flight, model run stall → in flight); on the branch 28/28 (with B and W: a slow download the smallest default cuts is saved with the poll's budget).
What could NOT be proven without a paid call: a real Atlas CDN's behaviour (whether it sends Content-Length, its
speed) — the code no longer depends on either.

**Gates.** `npx tsc --noEmit` 0 · eslint on the changed files 0 · `wan:golden` 7/7 · all goldens on a clean main
worktree vs the branch: identical except the new suite; models-run and workflows-parity failing lines identical after
normalising ports and random ids (the "same bytes" failures that are red on main stay red — that is the remux
decision's alarm, not repinned).

**Files.** `src/lib/faststart.ts`, `src/lib/r2.ts`, `src/lib/wanSettle.ts`, `src/lib/generations.ts`,
`src/app/api/webhooks/atlas/route.ts`, `src/lib/workflows/tick.ts`, `src/app/api/reconcile/route.ts`, `src/app/api/cron/reconcile/route.ts`, `scripts/video-mirror-golden.mts`,
`package.json`.

**Migration?** None.
