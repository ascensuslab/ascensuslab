import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readListQuery, readMoveBody, readSaveBody, readUnsaveBody } from "@/lib/saved/model";
import { dbSaved, listSaved, moveItems, saveItems, unsave } from "@/lib/saved/store";
import { bad, savedFail } from "@/lib/saved/route";

// Saved · the pointers (slice SV1, 2026-10-19 — docs/SAVED.md). A save is a POINTER to a trending_items row: no file is
// ever copied twice; removing one deletes the pointer only. Session auth; service-role writes scoped to the user.
//   GET    ?folder=&recursive=1&type=&character=&sort=&q=&limit=
//          → { folder: { id, path } | null, recursive, entries: [{ item (a TrendingItem with its copies), saves: [{ id,
//            folder_id, folder, character_id, note, saved_at }], saved_at }], total }   (no folder = every save)
//   POST   { folder_id, ids[], character_id?, note? } → { folder, saved, already, missing }   (a second save of the same
//          reel in the same folder is a no-op — `already`; CP1: the reels' copies are asked for after the answer)
//   PATCH  { from, to, ids[] }                        → { moved, already, folder }
//   DELETE { folder_id | null, ids[] }                → { removed }                 (null = from every folder)
// The tables missing (phase-bg) → 503 { error, setup: true }.

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const q = readListQuery(req.nextUrl.searchParams);
  try {
    return NextResponse.json(await listSaved(dbSaved(createAdminClient()), user.id, q.folder, { recursive: q.recursive, filters: q.filters, limit: q.limit }));
  } catch (err) {
    return savedFail(err);
  }
}

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readSaveBody(await req.json().catch(() => null));
  if ("error" in b) return bad(b.error);
  try {
    const v = b.ok;
    return NextResponse.json(await saveItems(dbSaved(createAdminClient()), user.id, v.folder_id, v.ids, v.character_id, v.note));
  } catch (err) {
    return savedFail(err);
  }
}

export async function PATCH(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readMoveBody(await req.json().catch(() => null));
  if ("error" in b) return bad(b.error);
  try {
    return NextResponse.json(await moveItems(dbSaved(createAdminClient()), user.id, b.ok.from, b.ok.to, b.ok.ids));
  } catch (err) {
    return savedFail(err);
  }
}

export async function DELETE(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readUnsaveBody(await req.json().catch(() => null));
  if ("error" in b) return bad(b.error);
  try {
    return NextResponse.json(await unsave(dbSaved(createAdminClient()), user.id, b.ok.folder_id, b.ok.ids));
  } catch (err) {
    return savedFail(err);
  }
}
