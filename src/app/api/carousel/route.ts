import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { startCarousel } from "@/lib/carousel/start";

// Carousels — one photo × one character → one Gemini reading → one Nano Banana 2 edit per slide
// (google/nano-banana-2/edit-developer, 3:4, 1K, $0.028), on the USER's own Atlas key (BYOK, creditCost 0).
// docs/CAROUSELS.md (the recipe) + "In the app (as built, server)"; src/lib/carousel/start.ts (the flow).
//   POST { ids: string[], photoUrl, characterId, faceAssetId?, styles: CarouselStyle[], perStyle, counts? }
//        (`counts` = one count per style, optional; perStyle is the default for a style without one)
//        `ids` = the optimistic cards' UUIDs, one per slide (slideCount({ styles, perStyle, counts })) — the rows
//        go in under them, slide i under ids[i] (the plan's order: now_1, now_2, big_1, …)
//        → 200 { carouselId, generationIds, usd, jobs } — `jobs` = the slide rows as the feed's Job (rowToJob:
//          kind "image", carousel = params.carousel), `usd` = slides × $0.028 (the Atlas estimate)
//        → 4xx / 5xx { error, generationIds? } — `generationIds` when rows were written (and failed)
// Refusals before any write: 401 · 400 body / photo / face picture · 404 character · 428 no_atlas_key ·
// 500 reader not configured · 409 the same photo + character in flight. After the rows: 422 (Gemini
// declined the photo) / 502 (the reading or the uploads failed; every slide row failed with words).
// No GET: the feed follows the rows (Realtime + the reconcile). The key is never logged.

// the photo is read (one Gemini call, ≈ 10–40 s), uploaded, then up to 20 submits (4 at a time)
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const deadline = Date.now() + (maxDuration - 15) * 1000;
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const body = await req.json().catch(() => null);
    const started = await startCarousel(createAdminClient(), user.id, { body, deadlineMs: deadline });
    if (!started.ok) {
      return NextResponse.json(
        { error: started.error, ...(started.generationIds ? { generationIds: started.generationIds } : {}) },
        { status: started.status },
      );
    }
    const { carouselId, generationIds, usd, jobs } = started;
    return NextResponse.json({ carouselId, generationIds, usd, jobs });
  } catch (err) {
    return failed(err);
  }
}
