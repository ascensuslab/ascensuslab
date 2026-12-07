# NE2 · Native Export of a video works on Trigger.dev (memory bounded, clearer failure)

**Date:** 2026-12-06
**Triggered by:** every video sent to the Content Tracker with Native Export failed ~10–15 s after the run started, before any CRM call; the Lab only said « Native export failed. » (photos fine since NE1b).
**No SQL migration needed.** Needs a Trigger.dev deploy (worker files changed) to take effect.

## Root cause (reproduced)

Reproduced on Linux in a Trigger-like container (`node:21.7.3-bookworm-slim` + apt `ffmpeg` 5.1 + `libimage-exiftool-perl`, the same as the build extensions) with the real failing Wan 3.0 clip (720×1280, 10 s, 30 fps, AAC), running the real `runNativeExport` code, peak memory from the container's cgroup:

| Run | Peak | On 0.5 GB (small-1x) |
| --- | --- | --- |
| plain, ffmpeg sees 2 cores | ~300 MB | passes |
| plain, ffmpeg sized for 32 host cores (`-threads 0` + auto decoder/filter threads) | **~974 MB** | **killed** |
| advanced, no self-overlay, 2 cores | ~345 MB | passes |
| advanced + self-overlay (default), 2 cores | **~664 MB** | **killed** |

- The task set no `machine`, so it ran on Trigger.dev's default **small-1x (0.5 vCPU / 0.5 GB)**.
- The video commands used `-threads 0` and left decoder and filter threads on auto: ffmpeg and x264 size their thread pools (and the frames each thread holds) from the cores the container *sees*, which on a cloud host is the whole machine. Memory then grows with the host, not the clip.
- The self-overlay pass (`split` + `reverse` + `overlay`) holds every decoded frame of the clip in RAM, twice (the `reverse` buffer and the queued `split` branch). Memory grows with clip length × resolution.
- When the machine runs out of memory, the platform kills the whole task process, so the task's own `catch` never writes `metadata.error` and the Lab fell back to the bare text.

## Fix

1. **Fixed ffmpeg threads for every video command** (`profiles.ts` `NATIVE_EXPORT_FFMPEG_THREADS = 2`; `render.ts` `videoThreadArgs()`): decoder `-threads 2` before `-i`, `-filter_threads 2 -filter_complex_threads 2`, encoder `-threads 2` (was `0`). Memory no longer depends on the host. The photo command is unchanged (NE1b choices byte-for-byte).
2. **Bounded self-overlay** (`advanced.ts` `selfOverlayCommand`, `render.ts` `buildRawVideoExtractCommand` / `runFfmpegWithReversedRaw`, `engine.ts`): the clip is decoded once to a raw yuv420p file in the run's temp folder, then streamed **backwards** frame by frame (with backpressure) into the blend as input 1 on `pipe:0`. Same blend: same alpha (0.05), same `overlay=shortest=1`, same libx264 `-crf 18 -preset fast`, same AAC. Memory is a few frames whatever the length; the raw file is deleted right after the blend.
3. **Machine** (`src/trigger/ctNativeExport.ts`): `machine: "medium-1x"` (1 vCPU / 2 GB), `retry.outOfMemory → medium-2x`, `maxDuration` 1800 s. An **advanced** video is enqueued on `medium-2x` (2 vCPU / 4 GB) per run (`nativeDispatch.ts` `nativeExportMachineOf`), because its filter chain is CPU-heavy.
4. **The Lab says why a run died** (`nativeDispatch.ts` `nativeFailureText`): when a failed run has no `metadata.error`, the status reads the run's own error (`runs.retrieve`) and status: « Native export ran out of memory on the worker… », « …took too long and was stopped. », « Native export failed: <message> », « …crashed on the worker. » The task's own error still wins when it wrote one.

## Verification

- `scripts/native-export-golden.mts` (e1, e2, f): no `-threads 0` in video commands and fixed threads everywhere; photo command untouched; self-overlay reads `pipe:0` with no `reverse`/`split`; the reversed raw stream really plays frames last-first; live advanced + self-overlay export; machine choice; failure texts.
- Gate chain (tsc, lint, wan, unified-studio, template-prompts, native-export, ct-export goldens, build) all joined by `&&`. `npm run lint` on origin/main 380f2798 already has 2 errors in files this change does not touch (`SwapTry.tsx`, `VideoStill.tsx`), so the chain used eslint on the touched files (0 problems) in its place.
- VPS, same Trigger-like container, after the fix (memory caps are hard: `--memory-swap` = `-m`; cgroup peaks include reclaimable page cache of the temp files):
  - real Wan clip, plain, 1 vCPU / 1 GB: passes, 48 s, peak ~280 MB;
  - real Wan clip, advanced + self-overlay, 2 vCPU / **512 MB**: passes, 186 s (was killed before);
  - 1080×1920 15 s clip (the Wan clip scaled + looped), plain, 1 vCPU / 1 GB: passes, 129 s, peak ~520 MB;
  - same 1080p clip, advanced + self-overlay, 2 vCPU / **768 MB**: passes, 593 s (the old in-RAM reverse would need ~2.8 GB for its frames alone);
  - every output is a valid QuickTime `.mov` (ffprobe: h264 + AAC, expected size, ~30 fps frame count; exiftool: Make Apple, Model iPhone 17 Pro Max, CompressorName H.264, VendorID Apple, GPSCoordinates, CreationDate, MajorBrand Apple QuickTime), no temp files left.
- Old in-RAM self-overlay vs the new streamed one on the real clip: same 300 frames, PSNR 49.7 dB average (min 47.2 dB) — the same picture.
- `maxDuration` raised 900 → 1800 s: the 1080p 15 s advanced run took ~600 s of compute on 2 vCPU.
- Temp disk: the reversed copy is raw (720×1280 10 s ≈ 415 MB, 1080×1920 15 s ≈ 1.4 GB) in the run's temp folder; Trigger.dev machines have 10 GB of disk.

## Not verified

- A real run on Trigger.dev (no deploy from this change; Trigger logs not reachable). The host core count of Trigger's machines was not observed; the 32-core figure is an emulation (explicit thread counts), and the fix no longer depends on it.
