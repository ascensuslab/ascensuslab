import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { PrepareError, prepareImage, prepareStepsOf, prepareStudio, preparedOfRun, readImagePrepareBody, readPrepareBody } from "@/lib/studio/prepare";

// The Studio's Prepare (src/lib/studio/prepare.ts is the work): a workflow run up to the step before its paid model step.
//   POST { workflow: "builtin:video" | "builtin:seedance", clip, character_id, outfit_id | null, pictures: { face, body,
//        expressions }, voice?, extra?, id? (the run's id — the page polls its steps), dry_run? } → the video never
//        starts (the Gemini calls cost ≈ a cent) → 200 { status: "paused", run_id, workflow, inputs, notes, prepared:
//        { run_id, steps, cost_usd }, clip } · 202 { pending, run_id } past the page's wait · 422 { error, run_id } ·
//        dry_run → the run route's dry run
//   GET  ?run=<id> → the same answer for a preparation the page still waits for
//   GET  ?run=<id>&steps=1 → { steps: [{ key, title, status }] } while it runs (empty before its row exists)
//   POST { workflow: "builtin:image", photo, character_id, outfit_id | null, pictures, extras?, task?, id?, dry_run? }
//        → up to `final` (the swap never starts), inputs `{ prompt }`
//   POST { workflow: "builtin:image-edit", model, settings?, photo, … } → up to `final` (the edit never starts)
// Session auth. A refusal of the run route passes through with its status and words.

// the run route's own advance (≤ 120 s) + the poll (≤ 120 s from the start) + the trim of a long clip
export const maxDuration = 300;

function answer(r: { status: string }): NextResponse {
  return NextResponse.json(r, { status: r.status === "pending" ? 202 : 200, headers: { "Cache-Control": "no-store" } });
}
function refusal(err: unknown): NextResponse {
  if (err instanceof PrepareError) return NextResponse.json({ error: err.message, ...err.more }, { status: err.status });
  console.error("studio prepare:", err instanceof Error ? err.message : err);
  return failed(err);
}

export async function POST(req: NextRequest) {
  const { user, refusal: refused } = await requireActiveUser();
  if (!user) return refused;
  const raw: unknown = await req.json().catch(() => null);
  const wf = raw && typeof raw === "object" ? (raw as { workflow?: unknown }).workflow : undefined;
  if (wf === "builtin:image" || wf === "builtin:image-edit") {
    const img = readImagePrepareBody(raw);
    if (!img.ok) return NextResponse.json({ error: img.error }, { status: 400 });
    try {
      return answer(await prepareImage(user.id, img.body));
    } catch (err) {
      return refusal(err);
    }
  }
  // the clip checked against the account's owner-id set (a clip moved into the team keeps its former account's id)
  const read = readPrepareBody(raw, user.ownerIds);
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
  try {
    return answer(await prepareStudio(user.id, read.body, read.m, {}, { ownerIds: user.ownerIds }));
  } catch (err) {
    return refusal(err);
  }
}

export async function GET(req: NextRequest) {
  const { user, refusal: refused } = await requireActiveUser();
  if (!user) return refused;
  const run = req.nextUrl.searchParams.get("run") ?? "";
  try {
    if (req.nextUrl.searchParams.get("steps") === "1") return NextResponse.json(await prepareStepsOf(user.id, run), { headers: { "Cache-Control": "no-store" } });
    return answer(await preparedOfRun(user.id, run));
  } catch (err) {
    return refusal(err);
  }
}
