import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { markSent, readIds, userDisplayName } from "@/lib/jobNotesServer";

// The "sent" mark (2026-10-06, opus5-changes/2026-10-07-models/g-sent-notes — Daniel: "we can have like a 'what got
// sent' tag so we can track good generations always"): History's side panel "Mark sent" / "Unmark".
//   POST { ids: uuid[] (1–50), sent: boolean }
//     → { updated: ids[], skipped: ids[], unchanged: ids[], sent: { at, by: "user", name } | null }
//       updated = written; unchanged = already as asked (a row already sent keeps its first mark); skipped = not a
//       done row (only finished jobs can be sent), or not one of yours
// 401 not signed in · 400 a bad body · 500 the read / write failed.
// The writes (service role, so the WHERE is the whole guard — src/lib/jobNotesServer.ts markSent): per row, params with
// only `sent` set (by "user", the account's display name) or removed, where id = … and user_id = <the session's user>
// and status = 'completed'. user_id comes from the session cookie, never the body.

export async function POST(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const body: unknown = await req.json().catch(() => null);
    const b = body && typeof body === "object" ? (body as { ids?: unknown; sent?: unknown }) : {};
    const ids = readIds(b.ids);
    if (!ids) return NextResponse.json({ error: "ids must be 1–50 generation ids" }, { status: 400 });
    if (typeof b.sent !== "boolean") return NextResponse.json({ error: "sent must be true or false" }, { status: 400 });
    const admin = createAdminClient();
    // TM1 (2026-11-04): the mark is signed with the PERSON's name (user.actorId's profile), the row is the account's
    const name = b.sent ? await userDisplayName(admin, { id: user.actorId, email: user.email }) : "";
    const r = await markSent(admin, user.id, { ids, sent: b.sent, by: "user", name });
    return NextResponse.json({
      updated: r.updated,
      skipped: [...r.skipped.map((s) => s.id), ...r.missing],
      unchanged: r.unchanged,
      sent: r.mark,
    });
  } catch (err) {
    return failed(err);
  }
}
