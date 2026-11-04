import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readListQuery, readMoveBody, readSaveBody, readUnsaveBody } from "@/lib/saved/model";
import { dbSaved, listSaved, mergeSaves, moveItems, saveItems, saveOutputs, unsave } from "@/lib/saved/store";
import { bad, savedFail } from "@/lib/saved/route";

// Saved · the pointers (slice SV1, 2026-10-19 — docs/SAVED.md). A save is a POINTER to a trending_items row: no file is
// ever copied twice; removing one deletes the pointer only. Session auth; service-role writes scoped to the user.
//   GET    ?folder=&recursive=1&type=&character=&sort=&q=&offset=&limit=
//          → { folder: { id, path } | null, recursive, entries: [{ item (a TrendingItem with its copies), saves: [{ id,
//            folder_id, folder, character_id, note, saved_at }], saved_at }], outputs: [{ row (the Feed's columns),
//            saves, saved_at }], total, offset, limit, has_more, entry_total, output_total }   (no folder = every save;
//            SO1: `outputs` = the user's own outputs saved there, none in Trash; type=output keeps only them; total counts
//            both). LT1 (2026-11-04): a PAGE — offset ≥ 0 (default 0), limit 1–1000 (default 120) cut each list after
//            the filter + the sort; has_more = either list goes on; the entries' media lean (store.listSaved)
//   POST   { folder_id, ids?, generation_ids?, character_id?, note? } → { folder, saved, already, missing }   (a second
//          save of the same reel / output in the same folder is a no-op — `already`; CP1: the reels' copies are asked for
//          after the answer; SO1: generation_ids = the user's own rows — one not theirs is `missing`; the pointer carries
//          the row's own character; one count over both kinds)
//   PATCH  { from, to, ids?, generation_ids? }        → { moved, already, folder }
//   DELETE { folder_id | null, ids?, generation_ids? } → { removed }                (null = from every one of the user's
//                                                                                    folders — never the Trash)
//   (SO1: at least one of ids / generation_ids; either alone or both)
//   PI1: `ids` may name ONE PICTURE of a post — `<id>#<n>` (1-based, as the lightbox's "2/7"); GET's entries carry `slide`
//   (0-based; null = the whole post). Before phase-bq a picture → 503 { error: "Saved pictures are being set up …", setup }.
// The tables missing (phase-bg) → 503 { error, setup: true }.

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const q = readListQuery(req.nextUrl.searchParams);
  try {
    return NextResponse.json(await listSaved(dbSaved(createAdminClient()), user.id, q.folder, { recursive: q.recursive, filters: q.filters, offset: q.offset, limit: q.limit }));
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
    const db = dbSaved(createAdminClient());
    const reels = v.ids.length ? await saveItems(db, user.id, v.folder_id, v.ids, v.character_id, v.note) : null;
    const outs = v.generation_ids.length ? await saveOutputs(db, user.id, v.folder_id, v.generation_ids, v.note) : null;
    return NextResponse.json(mergeSaves(reels, outs));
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
    return NextResponse.json(await moveItems(dbSaved(createAdminClient()), user.id, b.ok.from, b.ok.to, b.ok.ids, b.ok.generation_ids));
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
    return NextResponse.json(await unsave(dbSaved(createAdminClient()), user.id, b.ok.folder_id, b.ok.ids, b.ok.generation_ids));
  } catch (err) {
    return savedFail(err);
  }
}
