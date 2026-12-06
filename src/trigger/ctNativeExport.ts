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
import { processCtNativeExport } from "@/lib/ctExport/nativeWorker";

export const ctNativeExport = task({
  id: "ct-native-export",
  queue: { name: "ct-native-export" },
  concurrency: { total: 4 },
  maxDuration: 900,
  run: async (payload: CtNativeExportPayload, { ctx }) => {
    logger.info("ct-native-export start", {
      labId: payload.labId,
      kind: payload.kind,
      country: payload.settings.country,
      city: payload.settings.city,
      device: payload.settings.device,
      platform: payload.settings.platform,
      advanced: payload.settings.advanced,
    });
    try {
      const res = await processCtNativeExport(payload, ctx.run.id);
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
