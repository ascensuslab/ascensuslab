import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { createCarouselBatch } from "@/lib/bulkCarouselServer";

// Bulk › Carousels — POST /api/bulk/batch-carousel creates a carousels batch: every photo becomes one
// carousel of ONE character — one Gemini reading, then one Nano Banana edit per planned slide on the
// user's own Atlas key (docs/BULK_CAROUSELS.md). No long work here — the photos are already on our R2
// (Bulk uploaded them) and nothing is spent.
// Body { characterId, faceAssetId?, plan: { styles, perStyle, counts? }, photos: [{ url, name?, width?, height? }]
// (1–50, the user's own files, each once) } → { batchId, total }.
// 401 not signed in · 404 "character not found" · 400 with the words the user reads (the plan, the face
// picture, the photos) · 428 no_atlas_key (nothing written) · 500 { notConfigured } (OPENROUTER_API_KEY;
// nothing written) or "run supabase/phase-ac-bulk-wan.sql". The checks and the writes live in
// src/lib/bulkCarouselServer.ts (createCarouselBatch). The engine then drives
// /api/bulk/generate-carousel per photo.

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const body = await req.json().catch(() => null);
    const a = await createCarouselBatch(createAdminClient(), user.id, body);
    return NextResponse.json(a.body, { status: a.status });
  } catch (err) {
    // a CharactersDbError lands here too ("run supabase/phase-ab-characters.sql" while the table is missing)
    return failed(err);
  }
}
