import { NextResponse, type NextRequest } from "next/server";
import { failed } from "@/lib/apiRoute";
import { historyFor } from "@/lib/voice/history";
import { voiceIndexKey } from "@/lib/voice/keys";
import { requireVoiceUser } from "@/lib/voice/routeGate";
import { voiceFileUrl } from "@/lib/voice/sayServer";
import { voiceStore } from "@/lib/voice/store";

// RV1a (2026-12-05, docs/VOICE.md): the account's RealVoice lines, newest first.
//   GET ?characterId=<uuid> → { lines: [{ id, url, characterId, voiceId, text, spoken, preset, place, placeAuto, engine,
//                               chars, seconds, created_at, by }] }   (no characterId → every line of the account)
// Session auth + the RV gate (404 off it). The account's own document only (generations/<owner>/voice/index.json).

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  const characterId = (req.nextUrl.searchParams.get("characterId") ?? "").trim().toLowerCase() || null;
  try {
    const raw = await voiceStore().getJson<unknown>(voiceIndexKey(user.id), { strict: true });
    const lines = historyFor(raw, characterId).map((l) => ({ ...l, url: voiceFileUrl(l.id) }));
    return NextResponse.json({ lines }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return failed(err);
  }
}
