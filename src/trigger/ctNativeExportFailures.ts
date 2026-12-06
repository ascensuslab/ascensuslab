/**
 * NE3 (2026-12-06) — every failed Content Tracker Native Export run reported to the CRM, once (Adam is alerted there).
 *   ct-native-export-failures   cron every 5 min: the ct-native-export runs that ended FAILED / CRASHED /
 *                               SYSTEM_FAILURE / TIMED_OUT and FINISHED inside this schedule run's window, (previous
 *                               schedule time − 2 min, this schedule time − 2 min] — consecutive windows follow one another,
 *                               so each run is reported once (src/lib/ctExport/nativeDispatch.ts sweepCtNativeFailures).
 * Why a sweep and not the task's onFailure hook: Trigger.dev kills the task's process when it runs out of memory or
 * passes maxDuration, and the hook runs inside that process — those runs (the ones that matter most) would never be
 * reported. The report itself is best-effort (src/lib/ctExport/report.ts): a CRM that does not know the action yet
 * answers 400, nothing is retried.
 *
 * Trigger.dev golden rules:
 * - import from "@trigger.dev/sdk" only, never "@trigger.dev/sdk/v3";
 * - export every task;
 * - use built-in fetch.
 */
import { logger, schedules } from "@trigger.dev/sdk";
import { ctCaller } from "@/lib/ctExport/crm";
import { failureSweepWindowOf, sweepCtNativeFailures, triggerSweepDeps } from "@/lib/ctExport/nativeDispatch";
import { CT_REPORT_TIMEOUT_MS, sendCtFailureReports } from "@/lib/ctExport/report";

export const ctNativeExportFailures = schedules.task({
  id: "ct-native-export-failures",
  cron: "*/5 * * * *",
  maxDuration: 120,
  // one more attempt only when nothing could be read (nothing was sent: no double report)
  retry: { maxAttempts: 2, minTimeoutInMs: 5000, maxTimeoutInMs: 15000, factor: 2 },
  run: async (payload) => {
    const window = failureSweepWindowOf(payload.timestamp, payload.lastTimestamp);
    const deps = await triggerSweepDeps((reports) => sendCtFailureReports(ctCaller({ timeoutMs: CT_REPORT_TIMEOUT_MS }), reports));
    const res = await sweepCtNativeFailures(window, deps);
    const summary = {
      from: window.from.toISOString(),
      to: window.to.toISOString(),
      read: res.read,
      failed: res.failed,
      reported: res.reports.length,
      ...(res.outcome ? { sent: res.outcome.sent, alerted: res.outcome.alerted, refused: res.outcome.refused, unreachable: res.outcome.unreachable } : {}),
    };
    if (res.error && res.read === 0) {
      // the runs list did not answer at all: let the attempt fail so it is retried (nothing was sent yet)
      throw new Error(`ct-native-export-failures: the runs list failed (${res.error})`);
    }
    if (res.failed || res.error) logger.info("ct-native-export-failures", { ...summary, ...(res.error ? { error: res.error } : {}) });
    return summary;
  },
});
