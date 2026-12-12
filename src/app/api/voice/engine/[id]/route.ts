// VE1 (2026-12-12): one Voice engine try — GET brings it up to date (the dub, its audio, the lip-sync takes), PATCH acts
// on it ({ action: "claim" } the automatic lip-sync · { action: "lip", model, runId? } a lip-sync take · { action:
// "voice", target?, voiceId? } the voice step again), DELETE takes it out of the list (its files stay).
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { notFound, requireVoiceUser } from "@/lib/voice/routeGate";
import { characterNames } from "@/lib/voice/sayServer";
import { voiceStore } from "@/lib/voice/store";
import { isDubLanguage } from "@/lib/dubbing/languages";
import { isLipModel, isTryId } from "@/lib/voiceEngine/model";
import { addLip, claimAuto, redoVoice, refreshTry, removeTry } from "@/lib/voiceEngine/server";
import { voiceEngineFailure } from "../_failure";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function gate(ctx: Ctx) {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return { user: null, id: null, refusal };
  const { id } = await ctx.params;
  if (!isTryId(id)) return { user: null, id: null, refusal: notFound() };
  return { user, id, refusal: null };
}
const deps = (user: { id: string; actorId: string }) => ({ store: voiceStore(), admin: createAdminClient(), ownerId: user.id, actorId: user.actorId });

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { user, id, refusal } = await gate(ctx);
  if (!user) return refusal;
  try {
    return NextResponse.json({ try: await refreshTry({ ...deps(user), id }) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return voiceEngineFailure(err, "read");
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, id, refusal } = await gate(ctx);
  if (!user) return refusal;
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const d = deps(user);
  if (b.action === "claim") {
    try {
      const r = await claimAuto({ ...d, id });
      return NextResponse.json({ claimed: r.claimed, try: r.t });
    } catch (err) {
      return voiceEngineFailure(err, "read");
    }
  }
  if (b.action === "lip") {
    if (!isLipModel(b.model)) return NextResponse.json({ error: "Pick the lip-sync model.", code: "bad_request" }, { status: 400 });
    const runId = typeof b.runId === "string" && UUID_RE.test(b.runId) ? b.runId : null;
    try {
      return NextResponse.json({ try: await addLip({ ...d, id, model: b.model, runId }) });
    } catch (err) {
      return voiceEngineFailure(err, "lip");
    }
  }
  if (b.action === "voice") {
    const ask: { target?: string; voiceId?: string } = {};
    if (isDubLanguage(b.target)) ask.target = b.target;
    if (typeof b.voiceId === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(b.voiceId)) ask.voiceId = b.voiceId;
    let step: "dub" | "line" = "line";
    try {
      const cur = await refreshTry({ ...d, id });
      if (cur.mode === "dub") step = "dub";
      const her = cur.characterId ? await characterNames(d.admin, user.id, cur.characterId) : null;
      return NextResponse.json({ try: await redoVoice({ ...d, id, ask, herName: her?.name || "video" }) });
    } catch (err) {
      return voiceEngineFailure(err, step);
    }
  }
  return NextResponse.json({ error: "Unknown action.", code: "bad_request" }, { status: 400 });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { user, id, refusal } = await gate(ctx);
  if (!user) return refusal;
  try {
    await removeTry({ ...deps(user), id });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return voiceEngineFailure(err, "read");
  }
}
