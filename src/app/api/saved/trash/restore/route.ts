import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readTrashIds } from "@/lib/saved/trashModel";
import { dbTrash, restoreRows } from "@/lib/saved/trash";
import { trashFail } from "@/lib/saved/route";

// Saved · Trash › Restore (slice AR5, 2026-10-24 — docs/SAVED.md "Trash (AR5)"): the rows go back into the Feed
// (trashed_at cleared) and their pointers leave the Trash folder. The only verb Trash has — no empty, no delete.
//   POST { ids: [uuid] } → { restored, already, missing }   (already = not in Trash; missing = not the owner's)
// phase-bk not applied → 503 { error, setup: true }.

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readTrashIds(await req.json().catch(() => null));
  if ("error" in b) return NextResponse.json({ error: b.error }, { status: 400 });
  try {
    return NextResponse.json(await restoreRows(dbTrash(createAdminClient()), user.id, b.ok));
  } catch (err) {
    return trashFail(err);
  }
}
