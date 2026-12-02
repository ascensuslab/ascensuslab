import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readLiveState } from "@/lib/studio/live";
import { claudeLink, dropWrite, putLive, readWrite } from "@/lib/studio/liveStore";
import { readStudioKind } from "@/lib/studio/sessions";

// The Studio as Claude sees it (MC1; lib/studio/live.ts + liveStore.ts). Session auth; the account's rows, the signed-in
// person's own Studio (values.actor). Never cached.
//   PUT { studio, model | custom, settings, characterId, pics, leftOut, prompt, template, tries } → { ok: true }
//   GET ?studio=image|video[&claude=1] → { write: { id, prompt, at } | null, claude?: { connected, hasToken, lastUsedAt } }
//   DELETE ?studio=image|video&id=<write id> → { ok: true } (the page put Claude's prompt in its box)

const NO_STORE = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function PUT(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const r = readLiveState(await req.json().catch(() => null), Date.now());
    if (!r.ok) return bad(r.error);
    await putLive(createAdminClient(), user.id, user.actorId, r.state);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}

export async function GET(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const studio = readStudioKind(req.nextUrl.searchParams.get("studio"));
    if (!studio) return bad("Say which Studio: ?studio=image or ?studio=video.");
    const admin = createAdminClient();
    const [write, claude] = await Promise.all([
      readWrite(admin, user.id, user.actorId, studio),
      req.nextUrl.searchParams.get("claude") === "1" ? claudeLink(admin, user.actorId) : Promise.resolve(undefined),
    ]);
    return NextResponse.json({ write, ...(claude ? { claude } : {}) }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const studio = readStudioKind(req.nextUrl.searchParams.get("studio"));
    const id = (req.nextUrl.searchParams.get("id") ?? "").trim();
    if (!studio || !/^[0-9a-f-]{36}$/i.test(id)) return bad("Send ?studio=image|video&id=<the write's id>.");
    await dropWrite(createAdminClient(), user.id, user.actorId, studio, id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}
