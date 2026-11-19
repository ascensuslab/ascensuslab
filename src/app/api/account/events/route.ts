import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser, sessionAdmin } from "@/lib/apiRoute";
import { readEvents, readEventsQuery } from "@/lib/accountEvents";
import { readPeople } from "@/lib/teamStore";
import type { ActivityAnswer } from "@/lib/activityWords";

// The account's event log, read — Settings › Activity (docs/SETTINGS.md "Activity", docs/TEAM.md "Who did it").
//   GET ?before=<id>&limit=<1…100, default 50> → { events: [{ id, at, actor: { id, name } | null, source, action,
//       targetIds, status }] } — the ACCOUNT's rows, newest first; `before` = the last id shown (paging). EVERY person of
//       the account reads it (no role gate). Actor names come from teamStore.readPeople (removed seats too); an unnamed
//       id → name null ("someone"). The rows carry ids only, never a body, URL or name. The table missing → { events: [] }.
// Session auth; read with the service role (RLS on, no policies). A GET is never logged itself.

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const admin = sessionAdmin();
    const rows = await readEvents(admin, user.id, readEventsQuery(req.nextUrl.searchParams));
    const people = rows.some((r) => r.actor_id) ? await readPeople(admin, user.id) : {};
    const out: ActivityAnswer = {
      events: rows.map((r) => ({
        id: r.id,
        at: r.at,
        actor: r.actor_id ? { id: r.actor_id, name: people[r.actor_id] ?? null } : null,
        source: r.source,
        action: r.action,
        targetIds: r.target_ids,
        status: typeof r.status === "number" ? r.status : null,
      })),
    };
    return NextResponse.json(out, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}
