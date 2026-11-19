import type { NextRequest } from "next/server";
import { runWorkflowRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — run one: run_workflow's order without the claim and the guard
// (../../_lib/handlers.ts runWorkflowRoute), params.source "studio", the user's own key for the paid steps.
//   POST { inputs?, items?, concurrency?, presetId?, characterId?, note?, stopAfter?, dryRun?, id? }
//        → dryRun: { dryRun, workflow, inputs, items?, order, steps, estimate } (nothing written)
//        → { id, status, workflow, steps, counts, children?, estimate, woken } — the run created, its task woken
//        · 400 { error, errors? } (the values, the shape, a workflow that no longer validates, one no recipe runs) ·
//          404 the workflow / preset / character · 409 that id was already sent · 503 the worker not configured
// next.config traces ffmpeg + sharp for /api/workflows/** (a step may measure a clip).

// the reads, the validation and the estimate (a quote may ask the provider) before the answer
export const maxDuration = 300;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return runWorkflowRoute(req, ctx);
}
