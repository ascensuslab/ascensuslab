import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { blueprintOf } from "@/lib/blueprintMode/spec";
import { listBatches, settingsOf, stepUsdOf } from "@/lib/blueprintMode/server";
import { reelWorkflow } from "@/lib/reels/workflow";
import { startBatchRoute } from "@/app/api/workflows/_lib/handlers";

// Blueprint mode's batches (Create · Studio slice 4; src/lib/blueprintMode). Session auth; the account's own.
//   GET ?blueprint=reel[&resolution=480p] → { batches: BatchSummary[] (newest first, ≤ 30), stepUsd } — stepUsd = what
//        each step costs for one reel with these settings (≈, the price list): the page's prices before a batch exists
//   POST { blueprint, characterId, reels: [{ url, label? }], settings?, id?, dryRun? } → the run route's answer (the
//        batch run: a child per reel, each pausing after the first check) · 400 · 404 · 428 a key missing

const NO_STORE = { "Cache-Control": "no-store" };

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const spec = blueprintOf(req.nextUrl.searchParams.get("blueprint"));
    if (!spec) return NextResponse.json({ error: "No such blueprint." }, { status: 404, headers: NO_STORE });
    const settings = settingsOf(spec, Object.fromEntries(req.nextUrl.searchParams.entries()));
    const stepUsd = stepUsdOf(reelWorkflow().definition, { resolution: settings.resolution, takes: 1 }, spec.reelInput);
    return NextResponse.json({ batches: await listBatches(createAdminClient(), user.id, spec), stepUsd }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}

export async function POST(req: NextRequest) {
  return startBatchRoute(req);
}
