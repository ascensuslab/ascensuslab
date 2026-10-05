import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { submitCarouselItem } from "@/lib/bulkCarouselServer";

// Bulk › Carousels — POST /api/bulk/generate-carousel { itemId } submits ONE photo of a carousels batch
// as one carousel (docs/BULK_CAROUSELS.md) through startCarousel, the Studio's core (docs/CAROUSELS.md):
// the slide rows FIRST (batch_id + params.bulk), ONE Gemini reading, then one Nano Banana edit per slide
// (4 in flight) on the user's own Atlas key. generate-swap's structure and its server-side CLAIM (one
// submitter per photo):
//   → { generationId, generationIds, carouselId, usd }   submitted (generationId = the first slide row)
//   → { generationId, skipped: true, adopted? }          a live / finished carousel for this photo
//   → { skipped: true, claimed: true }                   another request holds this photo's claim
//   → 428 { error: "no_atlas_key", noKey: true }         no active key — no photo blamed
//   → 500 { error, notConfigured: true }                 OPENROUTER_API_KEY missing — no photo blamed
//   → 502 { error, keyRefused: true, generationIds }     Atlas refused the key — the photo is not blamed
//   → 400 / 404 / 409 (batch cancelled) / 422 / 500 / 502 — { error, generationId? }; after the claim
//     the item records "submit: <error>" (a failed reading links its carousel's first row).
// The checks, the claim and the writes live in src/lib/bulkCarouselServer.ts (submitCarouselItem).

export const maxDuration = 300; // = GENERATE_CAROUSEL_MAX_DURATION_S (the claim's lifetime)
/** what the whole request may take before the answer: maxDuration less a margin */
const BUDGET_MS = 285_000;

export async function POST(req: NextRequest) {
  const began = Date.now();
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const body = await req.json().catch(() => null);
    const a = await submitCarouselItem(createAdminClient(), user.id, body, { budgetMs: BUDGET_MS - (Date.now() - began) });
    return NextResponse.json(a.body, { status: a.status });
  } catch (err) {
    // a CharactersDbError lands here: "run supabase/phase-ab-characters.sql" when the characters tables are missing
    return failed(err);
  }
}
