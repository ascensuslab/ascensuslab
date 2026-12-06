/**
 * NE1 (2026-12-05) — Content Tracker Native Export worker task.
 * Downloads one original from our R2 bucket (leaving the original untouched), runs the NATIVE EXPORT pipeline
 * (FFmpeg re-encode + Apple EXIF/MakerNote for stills or QuickTime metadata + stsd header patch for videos),
 * uploads the exported IMG_XXXX copy to R2, and calls the Content Tracker CRM import endpoint.
 *
 * Trigger.dev golden rules:
 * - import from "@trigger.dev/sdk" only, never "@trigger.dev/sdk/v3";
 * - export every task;
 * - use built-in fetch.
 */
import { AbortTaskRunError, logger, metadata, task } from "@trigger.dev/sdk";
import type { CtNativeExportPayload } from "@/lib/ctExport/nativeDispatch";
import { nativeExportThreadsOf } from "@/lib/ctExport/nativeDispatch";
import { processCtNativeExport } from "@/lib/ctExport/nativeWorker";

export const ctNativeExport = task({
  id: "ct-native-export",
  queue: { name: "ct-native-export" },
  concurrency: { total: 4 },
  // NE2 (2026-12-06): every video died on the small-1x default (0.5 vCPU / 0.5 GB) — the worker was OOM-killed before
  // the catch below could write metadata.error. Measured on the real Wan clip (720×1280, 10 s) in a Trigger-like
  // container: ~300 MB of ffmpeg with 2 threads, ~974 MB when ffmpeg sized its threads from 32 visible host cores.
  // The video commands now use fixed threads (NATIVE_EXPORT_FFMPEG_THREADS) and a bounded self-overlay; this machine
  // leaves room for the Trigger runtime on top. An advanced video asks for medium-2x per run (nativeExportMachineOf);
  // a run still killed for memory retries once on the bigger machine.
  // NE3 (2026-12-06): a photo is enqueued on small-2x (1 GB: a 12 MP photo peaks at ~0.5 GB, killed on small-1x with
  // host-sized threads — measured), an advanced video's wave warp runs in the engine (720p self-overlay 220 s → 50 s,
  // 1080×1920 15 s → 168 s on 2 vCPU), ffmpeg's threads go through nativeExportThreadsOf (2: nothing measured beat it),
  // and every failed run is reported to the CRM by the ct-native-export-failures sweep (an OOM kill never reaches this
  // file's code).
  machine: "medium-1x",
  retry: { maxAttempts: 3, minTimeoutInMs: 1000, maxTimeoutInMs: 10000, factor: 2, randomize: true, outOfMemory: { machine: "medium-2x" } },
  // NE2: an advanced 1080×1920 15 s clip takes ~10 min of compute on 2 vCPU (measured); 900 s left no margin
  maxDuration: 1800,
  run: async (payload: CtNativeExportPayload, { ctx }) => {
    logger.info("ct-native-export start", {
      labId: payload.labId,
      kind: payload.kind,
      country: payload.settings.country,
      city: payload.settings.city,
      device: payload.settings.device,
      platform: payload.settings.platform,
      advanced: payload.settings.advanced,
      machine: ctx.machine?.name,
    });
    try {
      const threads = nativeExportThreadsOf(ctx.machine?.cpu);
      const res = await processCtNativeExport(payload, ctx.run.id, undefined, { threads });
      if (res.nonRetryableError) {
        metadata.set("error", res.nonRetryableError.slice(0, 300));
        logger.error("ct-native-export non-retryable error", { labId: payload.labId, error: res.nonRetryableError });
        throw new AbortTaskRunError(res.nonRetryableError);
      }
      logger.info("ct-native-export done", {
        labId: res.labId,
        filename: res.filename,
        city: res.city,
        device: res.device,
        crmState: res.crmState,
        model: res.model,
      });
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      metadata.set("error", msg.slice(0, 300));
      throw err;
    }
  },
});
