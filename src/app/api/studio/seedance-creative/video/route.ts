import type { NextRequest } from "next/server";
import { runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { SC_ENGINE } from "@/lib/studio/seedanceCreative";
import { scVideoDefinition } from "@/lib/seedanceCreative/model";
import { systemWorkflow } from "@/lib/workflows/system";

// ET2 (2026-12-13, docs/changes/2026-12-13-engine-inputs-et2.md — the owner: "seedance prompt is fully written with neon
// right so we just have to add stuff that neon needs to take into consideration and the style"): the Video Studio's
// Seedance creative Generate = ONE run of the system workflow "Seedance creative" (src/lib/seedanceCreative/model.ts
// scVideoDefinition, its recipe src/lib/recipes/seedanceCreative.ts seedanceCreativeVideo) through runSystemRoute:
// Gemini 4 Neon writes the prompt on the account's OpenRouter key, his checker checks it (one repair), then Seedance 2.5
// Reference-to-video on the account's Atlas key — a try of the strip. The clip never goes to Seedance.
//   POST { inputs: { request: <the Creative Engine request>, params: <Seedance's settings> }, id?, note?, characterId?, studio? }

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  return runSystemRoute(req, systemWorkflow(scVideoDefinition), SC_ENGINE);
}
