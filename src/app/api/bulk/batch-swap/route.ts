import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { createSwapBatch } from "@/lib/bulkSwapServer";

// Bulk › Photos — POST /api/bulk/batch-swap creates a photos batch: every photo becomes one Qwen
// 2.1 BFS swap of ONE character, on the app's RunPod account (docs/BULK_SWAP.md). No long work
// here — the photos are already on our R2 (Bulk uploaded them) and nothing is spent.
// Body { characterId, photos: [{ url, name?, width?, height? }] (1–50, our storage), task?,
// steps?, batch?, seed?, outfitId?, extraUrls?, refAssets? } → { batchId, total }.
// 401 not signed in · 404 "character not found" · 400 with the words the user reads (the
// pictures — resolveSwapSlots, exactly as POST /api/swap — the photos, the notes, the ranges) ·
// 500 swap not configured (names the variable; nothing written) or "run
// supabase/phase-ac-bulk-wan.sql". The checks and the writes live in src/lib/bulkSwapServer.ts
// (createSwapBatch). The engine then drives /api/bulk/generate-swap per photo.

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const body = await req.json().catch(() => null);
    const a = await createSwapBatch(createAdminClient(), user.id, body);
    return NextResponse.json(a.body, { status: a.status });
  } catch (err) {
    // a CharactersDbError / WardrobeDbError lands here too ("run supabase/phase-ab-characters.sql"
    // / "run supabase/phase-ad-wardrobe.sql" while those tables are missing)
    return failed(err);
  }
}
