import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { atlasKeySet, fetchAsDataUri, lunaAnalyze, submitNano } from "@/lib/atlas";
import { getCarouselSlideCost } from "@/lib/credits";
import type { RecipeKey } from "@/lib/carousels";

// The run starter (Addendum-11 §6 money order):
//   analysis charges NOTHING → Luna writes the manifest → instructions stored
//   → wait slides claimed (conditional update, so a double-fire can't double
//   anything) → deduct claimed × cost → four Nano submits; a submit that
//   throws refunds its slide immediately.
// Also the RESUME path: if the manifest already exists and slides still sit
// in `wait` (a previous run deducted nothing / got out-of-credits), it skips
// Luna and goes straight to claim + deduct + submit.
export const maxDuration = 300; // Luna alone is ~30 s

// preflight: the per-slide credit price for the create-flow costline
export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const cost = await getCarouselSlideCost(createAdminClient());
    return NextResponse.json({ cost });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    if (!atlasKeySet()) {
      return NextResponse.json(
        { error: "carousel engine is not configured: ATLASCLOUD_API_KEY is not set" },
        { status: 503 },
      );
    }
    const { carouselId } = (await req.json()) as { carouselId?: string };
    if (!carouselId) return NextResponse.json({ error: "carouselId required" }, { status: 400 });

    const admin = createAdminClient();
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

    const cost = await getCarouselSlideCost(admin);

    // cheap early 402 so a broke account doesn't spend a Luna call
    const { data: prof } = await admin
      .from("profiles").select("credits").eq("id", user.id).maybeSingle();
    if ((prof?.credits ?? 0) < cost * waiting.length) {
      return NextResponse.json({ error: "out of credits" }, { status: 402 });
    }

    // ── the read (skipped when a manifest is already stored) ──────────────
    let manifest = carousel.manifest as { prompts?: Record<string, string> } | null;
    if (!manifest?.prompts) {
      const src = await fetchAsDataUri(carousel.source_url);
      if (!src.ok) {
        return NextResponse.json({ analysisFailed: true, error: src.error }, { status: 502 });
      }
      const luna = await lunaAnalyze(src.dataUri);
      if (!luna.ok) {
        // nothing stored, nothing charged — the client shows the runbar.bad copy
        return NextResponse.json({ analysisFailed: true, error: luna.error }, { status: 502 });
      }
      manifest = luna.manifest;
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
        .update({ instruction, status: "generating", credit_cost: cost, error: null })
        .eq("id", s.id).eq("user_id", user.id).eq("status", "wait")
        .select("id").maybeSingle();
      if (got) claimed.push({ ...s, instruction });
    }
    if (!claimed.length) {
      // another invocation won the race and is paying for these slides
      return NextResponse.json({ ok: true, raced: true });
    }

    // ── deduct exactly what was claimed ───────────────────────────────────
    const { data: ok, error: de } = await admin.rpc("deduct_credits", {
      p_user: user.id, p_amount: cost * claimed.length,
    });
    if (de || !ok) {
      // roll the claim back — slides return to wait, nothing was charged
      for (const s of claimed) {
        await admin.from("carousel_slides")
          .update({ status: "wait" }).eq("id", s.id).eq("user_id", user.id);
      }
      if (de) return NextResponse.json({ error: `credits: ${de.message}` }, { status: 500 });
      return NextResponse.json({ error: "out of credits" }, { status: 402 });
    }
    const refundOne = () =>
      admin.rpc("refund_credits", { p_user: user.id, p_amount: cost })
        .then(({ error: e }) => { if (e) console.error("refund failed:", e.message); });

    // ── the four submits, original source every time, in parallel ─────────
    const src = await fetchAsDataUri(carousel.source_url);
    if (!src.ok) {
      for (const s of claimed) {
        await refundOne();
        await admin.from("carousel_slides")
          .update({ status: "failed", error: src.error })
          .eq("id", s.id).eq("user_id", user.id);
      }
      return NextResponse.json({ error: src.error }, { status: 502 });
    }
    await Promise.all(claimed.map(async (s) => {
      const sub = await submitNano({
        prompt: s.instruction as string,
        imageDataUri: src.dataUri,
        aspectRatio: carousel.ratio,
      });
      if (sub.ok) {
        await admin.from("carousel_slides")
          .update({ provider_job_id: sub.id })
          .eq("id", s.id).eq("user_id", user.id);
      } else {
        await refundOne();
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
