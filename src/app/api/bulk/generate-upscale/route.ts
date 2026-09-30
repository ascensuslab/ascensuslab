import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { submitUpscaleItem } from "@/lib/bulkUpscaleServer";

// Bulk › Upscale — POST /api/bulk/generate-upscale { batchId?, itemId } submits ONE clip of an upscale
// batch (docs/BULK_UPSCALE.md) through startUpscaleJob, the Studio's core (docs/UPSCALE.md): the clip
// downloaded and measured, the row FIRST (batch_id + params.bulk), the per-source claim, Atlas's
// generateVideo on the user's own key. generate-swap's structure and its server-side CLAIM (one
// submitter per clip):
//   → { generationId, jobRef, usd, seconds }         submitted (seconds = the clip's measured length)
//   → { generationId, skipped: true, adopted? }      a live / finished generation for this clip
//   → { skipped: true, claimed: true }               another request holds this clip's claim
//   → 428 { error: "no_atlas_key" }                  no active key — before the claim, no clip blamed
//   → 502 { error, keyRefused: true, generationId }  Atlas refused the key — the clip is not blamed
//   → 400 / 404 / 409 (batch cancelled) / 500 / 502 — { error, generationId? }; after the claim the
//     item records "submit: <error>".
// The checks, the claim and the writes live in src/lib/bulkUpscaleServer.ts (submitUpscaleItem).

export const maxDuration = 300; // = GENERATE_UPSCALE_MAX_DURATION_S (the claim's lifetime)

export async function POST(req: NextRequest) {
  // startUpscaleJob must be done by then (/api/upscale's margin)
  const deadlineMs = Date.now() + (maxDuration - 20) * 1000;
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const body = await req.json().catch(() => null);
    const a = await submitUpscaleItem(createAdminClient(), user.id, body, { deadlineMs });
    return NextResponse.json(a.body, { status: a.status });
  } catch (err) {
    return failed(err);
  }
}
