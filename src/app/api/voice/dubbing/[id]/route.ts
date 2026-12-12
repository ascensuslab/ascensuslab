import { NextResponse, type NextRequest } from "next/server";
import { dubFailureOf, isDubId } from "@/lib/dubbing/model";
import { dubView } from "@/lib/dubbing/view";
import { DubNotFound, refreshDub, removeDub } from "@/lib/dubbing/server";
import { notFound, requireVoiceUser } from "@/lib/voice/routeGate";
import { voiceStore } from "@/lib/voice/store";

// DB1 (2026-12-12, docs/changes/2026-12-12-dubbing.md): one of the account's dubs.
//   GET    → { dub: DubView }  brought up to date (ElevenLabs' status; once dubbed, the dubbed track is laid on the
//            source and the file put in our store — that call may take a while on a long one, hence maxDuration)
//   DELETE → { ok: true }      deleted at ElevenLabs and from the list
// Session auth + the RV gate (404 off it). Only an id in the SESSION account's own list is answered (else 404).

export const maxDuration = 300;

const gone = () => NextResponse.json({ error: "That dub isn't in your list any more.", code: "not_found" }, { status: 404 });

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  const { id } = await ctx.params;
  if (!isDubId(id)) return notFound();
  try {
    const dub = await refreshDub({ store: voiceStore(), ownerId: user.id, id });
    return NextResponse.json({ dub: dubView(dub) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    if (err instanceof DubNotFound) return gone();
    const f = dubFailureOf(err);
    if (f.code === "failed" || f.code === "elevenlabs_failed") console.error(`voice/dubbing refresh failed: ${err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300)}`);
    return NextResponse.json({ error: f.error, code: f.code }, { status: f.status });
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  const { id } = await ctx.params;
  if (!isDubId(id)) return notFound();
  try {
    await removeDub({ store: voiceStore(), ownerId: user.id, id });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof DubNotFound) return gone();
    const f = dubFailureOf(err);
    return NextResponse.json({ error: f.error, code: f.code }, { status: f.status });
  }
}
