import type { NextRequest } from "next/server";
import { runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { requireVoiceUser } from "@/lib/voice/routeGate";
import { VOICE_ENGINE } from "@/lib/studio/voiceEngine";
import { voiceDefinition } from "@/lib/voiceEngine/model";
import { systemWorkflow } from "@/lib/workflows/system";

// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Video Studio's Voice engine — one try = one run of
// the system workflow "Voice" (src/lib/voiceEngine/model.ts, its recipe src/lib/recipes/voiceEngine.ts) through
// runSystemRoute, like Cut-out · SAM 3 and Character swap. Behind the RealVoice gate (lib/voice/routeGate).
//   POST { inputs: { video, text?, characterId?, target?, voiceId?, spoken?, place?, preset?, veed? }, id?, note?, studio? }

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  return runSystemRoute(req, systemWorkflow(voiceDefinition), VOICE_ENGINE, { requireUser: async () => user });
}
