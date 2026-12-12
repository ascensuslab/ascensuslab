import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireVoiceUser } from "@/lib/voice/routeGate";
import { readElCredits } from "@/lib/dubbing/subscription";

// VE4 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the agency's ElevenLabs credits for the Voice engine's
// bar and the Dubbing page — GET → { credits: { used, limit, resetUnix } | null }; `?fresh=1` re-reads now (after a run).
// Session auth + the RV gate (404 off it), like every /api/voice/* route. A failed read answers null, never an error.

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  const credits = await readElCredits({ fresh: req.nextUrl.searchParams.get("fresh") === "1" });
  return NextResponse.json({ credits }, { headers: { "Cache-Control": "private, no-store" } });
}
