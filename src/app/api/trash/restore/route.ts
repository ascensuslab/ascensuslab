import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readRestoreIds } from "@/lib/trash/model";
import { restoreTrash } from "@/lib/trash/store";

// Restore from the Trash (docs/TRASH.md). Session auth; the service role, scoped to the account.
//   POST { ids: [trash id | "g:<generation id>"] } → { restored, skipped, left, missing, kinds }
//   skipped = rows that could not come back yet (their parent not there); they are no longer lost: left = the rows kept in
//   the Trash for a later restore (0 = the Trash rows are gone; TR1b, 2026-12-05); missing = not the account's / gone

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readRestoreIds(await req.json().catch(() => null));
  if ("error" in b) return NextResponse.json({ error: b.error }, { status: 400 });
  try {
    return NextResponse.json(await restoreTrash(createAdminClient(), user.id, b.ok));
  } catch (err) {
    return failed(err);
  }
}
