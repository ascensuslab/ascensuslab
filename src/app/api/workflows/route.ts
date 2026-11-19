import type { NextRequest } from "next/server";
import { listLibrary } from "@/app/api/workflows/_lib/handlers";

// Workflows — the library (the handlers: ./_lib/handlers.ts). Logged in; JSON; a refusal is { error }.
//   GET  ?nodes=1 → { builtins, workflows: [], presets, count, nodes? } — the built-ins as builtin:<slug> (read-only)

export async function GET(req: NextRequest) {
  return listLibrary(req);
}
