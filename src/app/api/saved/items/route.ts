import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readListQuery, readMoveBody, readSaveBody, readUnsaveBody } from "@/lib/saved/model";
import { dbSaved, listSaved, mergeSaves, moveItems, saveItems, saveOutputs, unsave, warmTrending } from "@/lib/saved/store";
import { bad, savedFail } from "@/lib/saved/route";
import { actorOf } from "@/lib/team";
import { readPeople } from "@/lib/teamStore";
import { withTrashReceipt } from "@/lib/trash/receipt";
import { timedPart, timingOf, type Timings } from "@/lib/serverTiming";
import { SAVED_LIST_TIMING_PARTS, timedSavedDb, type SavedListPart } from "@/lib/saved/timing";

// Saved · the pointers (docs/SAVED.md). A save is a POINTER to a trending_items row (or one of the user's own outputs);
// removing one deletes the pointer only. Session auth; service-role writes scoped to the account.
//   GET    ?folder=&recursive=1&type=&character=&sort=&q=&offset=&limit=
//          → { folder, recursive, entries: [{ item, saves, saved_at }], outputs: [{ row, saves, saved_at }], total,
//            offset, limit, has_more, entry_total, output_total }  (no folder = every save; outputs never from Trash;
//            type=output keeps only them). A PAGE: offset ≥ 0, limit 1–1000 (default 120), cut after filter + sort.
//            SV3: under a Trending Hub sort `&order=1` answers the whole order beside the page (model SavedRank), the next
//            pages are read by their ids (../page) and Most viewed / Most liked leave the multipliers to ../viral; `&now=` (ms)
//            = Trending now's clock. SV4: `order.partial` = some multipliers could not be read; the first page also has the
//            libraries of the Trending sorts read ahead, after the answer (store.warmTrending).
//   POST   { folder_id, ids?, generation_ids?, character_id?, note? } → { folder, saved, already, missing }  (a repeat
//          save in the same folder is a no-op — `already`; a generation id not the user's is `missing`)
//   PATCH  { from, to, ids?, generation_ids? }        → { moved, already, folder }
//   DELETE { folder_id | null, ids?, generation_ids? } → { removed }   (null = from every folder — never the Trash)
//   At least one of ids / generation_ids. `ids` may name ONE PICTURE of a post — `<id>#<n>` (1-based); GET's entries
//   carry `slide` (0-based; null = the whole post).
// A table / column missing → 503 { error, setup: true }. The saves are the ACCOUNT's (user.id); a new pointer carries
// saved_by = the person; GET adds a `people` map (id → display name) for "Saved by X" in team mode.
// GET answers a Server-Timing header (SP-W5 15, lib/saved/timing.ts: gate, the store's reads, people, list, json, bytes, n).

export async function GET(req: NextRequest) {
  const t0 = performance.now();
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  // SP-W5 15: Server-Timing (lib/saved/timing.ts) — measure only, the same reads and the same answer
  const t: Timings<SavedListPart> = { gate: performance.now() - t0 };
  const q = readListQuery(req.nextUrl.searchParams);
  try {
    const admin = createAdminClient();
    const [list, people] = await Promise.all([
      timedPart(t, "list", () => listSaved(timedSavedDb(dbSaved(admin, { columns: user.actorColumns }), t), user.id, q.folder, { recursive: q.recursive, filters: q.filters, offset: q.offset, limit: q.limit, order: q.order, now: q.now })),
      user.actorColumns ? timedPart(t, "people", () => readPeople(admin, user.id)) : Promise.resolve({}),
    ]);
    if (!q.offset) warmTrending(dbSaved(admin), user.id);
    // the same body NextResponse.json sent, its JSON timed and sized
    const j0 = performance.now();
    const body = JSON.stringify({ ...list, people });
    t.json = performance.now() - j0;
    t.bytes = Buffer.byteLength(body);
    t.n = list.entries.length + list.outputs.length;
    return new NextResponse(body, { headers: { "Content-Type": "application/json", "Server-Timing": timingOf(SAVED_LIST_TIMING_PARTS, t) } });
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
    const db = dbSaved(createAdminClient(), { by: actorOf(user) });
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
    const { value, trash } = await withTrashReceipt(() => unsave(dbSaved(createAdminClient()), user.id, b.ok.folder_id, b.ok.ids, b.ok.generation_ids));
    return NextResponse.json({ ...value, trash });
  } catch (err) {
    return savedFail(err);
  }
}
