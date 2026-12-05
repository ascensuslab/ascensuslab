import { NextResponse } from "next/server";
import { loadAmbience } from "@/lib/voice-engine/effects/mixer";
import { voicePlaces } from "@/lib/voice/places";
import { requireVoiceUser } from "@/lib/voice/routeGate";
import { voiceStore } from "@/lib/voice/store";

// RV1a (2026-12-05, docs/VOICE.md): the places a line can happen in, for the UI's Place menu.
//   GET → { places: [{ id, label, group, kind, auto, ready }] }  (the 50 askable places of the 51-entry catalogue;
//          `ready` = its takes are imported — npm run voice:import-ambience)
// Session auth + the RV gate (404 off it).

export async function GET() {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  const manifest = await loadAmbience(voiceStore()); // a read failure → {} (every place "not ready"), never a 500
  return NextResponse.json({ places: voicePlaces(manifest) }, { headers: { "Cache-Control": "private, max-age=60" } });
}
