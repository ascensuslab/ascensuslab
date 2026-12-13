import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { SessionRefusal, clearSession, createSession, deleteSession, listSessions, readStudioScope, removeFromSession, renameSession } from "@/lib/studio/sessions";

// The Studio's sessions (SS1; src/lib/studio/sessions.ts): a grouping of the tries, nothing more. Session auth; the
// account's own (team mode: the data owner's); service-role writes scoped to it. Never cached.
//   GET ?studio=image|video          → { sessions: [{ id, name, studio, earlier, at, by? }] } (oldest first; made: the first one)
//   POST { studio, name?, id? }      → { session }  (a new one; name left out = the lowest free "<person> session N" (SN1),
//                                    "Session N" when the person has no name; id = the page's;
//                                    SM1: `by` = the signed-in person)
//   PATCH { id, name }               → { session } | 404
//   PATCH { id, clear: true }        → { session } | 404  (every try so far leaves the session, whatever its state; runs untouched)
//   PATCH { id, remove: [key…], mergedIds? } → { session } | 404 | 400  (SR2: those tries leave the session — a try's id or
//                                    `<run>#<take>`, 1–500 of them; organisation only, runs untouched)
//   DELETE ?id=<uuid>                → { id, deleted: true } | 404 | 403 (the grouping only: no run or picture is touched;
//                                    SM1: a manager deletes only the sessions they made — the role as the request sees it,
//                                    so "View as a manager" is refused the same way)

const NO_STORE = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });
const NO_SESSION = "No such session — it may have been deleted.";

export async function GET(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const raw = req.nextUrl.searchParams.get("studio");
    const studio = raw === null ? "all" : readStudioScope(raw);
    if (!studio) return bad('Say which Studio: ?studio=all, ?studio=image, or ?studio=video.');
    return NextResponse.json({ sessions: await listSessions(createAdminClient(), user.id, studio) }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const body = (await req.json().catch(() => null)) as { studio?: unknown; name?: unknown; id?: unknown } | null;
    const studio = readStudioScope(body?.studio);
    if (!studio) return bad('Send { studio: "all" | "image" | "video", name? }.');
    return NextResponse.json({ session: await createSession(createAdminClient(), user.id, user.actorId, studio, body?.name, body?.id, user.actorName) }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof SessionRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const body = (await req.json().catch(() => null)) as { id?: unknown; name?: unknown; clear?: unknown; remove?: unknown; mergedIds?: unknown } | null;
    const session =
      body?.remove !== undefined
        ? await removeFromSession(createAdminClient(), user.id, body.id, body.remove, body.mergedIds)
        : body?.clear === true
          ? await clearSession(createAdminClient(), user.id, body.id, body.mergedIds)
          : await renameSession(createAdminClient(), user.id, body?.id, body?.name);
    if (!session) return bad(NO_SESSION, 404);
    return NextResponse.json({ session }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof SessionRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const id = (req.nextUrl.searchParams.get("id") ?? "").trim();
    const mergedRaw = (req.nextUrl.searchParams.get("merged") ?? "").trim();
    const mergedIds = mergedRaw ? mergedRaw.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
    if (!(await deleteSession(createAdminClient(), user.id, { id: user.actorId, role: user.role }, id, mergedIds))) return bad(NO_SESSION, 404);
    return NextResponse.json({ id: id.toLowerCase(), deleted: true }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof SessionRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}
