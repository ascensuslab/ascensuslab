import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { applyDescribeTerminal } from "@/lib/describes";
import { mapTaskResult, verifyWavespeedSignature, type WsTaskResult } from "@/lib/wavespeed";

// WaveSpeed task-finished push for describes. No session — three gates:
// 1. URL token (?token=DESCRIBE_WEBHOOK_TOKEN, timing-safe) — set by us at submit.
// 2. The payload's task id must match the row's stored provider_task_id, so a
//    leaked token can't forge a result onto an arbitrary row (409 on mismatch).
// 3. WaveSpeed's HMAC signature (webhook-signature header) as defense-in-depth;
//    "invalid" is always rejected, "unavailable" (secret fetch down) falls back
//    to gates 1+2.
// Terminal writes go through applyDescribeTerminal — idempotent, so WaveSpeed
// retries and the reconcile sweep can all land without double-refunding.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function tokenOk(given: string | null): boolean {
  const expected = process.env.DESCRIBE_WEBHOOK_TOKEN;
  if (!expected || !given) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!tokenOk(req.nextUrl.searchParams.get("token"))) {
    return NextResponse.json({ error: "bad token" }, { status: 401 });
  }
  const describeId = req.nextUrl.searchParams.get("d") ?? "";
  if (!UUID_RE.test(describeId)) {
    return NextResponse.json({ error: "bad describe id" }, { status: 400 });
  }

  const rawBody = await req.text();
  const sig = await verifyWavespeedSignature(req.headers, rawBody);
  if (sig === "invalid") {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }

  let payload: WsTaskResult;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }
  if (!payload.id) {
    return NextResponse.json({ error: "no task id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: row } = await admin
    .from("describes")
    .select("id, provider_task_id, status")
    .eq("id", describeId)
    .maybeSingle();
  if (!row?.provider_task_id) {
    // Unknown row, or the webhook raced the post-submit task-id update —
    // 404 makes WaveSpeed retry, by which time the id has landed.
    return NextResponse.json({ error: "unknown describe" }, { status: 404 });
  }
  if (row.provider_task_id !== String(payload.id)) {
    return NextResponse.json({ error: "task mismatch" }, { status: 409 });
  }

  const outcome = mapTaskResult(payload);
  if (!outcome) {
    return NextResponse.json({ ok: true, ignored: payload.status });
  }

  const result = await applyDescribeTerminal(admin, describeId, outcome, {
    taskId: String(payload.id),
  });
  return NextResponse.json({ ok: true, result, signature: sig });
}
