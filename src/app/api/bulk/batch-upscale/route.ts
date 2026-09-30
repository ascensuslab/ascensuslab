import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { createUpscaleBatch } from "@/lib/bulkUpscaleServer";

// Bulk › Upscale — POST /api/bulk/batch-upscale creates an upscale batch: every clip becomes one
// BytePlus upscale (docs/UPSCALE.md) at ONE resolution, on the user's own Atlas key
// (docs/BULK_UPSCALE.md). Nothing is spent here — the clips are already on our R2 (Bulk uploaded them).
// Body { clips: [{ url, name?, seconds?, width?, height? }] (1–50, the user's own files, each once),
// resolution: "720p" | "1080p" } → { batchId, total } (+ `existing: true` when the same batch was just
// made — a double Queue — and this is its id).
// 401 not signed in · 400 with the words the user reads (the resolution, the clips — a clip named by
// its name: not the user's, over 60 s by the client's measure, twice in the batch, gone, over 200 MB,
// not a video) · 428 no_atlas_key · 500 "run supabase/phase-ac-bulk-wan.sql" or a database error. The
// checks and the writes live in src/lib/bulkUpscaleServer.ts (createUpscaleBatch). The engine then
// drives /api/bulk/generate-upscale per clip.

export const maxDuration = 60; // = BATCH_UPSCALE_MAX_DURATION_S (one HEAD per clip, ≤ 25 s for 50 stalled ones)

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const body = await req.json().catch(() => null);
    const a = await createUpscaleBatch(createAdminClient(), user.id, body);
    return NextResponse.json(a.body, { status: a.status });
  } catch (err) {
    return failed(err);
  }
}
