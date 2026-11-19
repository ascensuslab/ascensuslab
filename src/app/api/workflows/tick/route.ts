import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { tickRuns } from "@/lib/workflows/tick";

// Workflows — the minute tick. pg_cron's job `workflows-tick` POSTs here every minute through pg_net with a bearer read
// from Vault (`workflows_tick_secret`); the same value is WORKFLOWS_TICK_SECRET on Vercel. No session: the middleware
// lets this one path through (like /api/cron), the bearer is checked here, timing-safe (as /api/cron/reconcile checks
// CRON_SECRET). Without the env value every call is 401. The work is tickRuns (src/lib/workflows/tick.ts): the trending
// copy jobs, the old engine's live runs ended, the stuck runs' tasks woken. It starts no step. Answers
// { runs, woken, ended } (pg_net keeps it in net._http_response for a while).

export const maxDuration = 300;
const BUDGET_MS = (maxDuration - 10) * 1000;

function authorized(req: NextRequest): boolean {
  const secret = process.env.WORKFLOWS_TICK_SECRET;
  if (!secret) return false;
  const a = Buffer.from(req.headers.get("authorization") ?? "");
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const started = Date.now();
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const out = await tickRuns(createAdminClient(), { budgetMs: BUDGET_MS - (Date.now() - started) });
    if (out.runs) console.info(`workflows tick: ${out.runs} runs, ${out.woken} woken, ${out.ended} ended`);
    return NextResponse.json(out);
  } catch (e) {
    console.error("workflows tick failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "the tick failed" }, { status: 500 });
  }
}
