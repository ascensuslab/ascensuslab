import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { reconcileUserGenerations } from "@/lib/generations";
import { advanceDueRuns } from "@/lib/workflows/tick";

// Server-side reconciliation sweep (the safety-net layer real job systems
// pair with webhooks). Vercel Cron runs it (vercel.json) — a Wan row whose
// Atlas webhook was lost self-heals with no client tab required (Atlas-only
// since the image pipeline's removal, 2026-09-26). All writes inside are
// idempotent transitions, so racing the webhook or a user's own reconcile is
// harmless.
// Time-boxed: each user's generations sweep gets an even share of the time
// left (reconcileUserGenerations' budget — a Bulk Wan batch in flight can
// take seconds per row), so the first users never starve the rest and 20
// users stay inside maxDuration. A budget only stops a sweep from STARTING
// rows; the headroom covers the row a sweep is in when its time runs out.
// Users that no longer fit wait for the next run.
// The describes sweep that ran beside each user's went with the Describe page
// (Daniel, 2026-10-06).
// Workflows (2026-10-07, docs/WORKFLOWS.md EC): after the sweep, every user's due
// runs advance (advanceDueRuns) until the same deadline — the net under the minute
// tick (pg_cron); a failure there never fails the sweep's answer.

export const maxDuration = 60;

const STALE_MS = 2 * 60 * 1000; // ignore rows younger than 2min (webhook's job)
const MAX_USERS = 20;
const HEADROOM_MS = 15_000; // a started row (an Atlas read waits up to 15 s) + the response
const MIN_USER_BUDGET_MS = 1_500; // the rows read + a row or two; less time left → wait for the next run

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
  const deadline = Date.now() + maxDuration * 1000 - HEADROOM_MS; // no new sweep starts after this
  if (!authorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - STALE_MS).toISOString();
  const { data: stale, error } = await admin
    .from("generations")
    .select("user_id")
    .in("status", ["pending", "processing"])
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const users = [...new Set((stale ?? []).map((r) => r.user_id as string))].slice(0, MAX_USERS);
  const results = [];
  let deferred = 0;
  for (const [i, uid] of users.entries()) {
    const left = deadline - Date.now();
    if (left < MIN_USER_BUDGET_MS) {
      deferred = users.length - i;
      break;
    }
    // an even share of what is left (never past the deadline: left ≥ the minimum here)
    const budgetMs = Math.max(MIN_USER_BUDGET_MS, Math.floor(left / (users.length - i)));
    const generations = await reconcileUserGenerations(admin, uid, { budgetMs }).catch((e) => ({
      error: e instanceof Error ? e.message : String(e),
    }));
    results.push({ user: uid, generations });
  }

  const wfBudget = deadline - Date.now();
  const workflows = wfBudget < MIN_USER_BUDGET_MS ? null : await advanceDueRuns(admin, { budgetMs: wfBudget, source: "cron" }).catch((e) => ({
    error: e instanceof Error ? e.message : String(e),
  }));

  return NextResponse.json({
    staleRows: stale?.length ?? 0,
    users: users.length,
    results,
    ...(deferred ? { deferred } : {}),
    ...(workflows ? { workflows } : {}),
  });
}
