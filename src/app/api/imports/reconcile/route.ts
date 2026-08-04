import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { ingestApifyRun, drainPending, finalizeJobs } from "@/lib/imports";

// Session-scoped sweep — THE dev path (no APP_URL → no Apify webhook locally,
// exactly like RunPod) and the prod safety net. Polls Apify for the caller's
// `running` jobs, ingests finished ones, requeues stale fetching items, and
// finalizes. All idempotent; the /imports page calls this every few seconds
// while a job is live.

export const maxDuration = 60;

const STALE_FETCHING_MS = 3 * 60_000;

export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const admin = createAdminClient();

    // Ingest any finished Apify runs.
    const { data: running } = await admin
      .from("import_jobs")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "running")
      .not("apify_run_id", "is", null);
    const ingested: string[] = [];
    for (const j of running ?? []) {
      const r = await ingestApifyRun(admin, j.id);
      if (!("error" in r)) ingested.push(j.id);
    }

    // Requeue items stuck in `fetching` (a died drain) so a new drain retries.
    const staleBefore = new Date(Date.now() - STALE_FETCHING_MS).toISOString();
    await admin
      .from("import_items")
      .update({ status: "pending" })
      .eq("user_id", user.id)
      .eq("status", "fetching")
      .lt("created_at", staleBefore);

    const drained = await drainPending(admin, { userId: user.id, budgetMs: 40_000 });
    const closed = await finalizeJobs(admin, { userId: user.id });
    return NextResponse.json({ ingested: ingested.length, drained, closed });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
