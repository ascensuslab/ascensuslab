import { NextRequest, NextResponse } from "next/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { PrepareError, preparePlayground, preparedOfRun, readPrepareBody } from "@/lib/playground/prepare";

// "Do manually" — Prepare with Wan 3.0 / Seedance 2.5 (slice M1, 2026-10-16; src/lib/playground/prepare.ts is the work).
//   POST { workflow: "builtin:video" | "builtin:seedance", clip, character_id, outfit_id | null, pictures: { face, body,
//        expressions }, voice?, extra?, dry_run? } → the workflow run up to the step before its model step (the video
//        never starts; the Gemini calls are the app's, ≈ a cent) → 200 { status: "paused", run_id, workflow, inputs (the
//        model's inputs as the workflow would send them), notes, prepared: { run_id, steps, cost_usd } } · 202 { pending,
//        run_id } past the page's wait · 422 { error: the failed step's words, run_id } · dry_run → the run route's dry run
//   GET  ?run=<id>&clip=<the clip sent> → the same answer for a preparation the page still waits for
// Session auth. A refusal of the run route passes through with its status and words.

// the run route's own advance (≤ 120 s) + the poll (≤ 120 s from the start) + the trim of a long clip
export const maxDuration = 300;

function answer(r: Awaited<ReturnType<typeof preparePlayground>>): NextResponse {
  return NextResponse.json(r, { status: r.status === "pending" ? 202 : 200, headers: { "Cache-Control": "no-store" } });
}
function refusal(err: unknown): NextResponse {
  if (err instanceof PrepareError) return NextResponse.json({ error: err.message, ...err.more }, { status: err.status });
  console.error("playground prepare:", err instanceof Error ? err.message : err);
  return failed(err);
}

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const read = readPrepareBody(await req.json().catch(() => null), user.id);
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
  try {
    return answer(await preparePlayground(user.id, read.body, read.m));
  } catch (err) {
    return refusal(err);
  }
}

export async function GET(req: NextRequest) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const sp = req.nextUrl.searchParams;
  try {
    return answer(await preparedOfRun(user.id, sp.get("run") ?? "", sp.get("clip")));
  } catch (err) {
    return refusal(err);
  }
}
