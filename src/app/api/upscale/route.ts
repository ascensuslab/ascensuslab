import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { readUpscaleBody, startUpscaleJob } from "@/lib/upscaleStart";

// Upscale — BytePlus's video upscaler on Atlas Cloud (byteplus/video/upscaler), on the USER's own
// Atlas key (BYOK like Wan: Atlas bills them, creditCost 0). docs/UPSCALE.md.
//   POST { id?, resolution: "720p" | "1080p", sourceId? | url? } — exactly one of `sourceId` (a
//        finished video of the user's) or `url` (a video in the user's own folders on our storage);
//        `id` = the optimistic card's UUID (the row goes in under it)
//        → { generationId, jobRef, usd, seconds, job } — `job` = the inserted row as the feed's Job
//          (rowToJob: mode "upscale", kind "video", upscale = params.upscale), `usd` the estimate
//          (seconds × $0.003 on the user's key), `seconds` the source's measured length.
// POST: auth (401) → the body (readUpscaleBody: 400) → startUpscaleJob (src/lib/upscaleStart.ts):
// the source (not found 404 · not done / not a video / not the user's own file 400) → the same
// upscale in flight (409) → the user's Atlas key (428 no_atlas_key) → the video measured (≤ 200 MB,
// ≤ 60 s, a picture track: 400) → the row FIRST (id taken → 409) → the claim (a later identical
// click → 409, its row removed) → generateVideo → the stamp. A failure after the insert fails the row
// (502, `generationId` names it); settling is src/lib/wanSettle.ts (the webhook, reconcile, the cron).
// No GET: the feed follows the row (Realtime + the 12 s reconcile), and the cost line is
// estUpscaleUsd (src/lib/pricing.ts) on the client. The key is never logged.

// the source is downloaded and measured (≤ 200 MB) before anything is written, then the submit
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const deadline = Date.now() + (maxDuration - 20) * 1000;
  try {
    const user = await requireUser();
    if (!user) return unauthorized();

    const read = readUpscaleBody(await req.json().catch(() => null));
    if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });

    const started = await startUpscaleJob(createAdminClient(), user.id, { body: read.body, deadlineMs: deadline });
    if (!started.ok) {
      return NextResponse.json(
        { error: started.error, ...(started.generationId ? { generationId: started.generationId } : {}) },
        { status: started.status },
      );
    }
    const { generationId, jobRef, usd, seconds, job } = started;
    return NextResponse.json({ generationId, jobRef, usd, seconds, job });
  } catch (err) {
    return failed(err);
  }
}
