import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireDevMode } from "@/lib/devModeServer";
import { fetchAsDataUri, submitNano } from "@/lib/atlas";
import { getAtlasKeyForUser } from "@/lib/atlasKeyStore";
import { carouselWebhookUrl } from "@/lib/atlasWebhook";

// One slide, one attempt, SAME stored instruction (never a new Luna read).
// Two entry points share it:
//   retry   — a failed slide runs again
//   re-roll — a done slide is replaced; its current render is stashed in
//             prev_image_url and restored by the poll route if the attempt dies
// BYOK: runs on the user's own Atlas key; the app charges nothing.
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const devGate = await requireDevMode(user);
    if (devGate) return devGate;
    const { slideId } = (await req.json()) as { slideId?: string };
    if (!slideId) return NextResponse.json({ error: "slideId required" }, { status: 400 });

    const admin = createAdminClient();
    const atlasKey = await getAtlasKeyForUser(admin, user.id);
    if (!atlasKey) {
      return NextResponse.json({ error: "no_atlas_key" }, { status: 428 });
    }
    const { data: slide, error } = await admin
      .from("carousel_slides").select("*")
      .eq("id", slideId).eq("user_id", user.id).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!slide) return NextResponse.json({ error: "not found" }, { status: 404 });
    if (slide.status !== "failed" && slide.status !== "done") {
      return NextResponse.json({ error: "only a failed or finished slide can run again" }, { status: 409 });
    }
    if (!slide.instruction) {
      return NextResponse.json({ error: "this slide has no stored instruction" }, { status: 409 });
    }
    const { data: carousel, error: ce } = await admin
      .from("carousels").select("*")
      .eq("id", slide.carousel_id).eq("user_id", user.id).maybeSingle();
    if (ce || !carousel) return NextResponse.json({ error: ce?.message ?? "carousel missing" }, { status: 500 });

    const wasDone = slide.status === "done";
    const { data: claimed } = await admin
      .from("carousel_slides")
      .update({
        status: "generating",
        credit_cost: 0,
        error: null,
        provider_job_id: null,
        // a re-roll keeps its escape hatch; a plain retry has nothing to keep
        prev_image_url: wasDone ? slide.image_url : null,
        image_url: wasDone ? null : slide.image_url,
      })
      .eq("id", slideId).eq("user_id", user.id).eq("status", slide.status)
      .select("id").maybeSingle();
    if (!claimed) {
      return NextResponse.json({ error: "slide changed state — try again" }, { status: 409 });
    }

    const settleBack = async (errText: string) => {
      if (wasDone) {
        await admin.from("carousel_slides")
          .update({
            status: "done", image_url: slide.image_url, prev_image_url: null,
            error: `re-roll failed: ${errText}`,
          })
          .eq("id", slideId).eq("user_id", user.id);
      } else {
        await admin.from("carousel_slides")
          .update({ status: "failed", error: errText })
          .eq("id", slideId).eq("user_id", user.id);
      }
    };

    const src = await fetchAsDataUri(carousel.source_url);
    if (!src.ok) {
      await settleBack(src.error);
      return NextResponse.json({ error: src.error }, { status: 502 });
    }
    const sub = await submitNano(atlasKey, {
      prompt: slide.instruction,
      imageDataUri: src.dataUri,
      aspectRatio: carousel.ratio,
      webhookUrl: carouselWebhookUrl(),
    });
    if (!sub.ok) {
      await settleBack(sub.error);
      return NextResponse.json({ error: sub.error }, { status: sub.status });
    }
    await admin.from("carousel_slides")
      .update({ provider_job_id: sub.id })
      .eq("id", slideId).eq("user_id", user.id);

    const { data: fresh } = await admin
      .from("carousel_slides").select("*")
      .eq("carousel_id", slide.carousel_id).eq("user_id", user.id).order("idx");
    return NextResponse.json({ ok: true, slides: fresh ?? [] });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
