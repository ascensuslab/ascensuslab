import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { TARGET_ID_RE, isUuid, readFolderCreate, readFolderDelete, readFolderPatch } from "@/lib/saved/model";
import { createFolder, dbSaved, deleteFolder, holding, moveFolder, renameFolder, tree } from "@/lib/saved/store";
import { dbTrash, trashInfo } from "@/lib/saved/trash";
import { bad, savedFail } from "@/lib/saved/route";
import { actorOf } from "@/lib/team";

// Saved · the folders (slice SV1, 2026-10-19 — docs/SAVED.md; the rules in src/lib/saved/model.ts). Session auth; the
// service role writes, scoped to the user in code (src/lib/saved/store.ts).
//   GET    [?items=<id>,<id>][&generations=<uuid>,<uuid>]
//                                       → { folders (nested, own / total / outputs counts), reels, outputs, folder_count,
//                                         holding?, trash }
//                                         holding = folder id → how many of those items (SO1: and of those outputs) it
//                                         already holds (the picker's "Already here"); trash = { count, ready } (AR5: the
//                                         Trash row, last in the tree; ready false = phase-bk not applied — the row still
//                                         shows). SO1: the counts take both kinds, an output in Trash left out.
//                                         PI1: `items` may name a picture (`<id>#<n>`, 1-based — that exact pointer).
//   POST   { name, parent_id? }        → { id, path }                 (a sibling with that name → 409; deeper than 4 → 400)
//   PATCH  { id, name } | { id, parent_id }  → { id, path }           (rename | move; parent_id null = the top level)
//   DELETE ?id=&force=1                → { folders, unsaved }         (holding saves without force → 409; force deletes
//                                                                      the POINTERS only — the reels stay on Trending)
// The tables missing (phase-bg) → 503 { error, setup: true }.
// TM1 (2026-11-04): the folders are the ACCOUNT's (user.id); a new one carries created_by = the person (team.ts actorOf).

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const list = (k: string) => {
    const raw = req.nextUrl.searchParams.get(k);
    return raw ? [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))] : [];
  };
  const items = list("items");
  const gens = list("generations").map((g) => g.toLowerCase());
  if (items.length > 200 || items.some((i) => !TARGET_ID_RE.test(i))) return bad('items: up to 200 trending ids (or "<id>#<n>" for picture n of a post), comma-separated.');
  if (gens.length > 200 || gens.some((g) => !isUuid(g))) return bad("generations: up to 200 of your job ids (uuids), comma-separated.");
  try {
    const admin = createAdminClient();
    const db = dbSaved(admin);
    const want = items.length || gens.length;
    const [t, h, trash] = await Promise.all([tree(db, user.id), want ? holding(db, user.id, items, gens) : Promise.resolve(null), trashInfo(dbTrash(admin), user.id)]);
    return NextResponse.json({ ...t, ...(h ? { holding: h } : {}), trash });
  } catch (err) {
    return savedFail(err);
  }
}

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readFolderCreate(await req.json().catch(() => null));
  if ("error" in b) return bad(b.error);
  try {
    return NextResponse.json(await createFolder(dbSaved(createAdminClient(), { by: actorOf(user) }), user.id, b.ok.name, b.ok.parent_id));
  } catch (err) {
    return savedFail(err);
  }
}

export async function PATCH(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readFolderPatch(await req.json().catch(() => null));
  if ("error" in b) return bad(b.error);
  try {
    const db = dbSaved(createAdminClient());
    const v = b.ok;
    return NextResponse.json("name" in v ? await renameFolder(db, user.id, v.id, v.name) : await moveFolder(db, user.id, v.id, v.parent_id));
  } catch (err) {
    return savedFail(err);
  }
}

export async function DELETE(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readFolderDelete(req.nextUrl.searchParams);
  if ("error" in b) return bad(b.error);
  try {
    return NextResponse.json(await deleteFolder(dbSaved(createAdminClient()), user.id, b.ok.id, b.ok.force));
  } catch (err) {
    return savedFail(err);
  }
}
