import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { NOTE_MAX } from "@/lib/jobNotes";
import { isUuid, setJobNote, userDisplayName } from "@/lib/jobNotesServer";

// A job's note — why it was made (2026-10-06, opus5-changes/2026-10-07-models/g-sent-notes; the designer's round 4
// "Job notes": the Why fold in History). The MCP's set_job_note is the same core.
//   POST { id: uuid, note: string ≤ 2,000 ("" clears) } → { id, note: string | null, noteBy: { by: "user", name, at } | null }
// 401 not signed in · 400 a bad body · 404 not one of yours · 409 the job is still running (its settle rewrites the
// row's params from the copy it read, so the note could be lost — the answer says so) · 500 the read / write failed.
// The write (service role; src/lib/jobNotesServer.ts setJobNote): params with only note / noteBy (and a model run's
// run.note) changed, where id = … and user_id = <the session's user> and status = <the status read>.

export async function POST(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const body: unknown = await req.json().catch(() => null);
    const b = body && typeof body === "object" ? (body as { id?: unknown; note?: unknown }) : {};
    if (!isUuid(b.id)) return NextResponse.json({ error: "id must be a generation id" }, { status: 400 });
    if (typeof b.note !== "string" || b.note.length > NOTE_MAX) {
      return NextResponse.json({ error: `note must be text of at most ${NOTE_MAX.toLocaleString("en-US")} characters ("" clears it)` }, { status: 400 });
    }
    const admin = createAdminClient();
    // TM1 (2026-11-04): the mark is signed with the PERSON's name (user.actorId's profile), the row is the account's
    const name = b.note.trim() ? await userDisplayName(admin, { id: user.actorId, email: user.email }) : "";
    const r = await setJobNote(admin, user.id, { id: b.id, note: b.note, by: "user", name });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json({ id: r.id, note: r.note, noteBy: r.noteBy });
  } catch (err) {
    return failed(err);
  }
}
