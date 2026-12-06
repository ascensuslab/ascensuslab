import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { TrendingSourceError } from "@/lib/trending/errors";
import { voiceFailureOf } from "@/lib/voice/errors";
import { readSayBody } from "@/lib/voice/request";
import { requireVoiceUser } from "@/lib/voice/routeGate";
import { sayForCharacter, VoiceRequestError } from "@/lib/voice/sayServer";
import { voiceStore, voiceStoreMode } from "@/lib/voice/store";
import { R2_PUBLIC } from "@/lib/r2";
import { voiceFileKey } from "@/lib/voice/keys";
import { voicePublicUrl } from "@/lib/voice/herVoice";

// RV1a (2026-12-05, docs/VOICE.md): RealVoice — one of the account's characters says a line, made real.
//   POST { characterId, voiceId?, text, preset: "voice_note" | "video" | "dry", place?: "auto" | <place id>,
//          engine?: "auto" | "eleven_v3" | "eleven_v4", spoken?: boolean (true) }
//     → { id, url, publicUrl, spoken, place, placeAuto, engine, engineReason?, chars, seconds, created_at, warning? }
//   RV1c: publicUrl = the MP3's public https URL when the voice store is R2 (a provider can fetch it), null on the local store.
// Session auth + the RV gate (RV_PREVIEW_EMAILS; client accounts never): off it → 404 { error: "not_found" }.
// Paid (ElevenLabs + the Claude gateway): every refusal of the body is answered before any call. The route spawns
// ffmpeg (next.config.ts outputFileTracingIncludes "/api/voice").

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  const raw: unknown = await req.json().catch(() => null);
  const body = readSayBody(raw);
  if ("error" in body) return NextResponse.json({ error: body.error, code: "bad_request" }, { status: 400 });
  try {
    const out = await sayForCharacter({ admin: createAdminClient(), store: voiceStore(), ownerId: user.id, actorId: user.actorId, body });
    const mode = voiceStoreMode();
    return NextResponse.json({ ...out, publicUrl: voicePublicUrl(mode, mode === "r2" ? R2_PUBLIC() : "", voiceFileKey(user.id, out.id)) });
  } catch (err) {
    if (err instanceof VoiceRequestError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    if (err instanceof TrendingSourceError) return NextResponse.json({ error: err.message, code: "agency_voices" }, { status: err.status });
    const f = voiceFailureOf(err);
    if (f.code === "failed") console.error(`voice/say failed: ${err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300)}`);
    return NextResponse.json({ error: f.error, code: f.code }, { status: f.status });
  }
}
