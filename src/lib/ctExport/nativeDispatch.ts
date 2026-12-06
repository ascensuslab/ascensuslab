// NE1 (2026-12-05) — Lightweight Trigger.dev dispatch & status lookup for Content Tracker Native Export (SERVER-ONLY).
// Worker media processing lives separately in nativeWorker.ts so Next.js API routes stay thin and warning-free.

import { triggerTask, workerReady } from "@/lib/workflows/worker";
import type { CtKind, CtStatusItemResult } from "@/lib/ctExport/model";
import type { NativeExportSettings } from "@/lib/nativeExport/profiles";
import type { CtFailureReport, CtReportOutcome } from "@/lib/ctExport/report";

export const CT_NATIVE_EXPORT_TASK_ID = "ct-native-export";

export type CtNativeExportPayload = {
  accountId: string;
  labId: string;
  sourceUrl: string;
  kind: CtKind;
  modelChoice: { model: string } | { names: string[] };
  by?: string | null;
  settings: NativeExportSettings;
};

export type EnqueueNativeExportFn = (payload: CtNativeExportPayload) => Promise<{ ok: true; runId: string } | { ok: false; error: string }>;
export type PendingNativeStatusFn = (accountId: string, labIds: readonly string[]) => Promise<Map<string, CtStatusItemResult>>;

const accountTagOf = (accountId: string): string => `ct_ne_${accountId.toLowerCase()}`;
const labTagOf = (labId: string): string => `ct_lab:${labId.toLowerCase()}`;

/** NE2 (2026-12-06) — the Trigger.dev machine for one Native Export run. The task's default is medium-1x (1 vCPU / 2 GB);
 *  an ADVANCED video (perspective/lens/wave chain, optional self-overlay pass) is CPU-heavy so it gets medium-2x
 *  (2 vCPU / 4 GB). NE3: a PHOTO goes on small-2x (1 vCPU / 1 GB), the smallest machine that is safe — measured through
 *  the real image pipeline (12 MP PNG source, 3024×4032 output): 505 MB peak under a hard 0.5 GB limit (no margin), and
 *  KILLED there when ffmpeg sizes its filter threads for a 32-core host (as on Trigger.dev); 514–566 MB under 1 GB, same
 *  pixels and choices (docs/changes/2026-12-06-ne3-native-export-speed-and-reports.md). A run killed for memory still
 *  retries on medium-2x (the task's retry.outOfMemory). */
export type NativeExportMachine = "small-2x" | "medium-1x" | "medium-2x";
export function nativeExportMachineOf(kind: CtKind, settings: Pick<NativeExportSettings, "advanced">): NativeExportMachine {
  if (kind === "image") return "small-2x";
  return settings.advanced === true ? "medium-2x" : "medium-1x";
}

/** NE3 (2026-12-06) — ffmpeg threads for a run's video commands, given its machine's vCPUs (ctx.machine.cpu). Measured
 *  (docs/changes/2026-12-06-ne3-…): 4 threads on medium-2x = no gain on the advanced path (49.3 s vs 49.6 s) and more
 *  memory; 1 thread on medium-1x = 10 % faster but a different encode (43.9 dB, under the 45 dB floor). Nothing beat the
 *  default, so every machine keeps 2 (NATIVE_EXPORT_FFMPEG_THREADS) — the seam stays for a measured change. */
export function nativeExportThreadsOf(cpu: number | null | undefined): number {
  void cpu;
  return 2;
}

/** Enqueue one Native Export → Content Tracker job on Trigger.dev. Never throws. */
export const enqueueCtNativeExport: EnqueueNativeExportFn = async (payload) => {
  if (!workerReady()) {
    return { ok: false, error: "worker_not_configured" };
  }
  try {
    const model = "model" in payload.modelChoice ? payload.modelChoice.model : payload.modelChoice.names[0];
    const h = await triggerTask(CT_NATIVE_EXPORT_TASK_ID, payload, {
      concurrencyKey: payload.accountId,
      machine: nativeExportMachineOf(payload.kind, payload.settings),
      tags: [accountTagOf(payload.accountId), labTagOf(payload.labId)],
      metadata: {
        labId: payload.labId,
        ...(model ? { model } : {}),
        country: payload.settings.country,
        // NE3: what the failure sweep's report says (sweepCtNativeFailures)
        kind: payload.kind,
        ...(payload.by ? { by: payload.by } : {}),
      },
    });
    return { ok: true, runId: h.id };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`ct-native-export: enqueue failed for ${payload.labId}: ${msg}`);
    return { ok: false, error: msg };
  }
};

