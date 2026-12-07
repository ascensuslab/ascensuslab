import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { actorOf } from "@/lib/team";
import { TRASH_LIST_MAX, readTrashIds } from "@/lib/saved/trashModel";
import { TrashMissingError, dbTrash, listTrash, trashRows, trashedIds } from "@/lib/saved/trash";
import { trashFail } from "@/lib/saved/route";

// Saved · Trash (docs/SAVED.md "Trash"). Nothing is deleted: a row moved to Trash leaves the Feed (generations.trashed_at)
// and gets a POINTER in the owner's Trash folder; Restore (./restore) clears both. Session auth; service-role writes
// scoped to the owner (src/lib/saved/trash.ts).
//   GET  ?limit=            → { rows: [Feed columns + trashed_at], total, ready }   newest trashed first
//   GET  ?ids=1             → { ids: [the owner's trashed row ids], ready }   (History's "in Trash" chip)
//   POST { ids: [uuid] }    → { trashed, already, missing }   (an id not the owner's = missing)
// The migration missing: the GETs answer 200 with ready false (no failed request in the browser's console); the POST
// answers 503 { error, setup: true } (nothing written).

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const sp = req.nextUrl.searchParams;
  const n = Number(sp.get("limit"));
  const limit = Number.isInteger(n) && n >= 1 ? Math.min(n, TRASH_LIST_MAX) : TRASH_LIST_MAX;
  try {
    const db = dbTrash(createAdminClient());
    if (sp.get("ids") === "1") return NextResponse.json(await trashedIds(db, user.id));
    return NextResponse.json({ ...(await listTrash(db, user.id, limit)), ready: true });
  } catch (err) {
    if (err instanceof TrashMissingError) return NextResponse.json({ rows: [], total: 0, ready: false });
    return trashFail(err);
  }
}

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readTrashIds(await req.json().catch(() => null));
  if ("error" in b) return NextResponse.json({ error: b.error }, { status: 400 });
  try {
    // TW1: the person moving them is kept on their Trash pointer (the Trash page's "Deleted by")
    return NextResponse.json(await trashRows(dbTrash(createAdminClient()), user.id, b.ok, undefined, actorOf(user)));
  } catch (err) {
    return trashFail(err);
  }
}
