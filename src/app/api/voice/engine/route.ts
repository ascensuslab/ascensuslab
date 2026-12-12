// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Video Studio's Voice engine — GET the account's
// tries, POST one (its voice step starts now: a dub, or her line). Behind the RealVoice gate (lib/voice/routeGate).
import { NextResponse, type NextRequest } from "next/server";
import { isOwnStorageUrl } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/server";
import { requireVoiceUser } from "@/lib/voice/routeGate";
import { characterNames } from "@/lib/voice/sayServer";
import { voiceStore } from "@/lib/voice/store";
import { readVoiceBody } from "@/lib/voiceEngine/model";
import { createTry, listTries } from "@/lib/voiceEngine/server";
import { voiceEngineFailure } from "./_failure";

export const maxDuration = 300;

export async function GET() {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  try {
    return NextResponse.json({ tries: await listTries(voiceStore(), user.id) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return voiceEngineFailure(err, "read");
  }
}

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  const body = readVoiceBody(await req.json().catch(() => null), isOwnStorageUrl);
  if ("error" in body) return NextResponse.json({ error: body.error, code: "bad_request" }, { status: 400 });
  const admin = createAdminClient();
  try {
    const her = body.characterId ? await characterNames(admin, user.id, body.characterId) : null;
    if (body.characterId && !her) return NextResponse.json({ error: "Character not found.", code: "not_found" }, { status: 404 });
    const t = await createTry({ store: voiceStore(), admin, ownerId: user.id, actorId: user.actorId, body, herName: her?.name || "video" });
    return NextResponse.json({ try: t });
  } catch (err) {
    return voiceEngineFailure(err, body.video && !body.text ? "dub" : "line");
  }
}