const QUEUED_RUN_STATUSES = new Set(["PENDING_VERSION", "QUEUED", "DELAYED", "WAITING", "DEQUEUED"]);
const RUNNING_RUN_STATUSES = new Set(["EXECUTING", "REATTEMPTING"]);
const FAILED_RUN_STATUSES = new Set(["FAILED", "CRASHED", "SYSTEM_FAILURE", "TIMED_OUT", "EXPIRED", "CANCELED"]);

/** NE2 (2026-12-06) — the failure text the Lab shows for a failed Native Export run. The task's own catch writes
 *  `metadata.error`; when the worker process itself was killed (out of memory, crash, timeout) that never happens, so
 *  fall back to the run's own error (runs.retrieve) and its status instead of a bare "Native export failed." */
export function nativeFailureText(status: string, metaError?: unknown, runError?: { message?: unknown; name?: unknown } | null): string {
  if (typeof metaError === "string" && metaError.trim()) return metaError.trim().slice(0, 300);
  const msg = typeof runError?.message === "string" ? runError.message.trim() : "";
  const name = typeof runError?.name === "string" ? runError.name.trim() : "";
  const blob = `${name} ${msg}`;
  if (/OOM|out of memory|memory limit|heap limit|SIGKILL/i.test(blob)) {
    return "Native export ran out of memory on the worker. Try again; if it keeps failing, the video may be too long or too large.";
  }
  if (status === "TIMED_OUT" || /maxDuration|maximum compute time/i.test(blob)) return "Native export took too long and was stopped.";
  if (msg) return `Native export failed: ${msg}`.slice(0, 300);
  if (status === "CRASHED") return "Native export crashed on the worker.";
  if (status === "SYSTEM_FAILURE") return "Native export failed: the worker had a system error. Try again.";
  if (status === "EXPIRED") return "Native export expired before the worker picked it up. Try again.";
  if (status === "CANCELED") return "Native export was canceled.";
  return "Native export failed.";
}

/** Look up recent in-flight or failed Trigger.dev Native Export runs for `labIds` not yet seen by the CRM. */
export const readPendingCtNativeStatus: PendingNativeStatusFn = async (accountId, labIds) => {
  const out = new Map<string, CtStatusItemResult>();
  if (!labIds.length || !workerReady()) return out;
  const wanted = new Set(labIds.map((id) => id.toLowerCase()));
  try {
    const { runs } = await import("@trigger.dev/sdk");
    // the run's own error, only for a failed run whose task never wrote metadata.error (process killed); never throws
    const runErrorOf = async (runId: string): Promise<{ message?: unknown; name?: unknown } | null> => {
      try {
        const r = await runs.retrieve(runId);
        return (r as { error?: { message?: unknown; name?: unknown } }).error ?? null;
      } catch {
        return null;
      }
    };
    const page = await runs.list({
      taskIdentifier: CT_NATIVE_EXPORT_TASK_ID,
      tag: accountTagOf(accountId),
      period: "1h",
      limit: 100,
    });
    for (const run of page.data ?? []) {
      const tag = (run.tags ?? []).find((t) => t.startsWith("ct_lab:"));
      if (!tag) continue;
      const labId = tag.slice("ct_lab:".length);
      if (!wanted.has(labId) || out.has(labId)) continue;
      const status = String(run.status ?? "");
      const meta = (run.metadata && typeof run.metadata === "object" ? run.metadata : {}) as Record<string, unknown>;
      const model = typeof meta.model === "string" && meta.model ? meta.model : undefined;
      const at = run.createdAt ? new Date(run.createdAt).toISOString() : undefined;

      if (QUEUED_RUN_STATUSES.has(status)) {
        out.set(labId, { labId, ok: true, state: "queued", ...(model ? { model } : {}), ...(at ? { at } : {}) });
      } else if (RUNNING_RUN_STATUSES.has(status)) {
        out.set(labId, { labId, ok: true, state: "running", ...(model ? { model } : {}), ...(at ? { at } : {}) });
      } else if (FAILED_RUN_STATUSES.has(status)) {
        const hasMetaError = typeof meta.error === "string" && !!meta.error.trim();
        const errText = nativeFailureText(status, meta.error, hasMetaError || !run.id ? null : await runErrorOf(run.id));
        out.set(labId, { labId, ok: true, state: "failed", ...(model ? { model } : {}), ...(at ? { at } : {}), error: errText });
      } else if (status === "COMPLETED") {
        const ageMs = run.finishedAt ? Date.now() - new Date(run.finishedAt).getTime() : 0;
        if (ageMs >= 0 && ageMs < 30_000) {
          out.set(labId, { labId, ok: true, state: "queued", ...(model ? { model } : {}), ...(at ? { at } : {}) });
        }
      }
    }
  } catch (e) {
    console.warn(`ct-native-export: pending status lookup failed (${e instanceof Error ? e.message : "error"})`);
  }
  return out;
};

