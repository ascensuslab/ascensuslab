import type { NextRequest } from "next/server";
import { runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { requireActiveUser } from "@/lib/apiRoute";
import { definition } from "@/lib/characterSwap/videoDefinition";
import { CHARACTER_SWAP_VIDEO } from "@/lib/characterSwap/video";
import { systemWorkflow } from "@/lib/workflows/system";
import { NEON_VIDEO_OFF } from "@/lib/reels/definition";

// The Video Studio's Character swap (CSW4, 2026-12-01): one try = one run of the system workflow "Character swap · video"
// (src/lib/characterSwap/videoDefinition.ts, its recipe src/lib/recipes/characterSwapVideo.ts) through THE ORDER of the
// run route (handlers.ts runSystemRoute: values checked, estimate quoted on the user's keys, 428 when Atlas or OpenRouter
// has none, the run created and its task woken). "Stop at the swap to check" = stopAfter "cutout" (Make the video =
// POST /api/workflows/runs/<id>/continue); a changed step is the same POST with what it reuses as inputs. Session auth.
//   POST { inputs, id?, note?, characterId?, stopAfter?, dryRun?, studio? } → { id, status, workflow, steps, counts, estimate, woken }

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  // PR1: the engine is off (Neon watching the reel) — nothing is made
  if (NEON_VIDEO_OFF) return Response.json({ error: NEON_VIDEO_OFF }, { status: 409 });
  return runSystemRoute(req, systemWorkflow(definition), CHARACTER_SWAP_VIDEO, { requireUser: async () => user });
}
