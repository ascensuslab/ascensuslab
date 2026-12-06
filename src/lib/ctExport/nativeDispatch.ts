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

/** Enqueue one Native Export → Content Tracker job on Trigger.dev. Never throws. */
export const enqueueCtNativeExport: EnqueueNativeExportFn = async (payload) => {
  if (!workerReady()) {
    return { ok: false, error: "worker_not_configured" };
  }
  try {
    const model = "model" in payload.modelChoice ? payload.modelChoice.model : payload.modelChoice.names[0];
    const h = await triggerTask(CT_NATIVE_EXPORT_TASK_ID, payload, {
      concurrencyKey: payload.accountId,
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

/** Look up recent in-flight or failed Trigger.dev Native Export runs for `labIds` not yet seen by the CRM. */
export const readPendingCtNativeStatus: PendingNativeStatusFn = async (accountId, labIds) => {
  const out = new Map<string, CtStatusItemResult>();
  if (!labIds.length || !workerReady()) return out;
  const wanted = new Set(labIds.map((id) => id.toLowerCase()));
  try {
    const { runs } = await import("@trigger.dev/sdk");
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
        const errText = typeof meta.error === "string" && meta.error ? meta.error.slice(0, 300) : "Native export failed.";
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
