import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { actorOf } from "@/lib/team";
import { EDIT_MODE } from "@/lib/editedMediaModel";
import { UPLOAD_MODEL, paramsCountedAs, readCountAsBody, readUploadBody, uploadClassOf, uploadRowOf } from "@/lib/saved/upload";
import { dbSaved, folderOf, saveOutputs } from "@/lib/saved/store";
import { bad, savedFail } from "@/lib/saved/route";

// SU1 (2026-12-17, docs/changes/2026-12-17-saved-upload-su1.md): files from the computer into a Saved folder. Each file
// is already on our storage (the browser's PUT through /api/upload/presign, under uploads/<account>/); this makes each
// ONE completed generations row of the account (lib/saved/upload.ts uploadRowOf — model "upload", the lightbox edit's
// shape, $0 everywhere) and saves the rows in the folder (store.saveOutputs: a pointer per row, saved_by = the person).
// The folder is checked first: nothing is written for a folder that is not the account's. Session auth; service-role
// writes scoped to the account. Nothing is spent.
//   POST { folder_id, files: [{ url, kind: "image" | "video", name, bytes?, width?, height?, duration? }] } (1–50)
//     → { folder, saved, already, missing, rows }  (rows = the new rows, in the files' order)
// UA1 (2026-12-21, Bartolic: "uploads should count as uploads/imported unless we move it to other … with right click or
// in lightbox"): what uploaded files count as in Saved — Imported (where every upload starts), Generated, Original. The
// row's params.saved_as (lib/saved/upload.ts uploadClassOf); only the account's own upload rows change (a row made in the
// app, another account's, an archived one: left alone, not counted). One account-wide answer (no folder, no person).
//   PATCH { ids: [<row id>, …] (1–200), as: "generated" | "original" | "imported" } → { changed, same, missing }

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readUploadBody(await req.json().catch(() => null), user.ownerIds.length ? user.ownerIds : [user.id]);
  if ("error" in b) return bad(b.error);
  try {
    const admin = createAdminClient();
    const db = dbSaved(admin, { by: actorOf(user) });
    await folderOf(db, user.id, b.ok.folder_id);
    const now = new Date().toISOString();
    const by = actorOf(user);
    const rows = b.ok.files.map((f) => uploadRowOf(f, { id: crypto.randomUUID(), userId: user.id, startedBy: by, now }));
    const { error } = await admin.from("generations").insert(rows);
    if (error) throw new Error(`generations insert: ${error.message}`);
    const ids = rows.map((r) => r.id as string);
    const saved = await saveOutputs(db, user.id, b.ok.folder_id, ids);
    return NextResponse.json({ ...saved, rows: ids });
  } catch (err) {
    return savedFail(err);
  }
}

export async function PATCH(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readCountAsBody(await req.json().catch(() => null));
  if ("error" in b) return bad(b.error);
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("generations")
      .select("id, model, mode, params")
      .eq("user_id", user.id)
      .eq("model", UPLOAD_MODEL)
      .eq("mode", EDIT_MODE)
      .is("archived_at", null)
      .in("id", b.ok.ids);
    if (error) throw new Error(`uploads read: ${error.message}`);
    const rows = (data ?? []) as { id: string; model: string | null; mode: string | null; params: unknown }[];
    const todo = rows.filter((r) => uploadClassOf(r) !== b.ok.as);
    // one update a row (each keeps its own params), a few at a time
    let changed = 0;
    for (let i = 0; i < todo.length; i += 10) {
      const part = todo.slice(i, i + 10);
      const done = await Promise.all(
        part.map(async (r) => {
          const { data: up, error: e } = await admin.from("generations").update({ params: paramsCountedAs(r.params, b.ok.as) }).eq("user_id", user.id).eq("id", r.id).select("id");
          if (e) throw new Error(`uploads update: ${e.message}`);
          return (up ?? []).length;
        }),
      );
      changed += done.reduce((n, x) => n + x, 0);
    }
    return NextResponse.json({ changed, same: rows.length - todo.length, missing: b.ok.ids.length - rows.length });
  } catch (err) {
    return savedFail(err);
  }
}
