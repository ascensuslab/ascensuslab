import type { NextRequest } from "next/server";
import { runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { SC_ENGINE } from "@/lib/studio/seedanceCreative";
import { scDefinition } from "@/lib/seedanceCreative/model";
import { systemWorkflow } from "@/lib/workflows/system";

// SC1 (2026-12-12, docs/changes/2026-12-12-seedance-creative-sc1.md): the Video Studio's Seedance creative — "Write the
// prompt" = one run of the system workflow "Seedance creative · prompt" (src/lib/seedanceCreative/model.ts, its recipe
// src/lib/recipes/seedanceCreative.ts) through runSystemRoute, on the account's own OpenRouter key. It writes no video:
// the Studio's Generate is a plain Seedance 2.5 Reference-to-video try with the prompt as left in the bar.
//   POST { inputs: { request: <the Creative Engine request> }, id?, note?, characterId?, studio? }

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  return runSystemRoute(req, systemWorkflow(scDefinition), SC_ENGINE);
}
