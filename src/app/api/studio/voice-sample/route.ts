import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { BRAND } from "@/lib/brand";
import { isClientEmail } from "@/lib/trending/hubAuto";
import { TrendingSourceError } from "@/lib/trending/errors";
import { clientDomains } from "@/lib/voice/gate";
import { VoiceSampleError, copyVoiceSample } from "@/lib/studio/voiceSampleServer";

// AU1 (2026-12-12): her voice for a model's audio input in the Studio — POST { voiceId } → { url, label, voiceId }: the
// agency voice's sample on our storage (lib/studio/voiceSampleServer.ts; copied once, then reused). Nothing is spent.
// Session auth; client accounts never see agency voices (404, as the voices listing keeps them off).

export const maxDuration = 120;

/** the id as the listing gives it (matched against the listing, never used as a path: the key sanitizes it) */
const VOICE_ID_RE = /^[^\s\u0000-\u001f]{1,80}$/;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  if (isClientEmail(user.email, clientDomains(BRAND.clientEmailDomain))) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { voiceId?: unknown } | null;
  const voiceId = typeof body?.voiceId === "string" ? body.voiceId.trim() : "";
  if (!VOICE_ID_RE.test(voiceId)) return NextResponse.json({ error: "Send { voiceId: <an agency voice's id> }." }, { status: 400 });
  try {
    return NextResponse.json(await copyVoiceSample(user.id, voiceId), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof VoiceSampleError || err instanceof TrendingSourceError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("studio voice-sample:", err instanceof Error ? err.message : err);
    return failed(err);
  }
}
