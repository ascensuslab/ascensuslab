import type { NextRequest } from "next/server";
import { getWorkflowRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — one workflow (the handlers: ../_lib/handlers.ts). [id] = builtin:<slug> (URL-encoded or not), a saved
// workflow's id, or its slug.
//   GET → { ref, id, slug, name, version, readOnly, definition, steps, order, estimate, problems } (a system one: + note) · 404

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  return getWorkflowRoute(req, ctx);
}
