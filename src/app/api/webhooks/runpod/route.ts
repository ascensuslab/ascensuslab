import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { mapRunPodStatus } from "@/lib/runpod";
import { isSwapRow, settleSwapGeneration } from "@/lib/swapSettle";

// 60 s (2026-10-07, docs/WORKFLOWS.md §4 EC): the settle's workflow hook gets 45 s after the swap row flips —
// enough to start the run's next step; RunPod retries a 5xx, never a slow 200.
export const maxDuration = 60;

// RunPod job-finished push (revived 2026-09-29 for swap, docs/SWAP_QWEN21.md; the image
// pipeline's route at the tag image-pipeline-final, nearly verbatim). No session — the URL
// carries a shared secret (?token=RUNPOD_WEBHOOK_TOKEN) plus the generation row id (&gen=<uuid>),
// both set by us at submit time (runpodWebhookUrl). The payload is the same shape RunPod serves
// on /status: { id, status, output }.
//
// Trust model: the token gates the route; the row lookup then requires the payload's job id to
// match that row's stored provider_job_id, so even a leaked token can't mark an arbitrary row
// completed with attacker-chosen image URLs (and settle stores only our own storage's URLs).
// The terminal write goes through settleSwapGeneration, which is idempotent — RunPod retries,
// the status poll, reconcile and the cron can all land after this and none writes twice.
// Answers: bad token 401 · bad gen / body 400 · unknown row (or not yet stamped) 404 so RunPod
// retries · job mismatch 409 · non-terminal 200 ignored · a failed database write 500 (retry).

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

  const generationId = (req.nextUrl.searchParams.get("gen") ?? "").toLowerCase();
  if (!UUID_RE.test(generationId)) {
    return NextResponse.json({ error: "bad gen" }, { status: 400 });
  }

  let payload: { id?: unknown; status?: unknown; output?: unknown };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }
  if (!payload || typeof payload.id !== "string" || !payload.id) {
    return NextResponse.json({ error: "no job id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: row, error } = await admin
    .from("generations")
    .select("id, user_id, provider_job_id, status, r2_prefix, created_at, params")
    .eq("id", generationId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "lookup failed" }, { status: 500 });
  if (!row?.provider_job_id) {
    // Unknown row (or the webhook raced the post-submit stamp). 404 → RunPod retries; if the row
    // never materializes the retries just expire.
    return NextResponse.json({ error: "unknown generation" }, { status: 404 });
  }

  // provider_job_id is "{endpoint}:{jobId}"; the payload carries the bare jobId.
  const storedJobId = row.provider_job_id.slice(row.provider_job_id.indexOf(":") + 1);
  if (storedJobId !== payload.id) {
    return NextResponse.json({ error: "job mismatch" }, { status: 409 });
  }

  const status = mapRunPodStatus(payload);
  if (status.status !== "done" && status.status !== "error") {
    return NextResponse.json({ ok: true, ignored: String(payload.status ?? "") });
  }
  // only swap rows run on RunPod since the image pipeline went (2026-09-26)
  if (!isSwapRow(row)) return NextResponse.json({ ok: true, ignored: "not a swap row" });

  try {
    const result = await settleSwapGeneration(admin, row, payload, { source: "webhook" });
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    console.error(`runpod webhook: settle failed for ${generationId}:`, e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "settle failed" }, { status: 500 });
  }
}
