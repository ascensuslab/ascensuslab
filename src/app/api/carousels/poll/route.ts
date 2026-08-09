import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getPrediction } from "@/lib/atlas";
import { streamUrlToR2 } from "@/lib/r2";

// The only status reader (Atlas has no webhook). For every generating slide:
//   done   → mirror the signed Atlas URL to OUR R2 FIRST, then flip to done —
//            a done row never points at an expiring URL.
//   failed → refund exactly credit_cost; a re-roll restores its stashed
//            previous image instead of failing the slot.
//   poll error → leave in flight; the next tick retries (spec: a prediction
//            already paid for must never be abandoned because a poll blipped).

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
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

    await Promise.all(inFlight.map(async (s) => {
      const pred = await getPrediction(s.provider_job_id as string);
      if (pred.state === "processing" || pred.state === "error") return;

      if (pred.state === "done") {
        let mirrored: string;
        try {
          const key = `carousels/${user.id}/${carouselId}/${s.id}-${String(s.provider_job_id).slice(0, 12)}.png`;
          mirrored = (await streamUrlToR2(pred.url, key)).url;
        } catch (e) {
          console.error("carousel R2 mirror failed (will retry):", e);
          return; // stay in flight — next tick tries again
        }
        await admin.from("carousel_slides")
          .update({
            status: "done",
            image_url: mirrored,
            nsfw: pred.nsfw,
            prev_image_url: null,
            error: null,
            completed_at: new Date().toISOString(),
          })
          .eq("id", s.id).eq("user_id", user.id).eq("status", "generating");
        return;
      }

      // failed — settle the row first, then money
      if (s.prev_image_url) {
        // a re-roll that died: the old render comes back, nothing is lost
        await admin.from("carousel_slides")
          .update({
            status: "done",
            image_url: s.prev_image_url,
            prev_image_url: null,
            error: `re-roll failed: ${pred.error}`,
            completed_at: new Date().toISOString(),
          })
          .eq("id", s.id).eq("user_id", user.id).eq("status", "generating");
      } else {
        await admin.from("carousel_slides")
          .update({ status: "failed", error: pred.error, completed_at: new Date().toISOString() })
          .eq("id", s.id).eq("user_id", user.id).eq("status", "generating");
      }
      newFailures++;
      const { error: re } = await admin.rpc("refund_credits", {
        p_user: user.id, p_amount: s.credit_cost,
      });
      if (re) console.error("carousel refund failed:", re.message);
    }));

    const { data: fresh } = await admin
      .from("carousel_slides").select("*")
      .eq("carousel_id", carouselId).eq("user_id", user.id).order("idx");
    return NextResponse.json({ slides: fresh ?? [], newFailures });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
