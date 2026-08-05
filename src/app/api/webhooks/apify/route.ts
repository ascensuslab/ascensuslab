import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { drainPending, extraRunsOf, finalizeJobs, ingestApifyRun } from "@/lib/imports";

// Apify run-finished push (same trust model as the RunPod webhook): the URL
// carries ?token=APIFY_WEBHOOK_TOKEN + &job=<import_jobs uuid>, both set by us
// at run start. The payload's run id must match the job's stored apify_run_id
// — and ingest re-fetches the run from Apify's API anyway, so the payload
// content is never trusted for data. Ingest + drain are idempotent, so Apify
// retries and reconcile can both land after this.

export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function tokenOk(given: string | null): boolean {
  const expected = process.env.APIFY_WEBHOOK_TOKEN;
  if (!expected || !given) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!tokenOk(req.nextUrl.searchParams.get("token"))) {
    return NextResponse.json({ error: "bad token" }, { status: 401 });
  }
  const jobId = req.nextUrl.searchParams.get("job") ?? "";
  if (!UUID_RE.test(jobId)) {
    return NextResponse.json({ error: "bad job" }, { status: 400 });
  }

  let payload: {
    eventType?: string;
    eventData?: { actorRunId?: string };
    resource?: { id?: string };
  };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }
  const runId = payload.resource?.id ?? payload.eventData?.actorRunId;
  if (!runId) return NextResponse.json({ error: "no run id" }, { status: 400 });

  const admin = createAdminClient();
  const { data: job } = await admin
    .from("import_jobs")
    .select("id, user_id, apify_run_id, params")
    .eq("id", jobId)
    .maybeSingle();
  if (!job?.apify_run_id) {
    // Webhook may race the post-start update — 404 makes Apify retry.
    return NextResponse.json({ error: "unknown job" }, { status: 404 });
  }
  // Extra runs (IG reels) share the job's webhook — any of its run ids is valid.
  const known = [job.apify_run_id, ...extraRunsOf(job.params).map((x) => x.runId)];
  if (!known.includes(runId)) {
    return NextResponse.json({ error: "run mismatch" }, { status: 409 });
  }

  const ingest = await ingestApifyRun(admin, jobId);
  if ("error" in ingest) return NextResponse.json({ ok: true, ingest });

  // Pull media within this invocation's budget; reconcile/cron mops up the rest.
  const drained = await drainPending(admin, { userId: job.user_id, budgetMs: 40_000 });
  await finalizeJobs(admin, { userId: job.user_id });
  return NextResponse.json({ ok: true, ingest, drained });
}
