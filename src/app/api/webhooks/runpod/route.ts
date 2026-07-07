import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { mapRunPodStatus } from "@/lib/runpod";
import { applyTerminalStatus } from "@/lib/generations";
import { createAdminClient } from "@/lib/supabase/server";

// RunPod job-finished push. No session — the URL carries a shared secret
// (?token=RUNPOD_WEBHOOK_TOKEN) plus the generation row id (&gen=<uuid>), both
// set by us at submit time. The payload is the same shape RunPod serves on
// /status: { id, status, output }.
//
// Trust model: the token gates the route; the row lookup then requires the
// payload's job id to match that row's stored provider_job_id, so even a
// leaked token can't mark an arbitrary row completed with attacker-chosen
// image URLs. Terminal writes go through applyTerminalStatus, which is
// idempotent — RunPod retries, late polls, and reconcile can all land after
// this and none double-credit or double-refund.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function tokenOk(given: string | null): boolean {
  const expected = process.env.RUNPOD_WEBHOOK_TOKEN;
  if (!expected || !given) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!tokenOk(req.nextUrl.searchParams.get("token"))) {
    return NextResponse.json({ error: "bad token" }, { status: 401 });
  }

  const generationId = req.nextUrl.searchParams.get("gen") ?? "";
  if (!UUID_RE.test(generationId)) {
    return NextResponse.json({ error: "bad gen" }, { status: 400 });
  }

  let payload: { id?: string; status?: string; output?: unknown };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }
  if (!payload.id) {
    return NextResponse.json({ error: "no job id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: row } = await admin
    .from("generations")
    .select("id, provider_job_id, status")
    .eq("id", generationId)
    .maybeSingle();
  if (!row?.provider_job_id) {
    // Unknown row (or webhook raced the post-submit update). 404 → RunPod
    // retries; if the row never materializes the retries just expire.
    return NextResponse.json({ error: "unknown generation" }, { status: 404 });
  }

  // provider_job_id is "{endpoint}:{jobId}"; the payload carries the bare jobId.
  const storedJobId = row.provider_job_id.slice(row.provider_job_id.indexOf(":") + 1);
  if (storedJobId !== payload.id) {
    return NextResponse.json({ error: "job mismatch" }, { status: 409 });
  }

  const status = mapRunPodStatus(payload);
  if (status.status !== "done" && status.status !== "error") {
    return NextResponse.json({ ok: true, ignored: payload.status });
  }

  const result = await applyTerminalStatus(admin, row.provider_job_id, status, {
    generationId,
  });
  return NextResponse.json({ ok: true, result });
}
