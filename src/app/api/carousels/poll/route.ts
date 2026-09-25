import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireDevMode } from "@/lib/devModeServer";
import { getPrediction } from "@/lib/atlas";
import { getAtlasKeyForUser } from "@/lib/atlasKeyStore";
import { applyPredictionToSlide, type SettleSlide } from "@/lib/carouselSettle";

// The FALLBACK status reader — in production the Atlas webhook
// (/api/webhooks/atlas) settles slides the moment they finish; this route
// serves the open detail page (instant UI) and local dev, where Atlas can't
// reach a webhook_url. All settle semantics live in lib/carouselSettle —
// idempotent with the webhook by construction.
// BYOK: predictions are read with the USER's key. Key removed mid-flight →
// 428; the engine shows the key notice and keeps the slides untouched.

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const devGate = await requireDevMode(user);
    if (devGate) return devGate;
    const { carouselId } = (await req.json()) as { carouselId?: string };
    if (!carouselId) return NextResponse.json({ error: "carouselId required" }, { status: 400 });

    const admin = createAdminClient();
    const { data: slides, error } = await admin
      .from("carousel_slides").select("*")
      .eq("carousel_id", carouselId).eq("user_id", user.id).order("idx");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const inFlight = (slides ?? []).filter(
      (s) => s.status === "generating" && s.provider_job_id,
    );
    let newFailures = 0;

    const atlasKey = inFlight.length ? await getAtlasKeyForUser(admin, user.id) : null;
    if (inFlight.length && !atlasKey) {
      return NextResponse.json({ error: "no_atlas_key" }, { status: 428 });
    }

    await Promise.all(inFlight.map(async (s) => {
      const pred = await getPrediction(atlasKey as string, s.provider_job_id as string);
      const outcome = await applyPredictionToSlide(admin, s as SettleSlide, pred);
      if (outcome === "failed") newFailures++;
    }));

    const { data: fresh } = await admin
      .from("carousel_slides").select("*")
      .eq("carousel_id", carouselId).eq("user_id", user.id).order("idx");
    return NextResponse.json({ slides: fresh ?? [], newFailures });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
