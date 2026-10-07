import type { NextRequest } from "next/server";
import { importWorkflowRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — import a file made by Export (docs/WORKFLOWS.md §4 EF, 2026-10-07; the handler: ../_lib/handlers.ts).
//   POST the file — its JSON as the body, or a multipart form field `file` (≤ 400 KB)
//        → saved as a new workflow of the user's { id, ref, slug, name, version, imported } · 400 { error, errors }
//          (not JSON, not a Realstagram export, the definition's problems with their paths) · 413 too big

export async function POST(req: NextRequest) {
  return importWorkflowRoute(req);
}
