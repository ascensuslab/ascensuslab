import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireDevMode } from "@/lib/devModeServer";
import { fetchAsDataUri, submitNano } from "@/lib/atlas";
import { planCarousel } from "@/lib/carouselPlan";
import { getAtlasKeyForUser } from "@/lib/atlasKeyStore";
import { carouselWebhookUrl } from "@/lib/atlasWebhook";
import type { RecipeKey } from "@/lib/carousels";

// The run starter. BYOK (Phase Z3): every Atlas call runs on the USER's own
// key — no key, no run (428 no_atlas_key). Atlas bills their account
// directly, so the app charges nothing: slides are claimed (the conditional
// update stays — it's the double-fire guard, not billing) at credit_cost 0
// and there is no deduct/refund machinery left on this path.
// Also the RESUME path: if the manifest already exists and slides still sit
// in `wait` (a previous run died mid-way), it skips the planner and goes
// straight to claim + submit. The planner runs on the app's OpenRouter key
// (Gemini, src/lib/carouselPlan.ts); only the slide edits bill the user's key.
export const maxDuration = 300; // the planner alone can take ~30 s

// preflight for the create-flow costline: carousels are free IN-APP (the
// user's Atlas key pays Atlas directly), so the credit price is always 0.
export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const devGate = await requireDevMode(user);
    if (devGate) return devGate;
    return NextResponse.json({ cost: 0 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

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
    const atlasKey = await getAtlasKeyForUser(admin, user.id);
    if (!atlasKey) {
      return NextResponse.json({ error: "no_atlas_key" }, { status: 428 });
    }
    const { data: carousel, error } = await admin
      .from("carousels").select("*")
      .eq("id", carouselId).eq("user_id", user.id).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!carousel) return NextResponse.json({ error: "not found" }, { status: 404 });

    const { data: slides, error: se } = await admin
      .from("carousel_slides").select("*")
      .eq("carousel_id", carouselId).eq("user_id", user.id).order("idx");
    if (se) return NextResponse.json({ error: se.message }, { status: 500 });
    const waiting = (slides ?? []).filter((s) => s.status === "wait");
    if (!waiting.length) {
      return NextResponse.json({ error: "nothing to start — no waiting slides" }, { status: 409 });
    }

    // ── the read (skipped when a manifest is already stored) ──────────────
    let manifest = carousel.manifest as { prompts?: Record<string, string> } | null;
    if (!manifest?.prompts) {
      const src = await fetchAsDataUri(carousel.source_url);
      if (!src.ok) {
        return NextResponse.json({ analysisFailed: true, error: src.error }, { status: 502 });
      }
      const plan = await planCarousel(src.dataUri);
      if (!plan.ok) {
        // nothing stored — the client shows the runbar.bad copy
        return NextResponse.json({ analysisFailed: true, error: plan.error }, { status: 502 });
      }
      manifest = plan.manifest;
      const { error: me } = await admin
        .from("carousels")
        .update({ manifest, updated_at: new Date().toISOString() })
        .eq("id", carouselId).eq("user_id", user.id);
      if (me) return NextResponse.json({ error: me.message }, { status: 500 });
    }

    // ── claim wait slides (idempotent under a double-fire) ────────────────
    const claimed: typeof waiting = [];
    for (const s of waiting) {
      const instruction = manifest.prompts?.[s.recipe as RecipeKey];
      if (!instruction) continue; // schema-validated upstream; belt and braces
      const { data: got } = await admin
        .from("carousel_slides")
        .update({ instruction, status: "generating", credit_cost: 0, error: null })
        .eq("id", s.id).eq("user_id", user.id).eq("status", "wait")
        .select("id").maybeSingle();
      if (got) claimed.push({ ...s, instruction });
    }
    if (!claimed.length) {
      // another invocation won the race and is running these slides
      return NextResponse.json({ ok: true, raced: true });
    }

    // ── the four submits, original source every time, in parallel ─────────
    const src = await fetchAsDataUri(carousel.source_url);
    if (!src.ok) {
      for (const s of claimed) {
        await admin.from("carousel_slides")
          .update({ status: "failed", error: src.error })
          .eq("id", s.id).eq("user_id", user.id);
      }
      return NextResponse.json({ error: src.error }, { status: 502 });
    }
    const webhookUrl = carouselWebhookUrl();
    await Promise.all(claimed.map(async (s) => {
      const sub = await submitNano(atlasKey, {
        prompt: s.instruction as string,
        imageDataUri: src.dataUri,
        aspectRatio: carousel.ratio,
        webhookUrl,
      });
      if (sub.ok) {
        await admin.from("carousel_slides")
          .update({ provider_job_id: sub.id })
          .eq("id", s.id).eq("user_id", user.id);
      } else {
        await admin.from("carousel_slides")
          .update({ status: "failed", error: sub.error })
          .eq("id", s.id).eq("user_id", user.id);
      }
    }));

    const { data: fresh } = await admin
      .from("carousel_slides").select("*")
      .eq("carousel_id", carouselId).eq("user_id", user.id).order("idx");
    return NextResponse.json({ ok: true, slides: fresh ?? [] });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
