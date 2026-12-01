"use client";

// A one-step call (the helper's of 8fbb355, Create · Studio slices 2–3; CSW1: Character swap's Write again): a one-step
// workflow run, started through run-definition and read
// back from the person's own rows (RLS select-own) until it settles. Prompt reads its step's `text`, Cut-out and Depth
// its `url`. A key missing (428) opens that provider's key dialog.

import { createClient } from "@/lib/supabase/client";
import { WorkflowsApiError, runDefinition, type RunDefinitionBody, type RunStartAnswer } from "@/lib/workflows/client";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";

export type CallState = "running" | "done" | "failed";
export type CallRead = { runId: string; status: CallState; outputs: Record<string, unknown> | null; error: string | null };

const POLL_MS = 2000;
const POLL_LIMIT_MS = 6 * 60_000;

/** the run and its one step, as the person's rows hold them; null = no such run (yet) */
export async function readCall(runId: string): Promise<CallRead | null> {
  const sb = createClient();
  const [{ data: run }, { data: steps }] = await Promise.all([
    sb.from("workflow_runs").select("status, error").eq("id", runId).maybeSingle(),
    sb.from("workflow_steps").select("status, outputs, error").eq("run_id", runId),
  ]);
  if (!run) return null;
  const r = run as { status: string; error: string | null };
  const step = ((steps ?? []) as { status: string; outputs: Record<string, unknown> | null; error: string | null }[])[0];
  if (r.status === "done") return { runId, status: "done", outputs: step?.outputs ?? {}, error: null };
  if (r.status === "failed" || r.status === "cancelled") return { runId, status: "failed", outputs: null, error: step?.error ?? r.error ?? "The call failed." };
  return { runId, status: "running", outputs: null, error: null };
}

/** read the call every 2 s until it settles (or 6 min pass: `null`); `live` false stops it (another call took over) */
export function pollCall(runId: string, live: () => boolean, settled: (c: CallRead | null) => void) {
  const t0 = Date.now();
  const tick = async () => {
    if (!live()) return;
    const got = await readCall(runId).catch(() => null);
    if (!live()) return;
    if (got && got.status !== "running") return settled(got);
    if (Date.now() - t0 > POLL_LIMIT_MS) return settled(null);
    setTimeout(() => void tick(), POLL_MS);
  };
  void tick();
}

/** start the run → null when it is on its way, else why not (a missing key opens its dialog) */
export async function startCall(body: RunDefinitionBody & { id: string }, provider: "atlas" | "openrouter"): Promise<string | null> {
  try {
    const out = (await runDefinition(body)) as RunStartAnswer;
    if (out.status === "failed" || out.status === "cancelled") {
      return (out.steps as { error?: string | null }[]).find((x) => typeof x.error === "string" && x.error)?.error ?? "The call failed.";
    }
    return null;
  } catch (e) {
    if (e instanceof WorkflowsApiError && e.status === 428) openProviderKeyDialog(provider);
    return e instanceof Error ? e.message : String(e);
  }
}
