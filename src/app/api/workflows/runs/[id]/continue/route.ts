import type { NextRequest } from "next/server";
import { continueRunRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — continue a run paused by stopAfter ("see the prompts first"; the handler: ../../../_lib/handlers.ts).
//   POST → continueRun (the run's task woken) → { id, status, run } · 404 · 409 not paused / a run of the old engine

export const maxDuration = 30;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return continueRunRoute(req, ctx);
}
