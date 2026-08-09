// The ONE place a carousel slide goes from "generating" to settled — shared by
// the Atlas webhook (primary in prod), the poll route (detail page / local
// dev), and the daily mop-up cron. Takes the prediction RESULT (the webhook
// already carries it; pollers fetch it first via getPrediction).
//
// Invariants preserved from the original poll route:
//   done   → mirror the signed Atlas URL to OUR R2 FIRST, then flip — a done
//            row never points at an expiring URL; mirror failure = "inflight"
//            (retry next delivery/tick, never abandon).
//   failed → a re-roll restores its stashed prev_image_url instead of failing
//            the slot; legacy paid-era slides (credit_cost > 0) still refund.
//   Every write is conditional on .eq(status, "generating") — idempotent under
//   webhook retries (at-least-once) AND concurrent pollers.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AtlasPrediction } from "@/lib/atlas";
import { streamUrlToR2 } from "@/lib/r2";

export type SettleSlide = {
  id: string;
  carousel_id: string;
  user_id: string;
  provider_job_id: string | null;
  status: string;
  prev_image_url: string | null;
  credit_cost: number;
};

export async function applyPredictionToSlide(
  admin: SupabaseClient,
  s: SettleSlide,
  pred: AtlasPrediction,
): Promise<"done" | "failed" | "inflight"> {
  if (pred.state === "processing" || pred.state === "error") return "inflight";

  if (pred.state === "done") {
    let mirrored: string;
    try {
      const key = `carousels/${s.user_id}/${s.carousel_id}/${s.id}-${String(s.provider_job_id).slice(0, 12)}.png`;
      mirrored = (await streamUrlToR2(pred.url, key)).url;
    } catch (e) {
      console.error("carousel R2 mirror failed (will retry):", e);
      return "inflight"; // stay in flight — the next delivery/tick tries again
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
      .eq("id", s.id).eq("user_id", s.user_id).eq("status", "generating");
    return "done";
  }

  // failed — settle the row first, then legacy money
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
      .eq("id", s.id).eq("user_id", s.user_id).eq("status", "generating");
  } else {
    await admin.from("carousel_slides")
      .update({ status: "failed", error: pred.error, completed_at: new Date().toISOString() })
      .eq("id", s.id).eq("user_id", s.user_id).eq("status", "generating");
  }
  // legacy paid-era slides only — BYOK slides carry credit_cost 0
  if (s.credit_cost > 0) {
    const { error: re } = await admin.rpc("refund_credits", {
      p_user: s.user_id, p_amount: s.credit_cost,
    });
    if (re) console.error("carousel refund failed:", re.message);
  }
  return "failed";
}
