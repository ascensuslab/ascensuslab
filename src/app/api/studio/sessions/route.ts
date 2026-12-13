import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { SessionRefusal, adoptTry, clearSession, createSession, deleteSession, listSessions, readStudioScope, removeFromSession, renameSession, runningInSession } from "@/lib/studio/sessions";

// The Studio's sessions (SS1; src/lib/studio/sessions.ts): a grouping of the tries, nothing more. Session auth; the
// account's own (team mode: the data owner's); service-role writes scoped to it. Never cached.
//   GET ?studio=image|video          → { sessions: [{ id, name, studio, earlier, at, by? }] } (oldest first; made: the first one)
//   GET ?busy=<uuid>[&merged=<ids>]  → { id, running } | 404  (BS1: its tries still queued or running — the ⋯ menu's Delete)
//   POST { studio, name?, id? }      → { session }  (a new one; name left out = the lowest free "<person> session N" (SN1),
//                                    "Session N" when the person has no name; id = the page's;
//                                    SM1: `by` = the signed-in person)
//   PATCH { id, name }               → { session } | 404
//   PATCH { id, clear: true }        → { session } | 404  (every try so far leaves the session, whatever its state; runs untouched)
//   PATCH { id, remove: [key…], mergedIds? } → { session } | 404 | 400  (SR2: those tries leave the session — a try's id or
//                                    `<run>#<take>`, 1–500 of them; organisation only, runs untouched)
//   PATCH { id, adopt: <run id> }    → { session } | 404 | 409  (BS1: a try whose session is gone joins this one — its
//                                    stamp moved; 409 = a session holds it, or it is still running)
//   DELETE ?id=<uuid>                → { id, deleted: true } | 404 | 403 (the grouping only: no run or picture is touched;
//                                    SM1: a manager deletes only the sessions they made — the role as the request sees it,
//                                    so "View as a manager" is refused the same way; BS1: 409 while a try in it is still
//                                    queued or running, whoever asks)

const NO_STORE = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });
const NO_SESSION = "No such session — it may have been deleted.";
const mergedOf = (req: NextRequest): string[] | undefined => {
  const raw = (req.nextUrl.searchParams.get("merged") ?? "").trim();
  return raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
};

export async function GET(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const busy = req.nextUrl.searchParams.get("busy");
    if (busy !== null) {
      const running = await runningInSession(createAdminClient(), user.id, busy.trim(), mergedOf(req));
      if (running === null) return bad(NO_SESSION, 404);
      return NextResponse.json({ id: busy.trim().toLowerCase(), running }, { headers: NO_STORE });
    }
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
    const body = (await req.json().catch(() => null)) as { id?: unknown; name?: unknown; clear?: unknown; remove?: unknown; mergedIds?: unknown; adopt?: unknown } | null;
    const session =
      body?.adopt !== undefined
        ? await adoptTry(createAdminClient(), user.id, body.id, body.adopt)
        : body?.remove !== undefined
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
    if (!(await deleteSession(createAdminClient(), user.id, { id: user.actorId, role: user.role }, id, mergedOf(req)))) return bad(NO_SESSION, 404);
    return NextResponse.json({ id: id.toLowerCase(), deleted: true }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof SessionRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}
