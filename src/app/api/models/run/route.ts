import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { startModelRun } from "@/lib/models/run";
import type { RunAnswer } from "@/lib/models/types";
import { checkMemberCap } from "@/lib/memberCap";
import { actorOf } from "@/lib/team";

// Models — ONE run of any model of the catalog, on the USER's own key (docs/MODELS.md §3 B, 2026-10-06 — Daniel:
// "full access to every tool that's available"; BYOK: the provider bills the key, creditCost 0). The Models page's
// Run; the MCP's run_model calls the same core (src/lib/models/run.ts) with its own guard first.
//   POST { model, inputs, note?, characterId?, id? } — `inputs` by the model's own input names (model_info /
//        GET /api/models/info), files as own-storage URLs (presign_upload) or data: URIs; `id` = the optimistic
//        card's UUID (the row goes in under it)
//        → 200 { generationId, jobRef, usd, estimate } (RunAnswer)
//        → the core's refusal: 404 no such model · 400 { error, errors? } (every input error at once, a foreign
//          file, a character not the user's) · 428 no_atlas_key · 409 that id was already sent · 502 after the row
//          (the row failed with words; `generationId` names it) · 500 submitted but not recorded (`generationId`)
// The row settles through wanSettle (the webhook, reconcile, the cron) — every output mirrored to our storage.
// next.config traces ffmpeg + sharp for this route (an input clip may be measured). The key is never logged.
// TM1 (2026-11-04 — docs/TEAM.md): the row is the ACCOUNT's (user.id) with started_by = the person (team.ts actorOf); a
// MEMBER over their daily cap → 402 { error, code: "member_cap" } before anything is sent (memberCap.checkMemberCap).

// the inputs are fetched and sent to the provider (≤ 12 files, up to 200 MB a clip), then the submit
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const deadline = Date.now() + (maxDuration - 20) * 1000;
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Send the run as { model, inputs, note?, characterId?, id? }." }, { status: 400 });
    }
    const admin = createAdminClient();
    const capped = await checkMemberCap(admin, user);
    if (capped) return NextResponse.json({ error: capped.error, ...(capped.code ? { code: capped.code } : {}) }, { status: capped.status });
    const startedBy = actorOf(user);
    const started = await startModelRun(admin, user.id, {
      ...(startedBy ? { startedBy } : {}),
      ownerIds: user.ownerIds, // OF1: the file inputs checked against the account's owner-id set
      model: typeof body.model === "string" ? body.model : "",
      inputs: body.inputs,
      note: typeof body.note === "string" ? body.note : null,
      characterId: typeof body.characterId === "string" ? body.characterId : null,
      id: typeof body.id === "string" ? body.id : undefined,
      deadlineMs: deadline,
    });
    if (!started.ok) {
      return NextResponse.json(
        {
          error: started.error,
          ...(started.errors ? { errors: started.errors } : {}),
          ...(started.generationId ? { generationId: started.generationId } : {}),
        },
        { status: started.status },
      );
    }
    const answer: RunAnswer = { generationId: started.generationId, jobRef: started.jobRef, usd: started.usd, estimate: started.estimate };
    return NextResponse.json(answer);
  } catch (err) {
    return failed(err);
  }
}
