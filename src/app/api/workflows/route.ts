import type { NextRequest } from "next/server";
import { listLibrary, saveNewWorkflow } from "@/app/api/workflows/_lib/handlers";

// Workflows — the library and a new definition (docs/WORKFLOWS.md §4 EF, 2026-10-07; the handlers and their order of
// checks: ./_lib/handlers.ts). Logged in; JSON; a refusal is { error, errors? }.
//   GET  ?nodes=1 → { builtins, workflows, presets, count, nodes? } — the built-ins as builtin:<slug> (read-only)
//   POST { definition } → { id, ref, slug, name, version, saved } · 400 { error, errors: [{ path, message }] } · 409 a
//        slug the user already has

export async function GET(req: NextRequest) {
  return listLibrary(req);
}

export async function POST(req: NextRequest) {
  return saveNewWorkflow(req);
}
