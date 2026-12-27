import type { NextRequest } from "next/server";
import { requireVoiceUser } from "@/lib/voice/routeGate";
import { voicePress } from "./_press";

// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Video Studio's Voice engine — one try = one run of
// the system workflow "Voice" (src/lib/voiceEngine/model.ts, its recipe src/lib/recipes/voiceEngine.ts) through
// runSystemRoute, like Cut-out · SAM 3 and Character swap. Behind the RealVoice gate (lib/voice/routeGate).
//   POST { inputs: { video, text?, characterId?, target?, similarity?, dubModel?, voiceId?, spoken?, place?, preset? }, id?, note?, studio? }
//        KS1: inputs { video, keepSound: true, lip?, characterId? } = no dub: the reel's own sound, the lips moved to it
//   POST { resume: <a failed or finished try's run id>, lip, id?, session?, dryRun? } (VE8, VE9): its lip-sync alone, on its own reel with
//        the dub it already has, as a new run; everything else is read from that run's rows

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  return voicePress(req, user.id, { requireUser: async () => user });
}