// ── NE3 (2026-12-06) · every failed Native Export run reported once ───────────────────────────────────────────────
// A task's onFailure hook is no guarantee: Trigger.dev v4 runs it inside the task's own process after the run function
// threw, and it kills that process for out-of-memory and for maxDuration ("maxDuration is now enforced by killing the
// process" — @trigger.dev/core taskExecutor), so a killed run never runs it. The sweep reads the runs' final state
// instead: a scheduled task (src/trigger/ctNativeExportFailures.ts, every CT_FAILURE_SWEEP_EVERY_MS) lists the
// ct-native-export runs that ended in a final failed status and reports those that FINISHED inside its window,
// (previous schedule time − lag, this schedule time − lag]. The windows of consecutive schedule runs follow one another
// (Trigger.dev's own lastTimestamp is the marker), so each failed run falls in exactly one window: one report, no tag or
// table to write. The lag leaves the runs list (replicated) time to show a run that just finished.

/** the run statuses that are final failures (after the last attempt; an OOM attempt retried on medium-2x is not one) */
export const CT_NATIVE_FINAL_FAILED = ["FAILED", "CRASHED", "SYSTEM_FAILURE", "TIMED_OUT"] as const;
export const CT_FAILURE_SWEEP_EVERY_MS = 5 * 60_000;
export const CT_FAILURE_SWEEP_LAG_MS = 2 * 60_000;
/** a window never reaches further back than the CRM's own dedupe (24 h): a schedule paused for days does not flood */
export const CT_FAILURE_SWEEP_MAX_WINDOW_MS = 24 * 3_600_000;
/** runs are listed by creation time: a run can fail long after it was created (3 attempts × 30 min + the queue) */
export const CT_FAILURE_SWEEP_CREATED_BACK_MS = 4 * 3_600_000;
/** at most this many runs read per sweep (a storm is reported in part, and logged) */
export const CT_FAILURE_SWEEP_MAX_RUNS = 500;

/** the sweep's window for the schedule run at `timestamp` whose previous run was at `lastTimestamp` (none on the first) */
export function failureSweepWindowOf(timestamp: Date, lastTimestamp?: Date | null): { from: Date; to: Date } {
  const now = timestamp.getTime();
  const prev = lastTimestamp && lastTimestamp.getTime() < now ? lastTimestamp.getTime() : now - CT_FAILURE_SWEEP_EVERY_MS;
  const to = now - CT_FAILURE_SWEEP_LAG_MS;
  const from = Math.max(prev - CT_FAILURE_SWEEP_LAG_MS, to - CT_FAILURE_SWEEP_MAX_WINDOW_MS);
  return { from: new Date(from), to: new Date(to) };
}

/** a run as the runs list gives it (only what the sweep reads) */
export type CtSweepRun = {
  id: string;
  status: string;
  tags?: readonly string[] | null;
  metadata?: Record<string, unknown> | null;
  finishedAt?: Date | string | null;
};
export type CtRunError = { message?: unknown; name?: unknown } | null;

/** the labId a Native Export run is for: its ct_lab: tag, else its metadata */
export function labIdOfRun(run: Pick<CtSweepRun, "tags" | "metadata">): string | null {
  const tag = (run.tags ?? []).find((t) => t.startsWith("ct_lab:"));
  if (tag) return tag.slice("ct_lab:".length) || null;
  const m = run.metadata?.labId;
  return typeof m === "string" && m ? m.toLowerCase() : null;
}

