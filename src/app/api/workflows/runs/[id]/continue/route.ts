import type { NextRequest } from "next/server";
import { continueRunRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — continue a run paused by stopAfter ("see the prompts first"; docs/WORKFLOWS.md §4 EF, 2026-10-07; the
// handler: ../../../_lib/handlers.ts).
//   POST → continueRun (20 s here, its UI budget; a paid step that needs more starts from the minute tick)
//        → { id, status, started, run } · 404 · 409 not paused

// continueRun's 20 s advance (like POST /api/workflows/advance)
export const maxDuration = 30;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return continueRunRoute(req, ctx);
}
