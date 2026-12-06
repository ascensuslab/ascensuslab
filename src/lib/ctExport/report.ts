// NE3 (2026-12-06) — a failed Content Tracker export, reported to the agency's CRM so Adam is alerted. SERVER-ONLY.
// The contract (the CRM's relay, the same endpoint and key as every other CT call — crm.ts ctCaller):
//   { action: "report", event: "export_failed", labId, reason (≤ 300), runId?, kind?: "image" | "video", model?, by? }
//   → 200 { ok: true, alerted: boolean }   (the CRM dedupes per labId per 24 h)
// Best-effort only: never throws, never blocks or slows the export (the routes send it after the answer — next/server
// after(); the Native Export sweep runs in its own scheduled task), never changes what the user sees. Until the CRM ships
// the action it answers 400: nothing breaks, nothing is retried.
// Who reports what:
//   - a synchronous send (POST /api/ct-export, Native Export off, or refused before the worker): the items that ended in
//     a REAL failure (CT_REPORTED_ERRORS) — never a user-side refusal (not saved / not in her folder / trashed / not an
//     output) nor a question the page asks (which character, which model), never a dry check;
//   - a Native Export run: the sweep (src/trigger/ctNativeExportFailures.ts → sweepCtNativeFailures) — one report per run
//     that ended FAILED / CRASHED / SYSTEM_FAILURE / TIMED_OUT after its last attempt, killed processes included.
// `reason` is the text the Lab shows for it (CT_ERROR_WORDS, nativeFailureText).

import type { CtCaller } from "@/lib/ctExport/crm";
import { CT_ERROR_WORDS, type CtError, type CtKind } from "@/lib/ctExport/model";

export const CT_REPORT_ACTION = "report";
export const CT_REPORT_EVENT = "export_failed";
export const CT_REPORT_REASON_MAX = 300;
/** a report never holds anything for long: shorter than an export call's 20 s */
export const CT_REPORT_TIMEOUT_MS = 8_000;

export type CtFailureReport = {
  labId: string;
  reason: string;
  runId?: string;
  kind?: CtKind;
  model?: string;
  by?: string;
};

/** the CtError codes that are a real failure (reported); the others are the page's questions (character_*, model_*) or
 *  the person's own session (lab_session, lab_refused — the client's reading of a route answer, never produced here) */
export const CT_REPORTED_ERRORS: ReadonlySet<CtError> = new Set<CtError>([
  "bad_url",
  "bad_request",
  "ct_unreachable",
  "ct_refused",
  "relay_refused",
  "ct_error",
  "lab_error",
]);

/** the relay's body for one report (reason trimmed to 300; empty optional fields left out) */
export function reportBodyOf(r: CtFailureReport): Record<string, unknown> {
  const reason = (r.reason.trim() || "Export failed.").slice(0, CT_REPORT_REASON_MAX);
  return {
    action: CT_REPORT_ACTION,
    event: CT_REPORT_EVENT,
    labId: r.labId,
    reason,
    ...(r.runId ? { runId: r.runId } : {}),
    ...(r.kind === "image" || r.kind === "video" ? { kind: r.kind } : {}),
    ...(r.model ? { model: r.model } : {}),
    ...(r.by ? { by: r.by } : {}),
  };
}

/** one synchronous item's report, or null when it is not a real failure */
export function syncReportOf(
  item: { labId: string; ok: boolean; error?: CtError },
  ctx: { kind?: CtKind; model?: string; by?: string | null } = {},
): CtFailureReport | null {
  if (item.ok || !item.error || !CT_REPORTED_ERRORS.has(item.error)) return null;
  return {
    labId: item.labId,
    reason: CT_ERROR_WORDS[item.error],
    ...(ctx.kind ? { kind: ctx.kind } : {}),
    ...(ctx.model ? { model: ctx.model } : {}),
    ...(ctx.by ? { by: ctx.by } : {}),
  };
}

export type CtReportOutcome = { sent: number; alerted: number; refused: number; unreachable: number };

/** Send the reports one after the other (never throws). The first one that gets no answer at all (status 0: the relay
 *  is down or not configured) stops the rest — they could not get through either. */
export async function sendCtFailureReports(call: CtCaller, reports: readonly CtFailureReport[]): Promise<CtReportOutcome> {
  const out: CtReportOutcome = { sent: 0, alerted: 0, refused: 0, unreachable: 0 };
  for (const r of reports) {
    let status = 0;
    let data: unknown = null;
    try {
      ({ status, data } = await call(reportBodyOf(r)));
    } catch {
      status = 0;
    }
    if (status === 0) {
      out.unreachable = reports.length - out.sent - out.refused;
      break;
    }
    if (status === 200 && (data as { ok?: unknown } | null)?.ok === true) {
      out.sent++;
      if ((data as { alerted?: unknown }).alerted === true) out.alerted++;
    } else {
      out.refused++;
    }
  }
  if (out.refused || out.unreachable) {
    console.warn(`ct-export: failure reports — ${out.sent} sent, ${out.refused} refused, ${out.unreachable} not sent (no answer)`);
  }
  return out;
}
