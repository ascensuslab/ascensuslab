import type { NextRequest } from "next/server";
import { listPresetsRoute, savePresetRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — presets: a workflow + saved values (docs/WORKFLOWS.md §4 EF, 2026-10-07; the handlers: ../_lib/handlers.ts).
//   GET  ?workflow=<builtin:slug | id> → { presets: [{ id, name, workflow, workflowId, workflowSlug, values, characterId,
//        createdAt, updatedAt }], count }
//   POST { workflow, name, values, characterId?, id? } → { preset } — the values checked against the workflow's inputs
//        (presetValuesFor; only the keys given are kept) · 400 { error, errors? } · 404 the workflow / character / preset

export async function GET(req: NextRequest) {
  return listPresetsRoute(req);
}

export async function POST(req: NextRequest) {
  return savePresetRoute(req);
}
