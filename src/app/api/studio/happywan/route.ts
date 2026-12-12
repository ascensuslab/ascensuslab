import type { NextRequest } from "next/server";
import { runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { HW_ENGINE } from "@/lib/studio/happywanEngine";
import { hwDefinition } from "@/lib/happywan/model";
import { systemWorkflow } from "@/lib/workflows/system";

// HW1 (2026-12-12, docs/changes/2026-12-12-happywan-swap-hw1.md): the Video Studio's HappyWan swap — Generate = one run
// of the system workflow "HappyWan swap" (src/lib/happywan/model.ts, its recipe src/lib/recipes/happywan.ts) through
// runSystemRoute, on the account's own Atlas key: SAM 3's mask + one HappyWan Reference-to-video call (the clip, the
// points and the driver are free, on the worker). The video is a Studio try like any model's.
//   POST { inputs: { reel, face, angle?, expressions?, bust, body, outfit, outfitWords?, description?, samPrompt?,
//          resolution?, params? }, id?, note?, characterId?, studio? }

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  return runSystemRoute(req, systemWorkflow(hwDefinition), HW_ENGINE);
}
