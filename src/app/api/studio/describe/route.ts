import type { NextRequest } from "next/server";
import { runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { requireActiveUser } from "@/lib/apiRoute";
import { definition } from "@/lib/describeGenerate/definition";
import { DESCRIBE_ENGINE } from "@/lib/studio/describeEngine";
import { systemWorkflow } from "@/lib/workflows/system";

// The Studio's Describe & generate (DG1, 2026-12-03): one press = one run of the system workflow "Describe & generate"
// per original (src/lib/describeGenerate/definition.ts, its recipe src/lib/recipes/describeGenerate.ts) through THE
// ORDER of the run route (handlers.ts runSystemRoute). Generate again is the same POST with what it reuses. Session auth.
//   POST { inputs, id?, note?, characterId?, dryRun?, studio?, stopAfter? } → { id, status, workflow, steps, counts, estimate, woken }

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  return runSystemRoute(req, systemWorkflow(definition), DESCRIBE_ENGINE, { requireUser: async () => user });
}
