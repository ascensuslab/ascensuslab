import type { NextRequest } from "next/server";
import { validateWorkflowRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — validate an UNSAVED definition (docs/WORKFLOWS.md §4 EF, 2026-10-08; the handler: ../_lib/handlers.ts).
//   POST { definition } → 200 { ok, problems: [{ path, message }], notes, order? } — nothing is saved (the editor's Validate)
//        · 400 { error } when the body is not { definition }

export async function POST(req: NextRequest) {
  return validateWorkflowRoute(req);
}
