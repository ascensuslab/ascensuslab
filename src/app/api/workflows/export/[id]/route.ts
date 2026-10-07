import type { NextRequest } from "next/server";
import { exportWorkflowRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — export (docs/WORKFLOWS.md §4 EF, 2026-10-07 — decided: "a workflow exports without values"; the handler:
// ../../_lib/handlers.ts). [id] = builtin:<slug>, an id or a slug.
//   GET → the file { schema: 1, app, exportedAt, definition } as a download: application/json,
//         Content-Disposition attachment; filename="<slug>.workflow.json" · 404

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return exportWorkflowRoute(req, ctx);
}
