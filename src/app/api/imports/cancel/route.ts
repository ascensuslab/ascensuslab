import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { abortRun } from "@/lib/apify";
import { extraRunsOf, finalizeJobs } from "@/lib/imports";

// Cancel a running import (the account panel's "Cancel import", design drop 8):
// abort the Apify run, mark the job cancelled. Items already landed on R2
// stay — cancelling stops the scrape, it doesn't undo it. Idempotent: a job
// that already went terminal is a no-op success.

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const { jobId } = (await req.json()) as { jobId?: string };
    if (!jobId) return NextResponse.json({ error: "missing jobId" }, { status: 400 });

    const admin = createAdminClient();
    const { data: job } = await admin
      .from("import_jobs")
      .select("id, status, apify_run_id, params")
      .eq("id", jobId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!job) return NextResponse.json({ error: "unknown job" }, { status: 404 });
    if (!["running", "fetching"].includes(job.status)) {
      return NextResponse.json({ ok: true, status: job.status });
    }

    // Abort failures don't block the cancel — the reconcile sweep would
    // surface the runs' terminal state anyway. Extra runs (IG reels) too.
    if (job.apify_run_id) {
      await abortRun(job.apify_run_id).catch(() => {});
    }
    for (const extra of extraRunsOf(job.params)) {
      await abortRun(extra.runId).catch(() => {});
    }
    await admin
      .from("import_jobs")
      .update({ status: "cancelled", error: null, finished_at: new Date().toISOString() })
      .eq("id", job.id)
      .in("status", ["running", "fetching"]);
    // Items still pending under this job will never be drained — fail them
    // out so the account section doesn't show phantom pending tiles.
    await admin
      .from("import_items")
      .update({ status: "failed", error: "import cancelled" })
      .eq("job_id", job.id)
      .in("status", ["pending", "fetching"]);
    await finalizeJobs(admin, { userId: user.id });

    return NextResponse.json({ ok: true, status: "cancelled" });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
