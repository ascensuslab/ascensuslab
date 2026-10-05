import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { retryCarouselSlide } from "@/lib/carousel/retry";

// Carousels — send ONE failed slide again (PLAN.md "The flow" step 7; src/lib/carousel/retry.ts).
//   POST { generationId } — one of the user's carousel slide rows, `failed`
//        → 200 { generationId, jobRef, job } — the row is `processing` again (error cleared), on the
//          user's ACTIVE key; the same prompt and the stored Atlas inputs (re-uploaded if Atlas says no)
//        → 400 bad body / already done / never got a prompt · 404 not found · 409 still in flight (or
//          already being sent again) · 428 no_atlas_key · 502 the submit failed (the row failed again)
// No Gemini again, no cap on manual retries (params.carousel.retried counts them).

export const maxDuration = 120;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const deadline = Date.now() + (maxDuration - 15) * 1000;
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const body = (await req.json().catch(() => null)) as { generationId?: unknown } | null;
    const id = body && typeof body.generationId === "string" && UUID_RE.test(body.generationId) ? body.generationId.toLowerCase() : null;
    if (!id) return NextResponse.json({ error: "Send { generationId } — the slide to send again." }, { status: 400 });
    const r = await retryCarouselSlide(createAdminClient(), user.id, { id }, { source: "manual", deadlineMs: deadline });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json({ generationId: r.generationId, jobRef: r.jobRef, job: r.job });
  } catch (err) {
    return failed(err);
  }
}
