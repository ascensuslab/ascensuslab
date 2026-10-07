import type { NextRequest } from "next/server";
import { deletePresetRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — delete a preset (docs/WORKFLOWS.md §4 EF, 2026-10-07; the handler: ../../_lib/handlers.ts).
//   DELETE → { id, deleted } · 404 not one of yours

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return deletePresetRoute(req, ctx);
}
