import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { tickRuns } from "@/lib/workflows/tick";
import { CLEAN_CATCHUP_AGE_MS } from "@/lib/wardrobeCleanBatch";
import { saveDueCleanRuns } from "@/lib/wardrobeCleanBatchServer";
import { fileDueRawSorts } from "@/lib/rawSortServer";

// Workflows — the minute tick. pg_cron's job `workflows-tick` POSTs here every minute through pg_net with a bearer read
// from Vault (`workflows_tick_secret`); the same value is WORKFLOWS_TICK_SECRET on Vercel. No session: the middleware
// lets this one path through (like /api/cron), the bearer is checked here, timing-safe (as /api/cron/reconcile checks
// CRON_SECRET). Without the env value every call is 401. The work is tickRuns (src/lib/workflows/tick.ts): the trending
// copy jobs, the old engine's live runs ended, the stuck runs' tasks woken. It starts no step. Answers
// { runs, woken, ended } (pg_net keeps it in net._http_response for a while).
// RD2a (2026-12-07): then the Library's « Clean outfits » catch-up — every finished clean try not saved to the Library yet
// (finished ≥ 60 s ago, fewer than 5 save tries) saved now (src/lib/wardrobeCleanBatchServer.ts saveDueCleanRuns; never
// throws, within what is left of the budget), answered as `cleaned` when it looked at any.
// RS1 (2026-12-08): then the Raw sort's filing — every finished Raw sort run not filed yet: its answer stored on the
// picture (labels.sort), a « product » moved from Raw to Clean (src/lib/rawSortServer.ts fileDueRawSorts; never throws),
// answered as `sorted` when it looked at any.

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
    const admin = createAdminClient();
    const out = await tickRuns(admin, { budgetMs: BUDGET_MS - (Date.now() - started) });
    if (out.runs) console.info(`workflows tick: ${out.runs} runs, ${out.woken} woken, ${out.ended} ended`);
    const cleaned = await saveDueCleanRuns(admin, { minAgeMs: CLEAN_CATCHUP_AGE_MS, budgetMs: Math.max(0, BUDGET_MS - (Date.now() - started) - 30_000) });
    if (cleaned.looked) console.info(`workflows tick: clean outfits ${cleaned.saved} saved, ${cleaned.failed} failed of ${cleaned.looked}`);
    const sorted = await fileDueRawSorts(admin, { budgetMs: Math.max(0, BUDGET_MS - (Date.now() - started) - 20_000) });
    if (sorted.looked) console.info(`workflows tick: raw sort ${sorted.filed} filed (${sorted.products} to Clean), ${sorted.failed} failed of ${sorted.looked}`);
    return NextResponse.json({ ...out, ...(cleaned.looked ? { cleaned } : {}), ...(sorted.looked ? { sorted } : {}) });
  } catch (e) {
    console.error("workflows tick failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "the tick failed" }, { status: 500 });
  }
}
