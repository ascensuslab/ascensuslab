import type { NextRequest } from "next/server";
import { runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { requireActiveUser } from "@/lib/apiRoute";
import { SAM_CUTOUT_MODEL, samCutoutDefinition } from "@/lib/studio/samCutout";
import { systemWorkflow } from "@/lib/workflows/system";

// The Studio's Cut-out tool with SAM 3 (12-02): one try = one run of the system workflow "Cut-out · SAM 3"
// (src/lib/studio/samCutout.ts, its recipe src/lib/recipes/samCutout.ts) through runSystemRoute. Session auth.
//   POST { inputs: { image, samPrompt? }, id?, note?, studio? } → { id, status, … }

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  return runSystemRoute(req, systemWorkflow(samCutoutDefinition), SAM_CUTOUT_MODEL, { requireUser: async () => user });
}
