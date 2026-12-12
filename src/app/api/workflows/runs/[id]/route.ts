import type { NextRequest } from "next/server";
import { cancelRunRoute, getRunRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — one run (the handlers: ../../_lib/handlers.ts).
//   GET    → a live run first gets the tick's look (tickRuns for this run: stuck → woken), then its RunView
//            (types.ts: the steps, a batch's children, counts, cost, outputs, error) · 404
//   DELETE → cancel: { id, cancelled, sent, message (WORKFLOW_WORDS.cancelled), run } · 404 · 409 already finished

// SP-W5 1b (2026-12-12): no route config of its own, so this page read shares the project's default function, which the
// shell's reads keep warm (in the 30 s one it paid 1.3-1.7 s cold starts after a few quiet minutes). The default limit is
// 300 s; the GET's look at a live run has its 10 s budget (RUN_NUDGE_MS); the DELETE's cancel calls carry their own timeouts (scripts/warm-routes-golden.mts pins it).

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  return getRunRoute(req, ctx);
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  return cancelRunRoute(req, ctx);
}
