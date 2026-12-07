import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { atlasFailureReason, predictionDone, type AtlasPrediction } from "@/lib/atlas";
import { verifyAtlasSignature } from "@/lib/atlasWebhook";
import { settleWanGeneration, WAN_JOB_PREFIX, type WanSettleRow } from "@/lib/wanSettle";

// Atlas Cloud webhook receiver — the PRIMARY settle path: every Wan video submit carries webhook_url pointing here.
// Signature: Ed25519 over "<timestamp>.<raw_body>", public keys from Atlas's JWKS (no secret on our side); ~5 min replay
// window. Delivery is at-least-once; settles are idempotent because every write in lib/wanSettle is conditional on
// pending/processing, so a retry (or a race with the polling fallback) is a no-op.
// SECURITY: the signature proves ORIGIN, not ownership — we act only when session_id matches a generations row WE created
// ("atlas:" + session_id). An unknown session (e.g. a late carousel-slide event) → 200 no-op.
// Signed output URLs are never logged. A model run may finish with several outputs; all of them reach the settle
// (predictionDone, shared with the poll), which mirrors them all.

export const maxDuration = 120; // the R2 mirror rides inside: a Wan video of tens of MB
/** the video's copy must end by here (from the request's start): the poster, the row write and the answer follow */
const MIRROR_ENDS_MS = 105_000;

type AtlasWebhookEvent = {
  session_id?: string;
  event_type?: string;
  status?: "OK" | "ERROR";
  payload?: {
    status?: string;
    /** URL strings (Wan, the upscalers, a slide); an { url } item is read too */
    outputs?: unknown[];
    has_nsfw_contents?: boolean[];
    error?: unknown;
    error_message?: string;
    error_code?: number;
  };
  error?: string;
};

/** The event → the prediction result: a completed event with at least one output → done with EVERY output
 *  (predictionDone); anything else → failed with its words (the route confirms a failure by the poll). */
function predictionFrom(event: AtlasWebhookEvent): AtlasPrediction {
  const p = event.payload;
  const done = event.status === "OK" && p?.status === "completed" ? predictionDone(p.outputs, p.has_nsfw_contents) : null;
  return done?.state === "done"
    ? done
    : {
        state: "failed",
        error: event.error
          ?? (p?.status === "timeout" ? "timed out at the provider" : atlasFailureReason(p ?? {})),
      };
}

export async function POST(req: NextRequest) {
  const started = Date.now();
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
    // A Wan 3.0 video: the ownership check — only a generations row WE created
    // carries "atlas:" + this id. Unknown or settled → 200 no-op.
    const admin = createAdminClient();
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
    const outcome = await settleWanGeneration(admin, gen as WanSettleRow, pred.state === "done" ? pred : undefined, {
      source: "webhook",
      mirrorBudgetMs: Math.max(5_000, started + MIRROR_ENDS_MS - Date.now()), // the video's copy ends before the function does
    });
    return NextResponse.json({ ok: true, outcome });
  } catch (err) {
    // 5xx so Atlas retries — settles are idempotent
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
