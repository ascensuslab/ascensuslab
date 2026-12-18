import { NextResponse } from "next/server";
import { failed, requireActiveUser, sessionAdmin } from "@/lib/apiRoute";
import { EXPORT_COPY } from "@/lib/activityExport";
import { accountPeopleOf, peopleListOf } from "@/lib/activityExportServer";

// Settings › Activity's People list (SR3 — docs/SETTINGS.md "Activity export"): GET → { people: [{ id, name }] } — the
// account's people as the app names them (teamStore.readPeople, removed seats too; a team's own self row left out; a
// personal account: the person). OWNERS only (the account's own owner, an owner seat): a manager → 403 in words. The
// files themselves: ./events and ./runs. Session auth; read with the service role. A GET is never logged.

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  if (user.role !== "owner") return NextResponse.json({ error: EXPORT_COPY.ownersOnly }, { status: 403, headers: { "Cache-Control": "no-store" } });
  try {
    const people = peopleListOf(await accountPeopleOf(sessionAdmin(), user), user.id);
    return NextResponse.json({ people }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return failed(err);
  }
}
