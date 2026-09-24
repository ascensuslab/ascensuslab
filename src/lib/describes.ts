import type { SupabaseClient } from "@supabase/supabase-js";

// Describe row lifecycle. Since Phase A of the UX overhaul (2026-08-02)
// describes are SYNCHRONOUS vision calls that insert completed rows — no
// provider to poll, no webhook. What remains here:
//   - applyDescribeTerminal: the idempotent pending→terminal transition
//     (+ refund), still used by the legacy sweep below.
//   - reconcileUserDescribes: expires LEGACY WaveSpeed-era pending rows
//     (fail + refund after a grace period). The provider is gone, so there
//     is nothing to ask — any pending row can never resolve on its own.

export type DescribeOutcome =
  | { status: "completed"; text: string; usage?: unknown }
  | { status: "failed"; error: string };

type TerminalFilters = {
  userId?: string; // scope to a user (session callers)
  taskId?: string; // require a provider_task_id match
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

// Grace period before a legacy pending row is written off.
const LEGACY_PENDING_MIN_AGE_MS = 30 * 60 * 1000;

export async function reconcileUserDescribes(
  admin: SupabaseClient,
  userId: string,
): Promise<{ checked: number; completed: number; failed: number }> {
  const { data: rows } = await admin
    .from("describes")
    .select("id, created_at")
    .eq("user_id", userId)
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(40);

  let failed = 0;
  for (const row of rows ?? []) {
    const age = Date.now() - new Date(row.created_at).getTime();
    if (age > LEGACY_PENDING_MIN_AGE_MS) {
      const r = await applyDescribeTerminal(
        admin,
        row.id,
        { status: "failed", error: "provider retired — refunded" },
        { userId },
      );
      if (r === "failed") failed++;
    }
  }
  return { checked: rows?.length ?? 0, completed: 0, failed };
}
