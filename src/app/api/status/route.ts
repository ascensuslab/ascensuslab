import { NextRequest, NextResponse } from "next/server";
import { fetchStatus, type JobStatus } from "@/lib/runpod";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { DEFAULT_GENERATION_COST } from "@/lib/credits";

// Batch poll proxy: GET /api/status?ids=<jobRef>,<jobRef>,... → { [jobRef]: JobStatus }.
// jobRefs are "{endpoint}:{jobId}" — colon-safe in a comma-joined list.
// Terminal results are persisted to the caller's own generations rows; a failed
// job refunds its credits exactly once (the conditional transition guards
// against double-refunds across repeated polls). Polling stays until the
// webhook phase — Realtime is already enabled for it.
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "not signed in" }, { status: 401 });
  }

  const ids = (req.nextUrl.searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const admin = createAdminClient();

  const entries = await Promise.all(
    ids.map(async (id): Promise<[string, JobStatus]> => {
      try {
        const status = await fetchStatus(id);

        if (status.status === "done") {
          await admin
            .from("generations")
            .update({
              status: "completed",
              image_urls: status.images,
              completed_at: new Date().toISOString(),
            })
            .eq("provider_job_id", id)
            .eq("user_id", user.id)
            .in("status", ["pending", "processing"]);
        } else if (status.status === "error") {
          const { data: transitioned } = await admin
            .from("generations")
            .update({
              status: "failed",
              error: status.error,
              completed_at: new Date().toISOString(),
            })
            .eq("provider_job_id", id)
            .eq("user_id", user.id)
            .in("status", ["pending", "processing"])
            .select("params");
          if (transitioned && transitioned.length > 0) {
            // refund what the submit actually deducted (stored on the row)
            const stored = Number(
              (transitioned[0].params as { creditCost?: number } | null)?.creditCost,
            );
            const { error: refundErr } = await admin.rpc("refund_credits", {
              p_user: user.id,
              p_amount:
                Number.isFinite(stored) && stored > 0
                  ? Math.round(stored)
                  : DEFAULT_GENERATION_COST,
            });
            if (refundErr) console.error("refund failed:", refundErr.message);
          }
        }

        return [id, status];
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return [id, { status: "error", error: message }];
      }
    }),
  );
  return NextResponse.json(Object.fromEntries(entries));
}
