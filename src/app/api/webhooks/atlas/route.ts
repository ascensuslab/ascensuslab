import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { atlasFailureReason, type AtlasPrediction } from "@/lib/atlas";
import { verifyAtlasSignature } from "@/lib/atlasWebhook";
import { applyPredictionToSlide, type SettleSlide } from "@/lib/carouselSettle";
import { settleWanGeneration, WAN_JOB_PREFIX, type WanSettleRow } from "@/lib/wanSettle";

// Atlas Cloud webhook receiver (docs/en/webhooks) — the PRIMARY settle path in
// production: every carousel slide submit and every Wan 3.0 video submit
// carries webhook_url pointing here, and Atlas POSTs a signed terminal event
// the moment the prediction reaches a terminal state. Signature: Ed25519 over
// "<timestamp>.<raw_body>", public keys from Atlas's JWKS (no secret on our
// side); ~5 min replay window. Delivery is at-least-once — settles are
// idempotent because every write in lib/carouselSettle is conditional on
// status="generating" and every write in lib/wanSettle on pending/processing,
// so a retry after settle (or a race with the polling fallback) is a clean no-op.
// SECURITY per their docs: the signature proves ORIGIN, not ownership — we act
// only when session_id matches a slide WE created, or a generations row WE
// created ("atlas:" + session_id) — the provider_job_id lookups.
// House rule: signed output URLs are never logged.

export const maxDuration = 120; // the R2 mirror rides inside: a ~2 MB slide, or a Wan video of tens of MB

type AtlasWebhookEvent = {
  session_id?: string;
  event_type?: string;
  status?: "OK" | "ERROR";
  payload?: {
    status?: string;
    outputs?: string[];
    has_nsfw_contents?: boolean[];
    error?: unknown;
    error_message?: string;
    error_code?: number;
  };
  error?: string;
};

/** The event → the prediction result, exactly as the slide path always read it. */
function predictionFrom(event: AtlasWebhookEvent): AtlasPrediction {
  const p = event.payload;
  return event.status === "OK" && p?.status === "completed" && p.outputs?.[0]
    ? { state: "done", url: p.outputs[0], nsfw: p.has_nsfw_contents?.[0] === true }
    : {
        state: "failed",
        error: event.error
          ?? (p?.status === "timeout" ? "timed out at the provider" : atlasFailureReason(p ?? {})),
      };
}

export async function POST(req: NextRequest) {
  const raw = await req.text(); // signature covers the RAW bytes — parse later

  const verified = await verifyAtlasSignature({
    ts: req.headers.get("X-AtlasCloud-Webhook-Timestamp"),
    kid: req.headers.get("X-AtlasCloud-Webhook-Key-Id"),
    sig: req.headers.get("X-AtlasCloud-Webhook-Signature-Ed25519")
      ?? req.headers.get("X-AtlasCloud-Webhook-Signature"),
    raw,
  });
  if (!verified) return NextResponse.json({ error: "invalid signature" }, { status: 401 });

  let event: AtlasWebhookEvent;
  try {
    event = JSON.parse(raw) as AtlasWebhookEvent;
  } catch {
    return NextResponse.json({ error: "malformed body" }, { status: 400 });
  }
  const sessionId = event.session_id;
  if (!sessionId) return NextResponse.json({ error: "no session_id" }, { status: 400 });

  try {
    // Correlate to a slide WE created — this is the ownership check. An
    // already-settled slide → 200 no-op (at-least-once retries).
    const admin = createAdminClient();
    const { data: slide, error } = await admin
      .from("carousel_slides").select("*")
      .eq("provider_job_id", sessionId).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 }); // retry, please
    if (slide) {
      if (slide.status !== "generating") return NextResponse.json({ ok: true, unknown: false });
      const outcome = await applyPredictionToSlide(admin, slide as SettleSlide, predictionFrom(event));
      return NextResponse.json({ ok: true, outcome });
    }

    // Not a slide: a Wan 3.0 video? Same ownership rule — only a generations row
    // WE created carries "atlas:" + this id. Unknown or settled → 200 no-op.
    const { data: gen, error: genErr } = await admin
      .from("generations")
      .select("id, user_id, provider_job_id, status, r2_prefix, created_at, params")
      .eq("provider_job_id", WAN_JOB_PREFIX + sessionId)
      .maybeSingle();
    if (genErr) return NextResponse.json({ error: genErr.message }, { status: 500 }); // retry, please
    if (!gen || (gen.status !== "pending" && gen.status !== "processing")) {
      return NextResponse.json({ ok: true, unknown: !gen });
    }
    // A finished video settles from the event itself. Anything else is confirmed
    // against /prediction (on the user's key) before the row fails: a paid video
    // is never failed on an event shape not yet seen for generateVideo (it may
    // say "succeeded", or carry no outputs yet).
    const pred = predictionFrom(event);
    const outcome = await settleWanGeneration(admin, gen as WanSettleRow, pred.state === "done" ? pred : undefined);
    return NextResponse.json({ ok: true, outcome });
  } catch (err) {
    // 5xx so Atlas retries — settles are idempotent
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
