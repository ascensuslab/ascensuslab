import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { advanceDueRuns } from "@/lib/workflows/tick";

// Workflows — the minute tick (docs/WORKFLOWS.md §4 EC, 2026-10-07). pg_cron's job `workflows-tick` (phase-ao) POSTs
// here every minute through pg_net with a bearer read from Vault (`workflows_tick_secret`); the same value is
// WORKFLOWS_TICK_SECRET on Vercel. No session: the middleware lets this one path through (like /api/cron), the bearer
// is checked here, timing-safe (as /api/cron/reconcile checks CRON_SECRET). Without the env value every call is 401.
// The work is advanceDueRuns (src/lib/workflows/tick.ts): the due runs, the oldest up to 120 s (a Wan analysis and a
// paid start both fit), the others an even share of what is left. maxDuration 300 (Fluid compute, like /api/video and
// the MCP route); the budget leaves the answer 10 s. pg_net gives up waiting after 150 s (phase-ao) — the function goes
// on; a minute later the next tick finds the runs this one still holds leased and skips them. Nothing due → the
// answer at once. Answers { runs, settled, started } (pg_net keeps it in net._http_response for a while).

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
    const out = await advanceDueRuns(createAdminClient(), { budgetMs: BUDGET_MS - (Date.now() - started), source: "tick" });
    if (out.runs) console.info(`workflows tick: ${out.runs} runs, ${out.settled} settled, ${out.started} started`);
    return NextResponse.json(out);
  } catch (e) {
    console.error("workflows tick failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "the tick failed" }, { status: 500 });
  }
}
