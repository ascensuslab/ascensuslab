// NE1 (2026-12-05) — Lightweight Trigger.dev dispatch & status lookup for Content Tracker Native Export (SERVER-ONLY).
// Worker media processing lives separately in nativeWorker.ts so Next.js API routes stay thin and warning-free.

import { triggerTask, workerReady } from "@/lib/workflows/worker";
import type { CtKind, CtStatusItemResult } from "@/lib/ctExport/model";
import type { NativeExportSettings } from "@/lib/nativeExport/profiles";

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
 *  an ADVANCED video (perspective/lens/wave chain, optional self-overlay pass) is CPU-heavy — 187–208 s for a 10 s 720p
 *  clip on 2 vCPU — so it gets medium-2x (2 vCPU / 4 GB) to stay well inside maxDuration. */
export function nativeExportMachineOf(kind: CtKind, settings: Pick<NativeExportSettings, "advanced">): "medium-1x" | "medium-2x" {
  return kind === "video" && settings.advanced === true ? "medium-2x" : "medium-1x";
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
