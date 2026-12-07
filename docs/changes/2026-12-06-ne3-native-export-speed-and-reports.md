# NE3 · Native Export: advanced video ~4× faster, photos on the smallest safe machine, every failure reported to the CRM

**Date:** 2026-12-06
**Triggered by:** NE2 made videos work on Trigger.dev but an advanced export stayed slow (720p self-overlay ≈ 3–4 min,
1080×1920 15 s ≈ 10 min); photos had moved to medium-1x with the task default; a failed export was only visible in the
Lab, nobody was alerted.
**No SQL migration.** Needs a Trigger.dev deploy (worker files + a new scheduled task) to take effect. The CRM side of
the report (`action: "report"`) is not shipped yet: until it is, the CRM answers 400 and nothing else happens.

## 1. Advanced video speed

Measured on the VPS in the NE2 Trigger-like container (`node:21.7.3-bookworm-slim` + apt ffmpeg 5.1), hard
`--cpus` / `-m` limits, real Wan clip 720×1280 10 s, seed 777, default settings (self-overlay on).

- The wave warp (`geq` with four sines per pixel, interpreted) was **~82 %** of an advanced export (main pass 194 s →
  34 s without it). It has no time term, so `src/lib/nativeExport/warp.ts` computes each output pixel's source position
  once per run and applies it to every frame as a bilinear lookup, with ffmpeg 5.1's exact getpix math (clip, truncation,
  8-bit truncating store). 15 ms vs 696 ms per 720p frame; on 30 real frames 278 of 41 M bytes differ by 1 (99.9 dB).
- The advanced pass is split in two ffmpeg processes with the warp in between (raw yuv420p through pipes):
  `pre` = the chain up to the warp, `post` = the rest + the encoder with the very same output options. Raw video loses
  timestamps, so the split only runs when the source's timeline is exactly regular (`probeExactTimeline`: start 0,
  pts = n·step) and is restored exactly (`-framerate den/(step·num)` + `settb`); any other source keeps the old single
  pass. The engine records `wave_warp: "engine"` in the run's params.
- Threads: more threads were tried and not adopted (see table). `nativeExportThreadsOf` = 2 on every machine.
- x264 presets were not changed (any change re-encodes differently; the warp alone gave the gain).

| Run (container limits) | Before | After | Output |
| --- | --- | --- | --- |
| advanced + self-overlay 720p 10 s (2 vCPU / 4 GB) | 219.7 s, peak 767 MB | **49.6 s**, peak 769 MB | PSNR 46.8 dB avg (min 45.7) vs before, same 294 frames, size, streams |
| same, 4 threads | 162 s (single pass) | 49.3 s, peak 803 MB | no gain → not adopted |
| advanced + self-overlay 1080×1920 15 s (2 vCPU, **2.4 GB hard**) | ~593 s (NE2) | **168 s**, peak 1956 MB (49 % of medium-2x) | — |
| plain 720p 10 s (1 vCPU / 2 GB) | 44.6 s, 358 MB | 44.8 s, 357 MB | identical (PSNR ∞) |
| plain 720p, 1 thread | — | 40.1 s | 43.9 dB < 45 floor → not adopted |
| plain 1080×1920 15 s (1 vCPU, **1.2 GB hard**) | ~129 s (NE2) | 135 s, peak 583 MB (29 % of medium-1x) | — |

(Peaks are the cgroup's `memory.peak`, page cache included. The 46.8 dB is above the ~46.6 dB floor of "same pipeline,
only encoder threads changed": x264 ABR output never stays bit-identical after any change.)

Also: the self-overlay extract and the split's `pre` read with `-noautorotate` at the coded size, so a clip with a
rotation flag is turned once (before: the overlay frames were turned, the main pass kept the flag). Lab generations
carry no rotation; the golden checks both paths agree on such a clip (49.8 dB).

## 2. Photos

`nativeExportMachineOf("image")` = **small-2x** (1 vCPU / 1 GB). Real image pipeline, 12 MP PNG (3024×4032, 26 MB):

| Limit | Peak | Result |
| --- | --- | --- |
| 0.5 vCPU / 0.5 GB, ffmpeg sees 2 cores | 505 MB (PNG), 477 MB (JPEG) | passes, **no margin** |
| 0.5 vCPU / 0.5 GB, filter threads sized for a 32-core host | — | **killed (OOM)** |
| 1 vCPU / 1 GB, 2 cores / 32 threads | 514 / 566 MB | passes, 3.4–4.6 s |

Same decoded pixels (md5) and the same choices on every run; only the random `photo_id` differs, as always.

## 3. Failure reports (CRM contract)

`{ action:"report", event:"export_failed", labId, reason(≤300), runId?, kind?, model?, by? }` through `ctCaller` →
`200 {ok:true, alerted}`. `src/lib/ctExport/report.ts`: never throws, sequential, stops at the first "no answer", 8 s
timeout, a `console.warn` summary when anything was refused or not sent. `reason` = the text the Lab shows.

- **Synchronous exports** (`POST /api/ct-export`): sent after the answer (`next/server` `after()`), so the user waits for
  nothing. Reported codes: `bad_url`, `bad_request`, `ct_unreachable`, `ct_refused`, `relay_refused`, `ct_error`,
  `lab_error` (a thrown route, and a Native Export enqueue that failed). Not reported: user-side refusals (`not_saved`,
  `saved_without_model`, `trashed`, `not_an_output`), the page's questions (`character_*`, `model_*`), the session
  (`lab_session`, `lab_refused`, `SessionRefusal`), dry checks.
- **Native Export runs:** not `onFailure` — it runs inside the task's process, and an OOM kill or maxDuration kill
  skips it. A scheduled task `ct-native-export-failures` (every 5 min) lists the `ct-native-export` runs that ended
  `FAILED` / `CRASHED` / `SYSTEM_FAILURE` / `TIMED_OUT` and **finished** inside `(previous schedule time − 2 min, this
  schedule time − 2 min]` (first run: one interval; a gap: at most 24 h back). Consecutive windows touch, so each run is
  reported once, with no marker to store. The list asks for runs created up to 4 h before the window (maxDuration is
  30 min). `reason` = `metadata.error`, else the run's error (`runs.retrieve`), through `nativeFailureText`; labId from
  the `ct_lab:` tag; kind/model/by from the run metadata (added at enqueue). The schedule retries only when the list did
  not answer at all (nothing sent yet: no double report).

## Gates

`npx tsc --noEmit && npx eslint <changed files> && npm run wan:golden && npm run unified-studio:golden &&
npm run studio:template-prompts-golden && npx tsx scripts/native-export-golden.mts && npx tsx
scripts/ct-export-golden.mts && npm run build` — `npm run lint` still fails on main's 2 errors (SwapTry.tsx React
Compiler memo deps, VideoStill.tsx setState in an effect): not trivial without a behaviour change, left to their owner.

## Not verified

- No real Trigger.dev run (no deploy): the schedule's `lastTimestamp`, `runs.list` freshness (the 2 min lag) and
  `ctx.machine` are read from the SDK, not observed live.
- The CRM's report action is not live (400 until it ships).
- Trigger.dev host core counts (the image 32-thread case is emulated).
- The warp vs ffmpeg ≥ 6's geq: borders differ (newer edge rule); the container's ffmpeg 5.1 matches.
