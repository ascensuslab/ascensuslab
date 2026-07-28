import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchTaskResult, mapTaskResult, type DescribeOutcome } from "@/lib/wavespeed";

// Describe twin of src/lib/generations.ts — the ONE place a WaveSpeed result
// becomes a describes-row update (+ refund on failure). Callers: the WaveSpeed
// webhook, the reconcile sweep, and the submit route's failure paths. The
// conditional `pending →` transition keeps every path idempotent: only the
// first caller changes the row, only a real pending→failed transition refunds,
// and the refund amount comes from the row itself (credits_charged).

type TerminalFilters = {
  userId?: string; // scope to a user (session callers)
  taskId?: string; // require a provider_task_id match (webhook)
};

export type TerminalResult = "completed" | "failed" | "noop";

export async function applyDescribeTerminal(
  admin: SupabaseClient,
  describeId: string,
  outcome: DescribeOutcome,
  filters: TerminalFilters = {},
): Promise<TerminalResult> {
  let query = admin
    .from("describes")
    .update(
      outcome.status === "completed"
        ? {
            status: "completed",
            result_text: outcome.text,
            usage: outcome.usage ?? null,
            completed_at: new Date().toISOString(),
          }
        : {
            status: "failed",
            error: outcome.error,
            completed_at: new Date().toISOString(),
          },
    )
    .eq("id", describeId)
    .eq("status", "pending");
  if (filters.userId) query = query.eq("user_id", filters.userId);
  if (filters.taskId) query = query.eq("provider_task_id", filters.taskId);

  const { data: transitioned, error } = await query.select("user_id, credits_charged");
  if (error) throw new Error(`describe terminal update: ${error.message}`);
  if (!transitioned || transitioned.length === 0) return "noop";

  if (outcome.status === "failed") {
    const row = transitioned[0];
    const amount = Math.max(0, Math.round(Number(row.credits_charged) || 0));
    if (amount > 0) {
      const { error: refundErr } = await admin.rpc("refund_credits", {
        p_user: row.user_id,
        p_amount: amount,
      });
      if (refundErr) console.error("describe refund failed:", refundErr.message);
    }
    return "failed";
  }
  return "completed";
}

// Age gates for rows that can never resolve on their own. Describes finish in
// seconds; these are generous.
const ORPHAN_PENDING_MIN_AGE_MS = 30 * 60 * 1000; // deducted, but no task id ever landed
const EXPIRED_TASK_MIN_AGE_MS = 60 * 60 * 1000; // WaveSpeed no longer knows the task

// Sweep a user's pending describes: ask WaveSpeed for each and apply the
// result. Reads task ids from the DB — no dependence on any browser — so it
// rescues rows from closed tabs and missed webhooks. Same shape as
// reconcileUserGenerations.
export async function reconcileUserDescribes(
  admin: SupabaseClient,
  userId: string,
): Promise<{ checked: number; completed: number; failed: number }> {
  const { data: rows } = await admin
    .from("describes")
    .select("id, provider_task_id, created_at")
    .eq("user_id", userId)
    .eq("status", "pending")
    // oldest first — same starvation fix as reconcileUserGenerations
    .order("created_at", { ascending: true })
    .limit(40);

  let completed = 0;
  let failed = 0;
  for (const row of rows ?? []) {
    const age = Date.now() - new Date(row.created_at).getTime();
    try {
      if (!row.provider_task_id) {
        if (age > ORPHAN_PENDING_MIN_AGE_MS) {
          const r = await applyDescribeTerminal(
            admin,
            row.id,
            { status: "failed", error: "submit never completed" },
            { userId },
          );
          if (r === "failed") failed++;
        }
        continue;
      }
      const outcome = mapTaskResult(await fetchTaskResult(row.provider_task_id));
      if (!outcome) continue; // still running
      const r = await applyDescribeTerminal(admin, row.id, outcome, { userId });
      if (r === "completed") completed++;
      if (r === "failed") failed++;
    } catch {
      if (age > EXPIRED_TASK_MIN_AGE_MS) {
        const r = await applyDescribeTerminal(
          admin,
          row.id,
          { status: "failed", error: "task expired unresolved" },
          { userId },
        );
        if (r === "failed") failed++;
      }
    }
  }
  return { checked: rows?.length ?? 0, completed, failed };
}
