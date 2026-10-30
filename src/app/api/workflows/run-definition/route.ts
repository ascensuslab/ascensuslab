import type { NextRequest } from "next/server";
import { runDefinitionRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — run an UNSAVED definition (PV1, 2026-10-30 — docs/MODELS.md "Providers (PV1)"; the handler:
// ../_lib/handlers.ts runDefinitionRoute): the Playground's Run is a one-step workflow (src/lib/workflows/oneStep.ts) run
// through THE ORDER of /api/workflows/[id]/run — no workflow id, no slug; params { source: "playground", model, provider }.
//   POST { definition, inputs?, id?, note?, characterId?, dryRun?, stamp?: { model, provider } }
//        → dryRun: { dryRun, workflow (ref null), inputs, order, steps, estimate, missing? } (nothing written)
//        → { id, status, workflow, steps, counts, estimate, advanced } — the run created and advanced ≤ 120 s (or handed to
//          the worker)
//        · 400 { error, errors? } (the definition, the values, the shape, a preset) · 404 the character · 409 that id was
//          already sent · 428 { error, code, missing } a provider's key missing — nothing written
// The segment is a reserved slug (types.ts RESERVED_SLUGS): no saved workflow can be named like it.

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  return runDefinitionRoute(req);
}
