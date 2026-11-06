import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser, sessionAdmin } from "@/lib/apiRoute";
import { readEvents, readEventsQuery } from "@/lib/accountEvents";
import { readPeople } from "@/lib/teamStore";
import type { ActivityAnswer } from "@/lib/activityWords";

// The account's event log, read — Settings › Activity (WD1 part 7, 2026-11-06 — docs/SETTINGS.md "Activity (WD1)", docs/TEAM.md
// "Who did it"; supabase/phase-ce-account-events.sql). Daniel: "we just need a log on everything in the settings visible to all".
//   GET ?before=<id>&limit=<1…100, default 50> → { events: [{ id, at, actor: { id, name } | null, source, action, targetIds,
//       status }] } — the ACCOUNT's rows (user.id — the account acted for), newest first; `before` = the last id the page shows
//       (the next page). EVERY person of the account reads it — owner and member alike (no role gate). The actor's name is the
//       account's people's (teamStore.readPeople — account_members' display names, removed seats too, the account's own self
//       row's for the owner); an id nobody names → { id, name: null } (the box reads "someone"); no actor → null. Never a body,
//       a URL or a name stored — the rows carry ids only (src/lib/accountEvents.ts). The table missing → { events: [] }.
// Session auth (requireActiveUser — 401 / 403 / 503 as every route); read with the service role (RLS on, no policies). A GET:
// never noted in the log itself.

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
