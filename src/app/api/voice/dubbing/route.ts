import { NextResponse, type NextRequest } from "next/server";
import { failed } from "@/lib/apiRoute";
import { dubFailureOf, readDubBody } from "@/lib/dubbing/model";
import { dubView } from "@/lib/dubbing/view";
import { listDubs, startDub } from "@/lib/dubbing/server";
import { requireVoiceUser } from "@/lib/voice/routeGate";
import { voiceStore } from "@/lib/voice/store";

// DB1 → DB2 (2026-12-12, docs/changes/2026-12-12-dubbing.md): Dubbing — a video's speech in another language, in the
// speaker's own cloned voice (ElevenLabs Dubbing v2, paid by the agency's ElevenLabs plan).
//   GET  → { dubs: [DubView] }  the account's dubs, newest first (Dubbing v1 dubs of the history included)
//   POST { source: { kind: "upload", url, filename? }, target, sourceLang?, similarity?, start?, end?, durationSec?,
//          name? } → { dub: DubView }   (a "link" source is refused in words: v2 dubs an upload)
// Session auth + the RV gate (RV_PREVIEW_EMAILS, never a client account): off it → 404 { error: "not_found" }, as every
// /api/voice/* route. An upload is on our storage already (the presigned PUT): ElevenLabs reads it by its public URL —
// or, with From / To, a cut of it made here first (ffmpeg; hence maxDuration).

export const maxDuration = 300;

export async function GET() {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  try {
    const dubs = await listDubs(voiceStore(), user.id);
    return NextResponse.json({ dubs: dubs.map(dubView) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return failed(err);
  }
}

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  const body = readDubBody(await req.json().catch(() => null));
  if ("error" in body) return NextResponse.json({ error: body.error, code: "bad_request" }, { status: 400 });
  try {
    const dub = await startDub({ store: voiceStore(), ownerId: user.id, actorId: user.actorId, req: body });
    return NextResponse.json({ dub: dubView(dub) });
  } catch (err) {
    const f = dubFailureOf(err);
    if (f.code === "failed" || f.code === "elevenlabs_failed") console.error(`voice/dubbing start failed: ${err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300)}`);
    return NextResponse.json({ error: f.error, code: f.code }, { status: f.status });
  }
}
