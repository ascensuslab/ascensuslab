import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireDevMode } from "@/lib/devModeServer";
import { getPrediction } from "@/lib/atlas";
import { getAtlasKeyForUser } from "@/lib/atlasKeyStore";
import { applyPredictionToSlide, type SettleSlide } from "@/lib/carouselSettle";

// Settle ALL of the signed-in user's in-flight slides in one request — the
// list pages' sweep (useSettleSweep). Webhooks are primary on prod; this is
// the fallback that covers local dev (no webhook_url is ever sent) AND
// rescues webhook misses whose retries have expired. Same idempotent settle
// lib as the webhook, so racing deliveries/pollers is harmless.

export const maxDuration = 60;

const MAX_SLIDES = 60; // per sweep; the 5 s tick picks up the rest

export async function POST() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const devGate = await requireDevMode(user);
    if (devGate) return devGate;

    const admin = createAdminClient();
    const { data: rows, error } = await admin
      .from("carousel_slides").select("*")
      .eq("user_id", user.id)
      .eq("status", "generating")
      .not("provider_job_id", "is", null)
      .order("created_at", { ascending: true })
      .limit(MAX_SLIDES);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const slides = (rows ?? []) as SettleSlide[];
    if (slides.length === 0) {
      return NextResponse.json({ checked: 0, done: 0, failed: 0, inflight: 0 });
    }

    const key = await getAtlasKeyForUser(admin, user.id);
    if (!key) return NextResponse.json({ error: "no_atlas_key" }, { status: 428 });

    let done = 0, failed = 0, inflight = 0;
    await Promise.all(slides.map(async (s) => {
      const pred = await getPrediction(key, s.provider_job_id as string);
      const outcome = await applyPredictionToSlide(admin, s, pred);
      if (outcome === "done") done++;
      else if (outcome === "failed") failed++;
      else inflight++;
    }));
    return NextResponse.json({ checked: slides.length, done, failed, inflight });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
