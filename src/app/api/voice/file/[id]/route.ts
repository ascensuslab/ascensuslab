import { NextResponse, type NextRequest } from "next/server";
import { failed } from "@/lib/apiRoute";
import { R2_PUBLIC } from "@/lib/r2";
import { isVoiceId, voiceFileKey } from "@/lib/voice/keys";
import { notFound, requireVoiceUser } from "@/lib/voice/routeGate";
import { voiceStore, voiceStoreMode } from "@/lib/voice/store";

// RV1a (2026-12-05, docs/VOICE.md): one of the account's RealVoice lines, as an MP3.
//   GET /api/voice/file/<id> → audio/mpeg (local store: streamed from the disk; R2: a 302 to its public file)
// Session auth + the RV gate (404 off it). The key is built from the SESSION's account (generations/<owner>/voice/<id>.mp3),
// so another account's line is never reachable: it simply isn't there (404).

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  const { id } = await ctx.params;
  if (!isVoiceId(id)) return notFound();
  const key = voiceFileKey(user.id, id);
  try {
    if (voiceStoreMode() === "r2") return NextResponse.redirect(`${R2_PUBLIC()}/${key}`, 302);
    const bytes = await voiceStore().getBytes(key);
    if (!bytes) return notFound();
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `inline; filename="${id}.mp3"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    return failed(err);
  }
}
