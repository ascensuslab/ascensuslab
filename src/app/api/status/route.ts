import { NextRequest, NextResponse } from "next/server";
import { fetchStatus, type JobStatus } from "@/lib/runpod";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { applyTerminalStatus } from "@/lib/generations";
import { WAN_JOB_PREFIX } from "@/lib/wanSettle";

// Batch poll proxy: GET /api/status?ids=<jobRef>,... → { [jobRef]: JobStatus }.
// Since Phase E the webhook + reconcile own the write path (the studio and bulk
// UIs poll /api/reconcile); this remains as a direct passthrough for anything
// that still wants live job status. Terminal results are persisted through the
// same idempotent helper the webhook uses, scoped to the caller's own rows.
//
// Every ref is resolved against the caller's OWN generations rows first. That
// gives us the compute pool each job was submitted under (a pooled job polled
// with the owner's key just 401s), and it stops a signed-in caller using this
// route as a proxy for job refs that aren't theirs.
//
// A Wan 3.0 ref ("atlas:<prediction>") is Atlas's, not RunPod's: it never
// reaches fetchStatus (nor applyTerminalStatus and its refund) — the answer
// comes from the row, which the Atlas webhook and reconcile keep current.

/** A row's own status in the JobStatus shape the RunPod path answers with. */
function rowStatus(row: { status: string; images: string[] | null; error: string | null }): JobStatus {
  switch (row.status) {
    case "pending":
      return { status: "queued" };
    case "completed":
      return row.images?.length
        ? { status: "done", images: row.images }
        : { status: "error", error: "job completed with no output media" };
    case "failed":
      return { status: "error", error: row.error || "job failed" };
    default:
      return { status: "generating" }; // processing (anything else: still working, as RunPod's default)
  }
}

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

  // One batched lookup: ownership + the pool per ref. admin bypasses RLS and
  // `ids` is caller-supplied, so the user_id filter is what makes this safe.
  const { data: owned } = ids.length
    ? await admin
        .from("generations")
        .select("id, provider_job_id, params, status, image_urls, error")
        .eq("user_id", user.id)
        .in("provider_job_id", ids)
    : { data: [] };
  const byRef = new Map(
    (owned ?? []).map((r) => [
      r.provider_job_id as string,
      {
        generationId: r.id as string,
        pool: (r.params as { pool?: string } | null)?.pool ?? null,
        status: r.status as string,
        images: (r.image_urls as string[] | null) ?? null,
        error: (r.error as string | null) ?? null,
      },
    ]),
  );

  const entries = await Promise.all(
    ids.map(async (id): Promise<[string, JobStatus]> => {
      const row = byRef.get(id);
      // Not the caller's job (or not a job at all) — answer without ever
      // touching RunPod. `return`, not `continue`: this is a .map callback.
      if (!row) return [id, { status: "error", error: "unknown job" }];
      if (id.startsWith(WAN_JOB_PREFIX)) return [id, rowStatus(row)]; // Atlas's, never RunPod's
      try {
        const status = await fetchStatus(id, row.pool);
        await applyTerminalStatus(admin, id, status, {
          userId: user.id,
          generationId: row.generationId,
        });
        return [id, status];
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return [id, { status: "error", error: message }];
      }
    }),
  );
  return NextResponse.json(Object.fromEntries(entries));
}