/** one failed run's report — the reason is the text the Lab shows for it (nativeFailureText) */
export function nativeRunReportOf(run: CtSweepRun, runError: CtRunError): CtFailureReport | null {
  const labId = labIdOfRun(run);
  if (!labId) return null;
  const meta = (run.metadata ?? {}) as Record<string, unknown>;
  const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const kind = meta.kind === "image" || meta.kind === "video" ? meta.kind : undefined;
  const model = str(meta.model);
  const by = str(meta.by);
  return {
    labId,
    reason: nativeFailureText(String(run.status ?? ""), meta.error, runError),
    runId: run.id,
    ...(kind ? { kind } : {}),
    ...(model ? { model } : {}),
    ...(by ? { by } : {}),
  };
}

export type CtSweepDeps = {
  /** the task's failed runs CREATED in [from, to] (any order, may repeat across pages) */
  list: (q: { from: Date; to: Date; statuses: readonly string[] }) => AsyncIterable<CtSweepRun>;
  /** the run's own error (runs.retrieve) — only asked for a run whose task wrote no metadata.error; null when unknown */
  runError: (runId: string) => Promise<CtRunError>;
  send: (reports: readonly CtFailureReport[]) => Promise<CtReportOutcome>;
};

/** Report every Native Export run that ended failed inside the window (finishedAt in (from, to]). Never throws. */
export async function sweepCtNativeFailures(
  window: { from: Date; to: Date },
  deps: CtSweepDeps,
): Promise<{ read: number; failed: number; reports: CtFailureReport[]; outcome: CtReportOutcome | null; error?: string }> {
  const reports: CtFailureReport[] = [];
  const seen = new Set<string>();
  const final = new Set<string>(CT_NATIVE_FINAL_FAILED);
  let read = 0;
  let failed = 0;
  try {
    const listFrom = new Date(window.from.getTime() - CT_FAILURE_SWEEP_CREATED_BACK_MS);
    for await (const run of deps.list({ from: listFrom, to: window.to, statuses: CT_NATIVE_FINAL_FAILED })) {
      if (++read > CT_FAILURE_SWEEP_MAX_RUNS) {
        console.warn(`ct-native-export: failure sweep stopped after ${CT_FAILURE_SWEEP_MAX_RUNS} runs`);
        break;
      }
      if (!run?.id || seen.has(run.id) || !final.has(String(run.status))) continue;
      const fin = run.finishedAt ? new Date(run.finishedAt).getTime() : NaN;
      if (!Number.isFinite(fin) || fin <= window.from.getTime() || fin > window.to.getTime()) continue;
      seen.add(run.id);
      failed++;
      const meta = (run.metadata ?? {}) as Record<string, unknown>;
      const hasMetaError = typeof meta.error === "string" && !!meta.error.trim();
      const runError = hasMetaError ? null : await deps.runError(run.id).catch(() => null);
      const r = nativeRunReportOf(run, runError);
      if (r) reports.push(r);
    }
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.warn(`ct-native-export: failure sweep could not list runs (${error})`);
    // what was read before the error is still reported
    const outcome = reports.length ? await deps.send(reports).catch(() => null) : null;
    return { read, failed, reports, outcome, error };
  }
  const outcome = reports.length ? await deps.send(reports).catch(() => null) : null;
  return { read, failed, reports, outcome };
}

/** the sweep's real dependencies: the Trigger.dev runs API (inside a task the SDK is already configured) */
export const triggerSweepDeps = async (send: CtSweepDeps["send"]): Promise<CtSweepDeps> => {
  const { runs } = await import("@trigger.dev/sdk");
  return {
    list: (q) =>
      runs.list({
        taskIdentifier: CT_NATIVE_EXPORT_TASK_ID,
        status: [...q.statuses] as never,
        from: q.from,
        to: q.to,
        limit: 100,
      }) as unknown as AsyncIterable<CtSweepRun>,
    runError: async (runId) => {
      try {
        const r = await runs.retrieve(runId);
        return (r as { error?: { message?: unknown; name?: unknown } }).error ?? null;
      } catch {
        return null;
      }
    },
    send,
  };
};
