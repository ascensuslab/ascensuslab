import type { NextRequest } from "next/server";
import { restoreWorkflowRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — show a hidden system workflow again (the system library, SL 2026-10-07 — Daniel: "Built-ins are templates
// … a system library of workflows; a user can delete them"; the handler: ../../_lib/handlers.ts). [id] =
// builtin:<slug> (URL-encoded or not).
//   POST → its marker row deleted → { ref, restored, name } (restored false: it was not hidden) · 404 anything else

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return restoreWorkflowRoute(req, ctx);
}
