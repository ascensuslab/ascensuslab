import type { NextRequest } from "next/server";
import { cancelRunRoute, getRunRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — one run (docs/WORKFLOWS.md §4 EF, 2026-10-07; the handlers: ../../_lib/handlers.ts).
//   GET    → a live run first gets a nudge on the server (advanceDueRuns for this run, ≤ 10 s), then its RunView
//            (types.ts: the steps, a batch's children, counts, cost, outputs, error) · 404
//   DELETE → cancel: { id, cancelled, sent, message (WORKFLOW_WORDS.cancelled), run } · 404 · 409 already finished

// the GET's 10 s nudge
export const maxDuration = 30;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  return getRunRoute(req, ctx);
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  return cancelRunRoute(req, ctx);
}
