import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { TRASH_LIST_MAX, readTrashIds } from "@/lib/saved/trashModel";
import { TrashMissingError, dbTrash, listTrash, trashRows, trashedIds } from "@/lib/saved/trash";
import { trashFail } from "@/lib/saved/route";

// Saved · Trash (slice AR5, 2026-10-24 — docs/SAVED.md "Trash (AR5)"). Nothing is deleted: a row moved to Trash leaves
// the Feed (generations.trashed_at) and gets a POINTER in the owner's Trash folder; Restore (./restore) clears both.
// Session auth; the service role writes, scoped to the owner in code (src/lib/saved/trash.ts).
//   GET  ?limit=            → { rows: [generations rows (the Feed's columns) + trashed_at], total, ready }   newest
//                             trashed first
//   GET  ?ids=1             → { ids: [the owner's trashed row ids], ready }   (History's "in Trash" chip)
//   POST { ids: [uuid] }    → { trashed, already, missing }   (the Feed's "Move {n} to Trash"; an id not the owner's =
//                                                               missing; one already in Trash = already)
// phase-bk not applied: the GETs answer 200 with ready false and nothing in them (a read never fails in the browser's
// console for a column that is not there yet); the POST answers 503 { error: "The Trash migration is not applied yet
// — nothing was moved.", setup: true } (nothing written).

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
    return NextResponse.json(await trashRows(dbTrash(createAdminClient()), user.id, b.ok));
  } catch (err) {
    return trashFail(err);
  }
}
