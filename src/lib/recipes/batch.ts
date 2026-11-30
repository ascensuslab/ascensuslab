// A batch ("Run all"): one parent run with one child run per item, each child its recipe's own run. The parent's task
// admits the queued items, `concurrency` at a time (a child is flipped to running and its task woken), and derives the
// parent's status, counts and cost from its children. A child that ends pokes its parent (runtime.ts), which wakes a new
// task for the parent at once; the parent's own task also looks again every BATCH_POLL_MS, in case a poke is lost.
import type { SupabaseClient } from "@supabase/supabase-js";
import { batchStatus, batchTotals, readChildren, readRun } from "@/lib/workflows/rows";
import { isTerminalRun, type WorkflowRunRow } from "@/lib/workflows/types";
import { claimRun, ownerOf, runMachine, wakeRun } from "@/lib/workflows/worker";

/** how often the parent looks at its children between pokes */
export const BATCH_POLL_MS = 30_000;

export type BatchDeps = {
  admin: SupabaseClient;
  taskId: string;
  wait: (ms: number) => Promise<void>;
  now: () => number;
  maxTaskMs: number;
  log: (line: string) => void;
};
export type BatchOutcome = "done" | "failed" | "cancelled" | "paused" | "ended" | "superseded" | "capped";

const iso = (ms: number) => new Date(ms).toISOString();

export async function runBatch(first: WorkflowRunRow, d: BatchDeps): Promise<BatchOutcome> {
  const { admin, now } = d;
  const t0 = now();
  await claimRun(admin, first, d.taskId, t0);
  for (;;) {
    const run = await readRun(admin, first.id);
    if (!run || isTerminalRun(run.status) || run.status === "paused") return "ended";
    const owner = ownerOf(run);
    if (owner && owner !== d.taskId) return "superseded";
    if (now() - t0 > d.maxTaskMs) return "capped";

    // admit: the queued items in order, up to `concurrency` running at once
    let kids = await readChildren(admin, run.id);
    const running = kids.filter((k) => k.status === "running").length;
    const take = kids.filter((k) => k.status === "queued").slice(0, Math.max(0, run.concurrency - running));
    for (const kid of take) {
      const at = iso(now());
      const { data, error } = await admin
        .from("workflow_runs")
        .update({ status: "running", started_at: kid.started_at ?? at, next_wake_at: at, updated_at: at })
        .eq("id", kid.id)
        .eq("status", "queued")
        .select("id");
      if (error) {
        d.log(`batch ${run.id}: item ${kid.item_index} was not admitted: ${error.message}`);
        continue;
      }
      if ((data ?? []).length) await wakeRun(kid.id, kid.user_id, null, runMachine(kid.params));
    }
    if (take.length) kids = await readChildren(admin, run.id);

    const { status, error } = batchStatus(kids);
    const end = status === "done" || status === "failed" || status === "cancelled";
    const at = now();
    const { data, error: wErr } = await admin
      .from("workflow_runs")
      .update({
        ...batchTotals(run, kids),
        status,
        error,
        outputs: end ? { items: kids.map((k) => k.outputs ?? null) } : null,
        next_wake_at: status === "running" ? iso(at + BATCH_POLL_MS * 3) : null,
        started_at: run.started_at ?? iso(at),
        finished_at: end ? iso(at) : null,
        updated_at: iso(at),
      })
      .eq("id", run.id)
      .in("status", ["queued", "running"])
      .select("id");
    if (wErr) throw new Error(`batch run write: ${wErr.message}`);
    if (!(data ?? []).length) return "ended"; // cancelled under us
    if (end || status === "paused") {
      d.log(`batch ${run.id}: ${status}`);
      return status;
    }
    await d.wait(BATCH_POLL_MS);
  }
}
