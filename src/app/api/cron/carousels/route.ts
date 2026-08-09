import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { getPrediction } from "@/lib/atlas";
import { getAtlasKeyForUser } from "@/lib/atlasKeyStore";
import { applyPredictionToSlide, type SettleSlide } from "@/lib/carouselSettle";

// Carousel mop-up sweep — LAST line of defense behind the Atlas webhook
// (primary, instant) and page polling (fallback). Catches the rare delivery
// Atlas marks undeliverable after its ~10 retries, plus rows orphaned by
// local-dev submits that never carried a webhook_url. Daily on Vercel Hobby.
// Reads each user's own Atlas key (BYOK); settles via the same idempotent
// lib the webhook uses, so racing anything is harmless.

export const maxDuration = 60;

const STALE_MS = 10 * 60 * 1000; // young rows are the webhook's job
const MAX_ROWS = 200;
const MAX_USERS = 20;

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const admin = createAdminClient();
    const cutoff = new Date(Date.now() - STALE_MS).toISOString();
    const { data: rows, error } = await admin
      .from("carousel_slides").select("*")
      .eq("status", "generating")
      .not("provider_job_id", "is", null)
      .lt("created_at", cutoff)
      .order("created_at", { ascending: true })
      .limit(MAX_ROWS);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const byUser = new Map<string, SettleSlide[]>();
    for (const s of rows ?? []) {
      const list = byUser.get(s.user_id) ?? [];
      list.push(s as SettleSlide);
      byUser.set(s.user_id, list);
    }

    let done = 0, failed = 0, inflight = 0, skippedNoKey = 0, users = 0;
    for (const [userId, slides] of [...byUser].slice(0, MAX_USERS)) {
      users++;
      const key = await getAtlasKeyForUser(admin, userId);
      if (!key) { skippedNoKey += slides.length; continue; }
      await Promise.all(slides.map(async (s) => {
        const pred = await getPrediction(key, s.provider_job_id as string);
        const outcome = await applyPredictionToSlide(admin, s, pred);
        if (outcome === "done") done++;
        else if (outcome === "failed") failed++;
        else inflight++;
      }));
    }
    return NextResponse.json({ slides: (rows ?? []).length, users, done, failed, inflight, skippedNoKey });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
