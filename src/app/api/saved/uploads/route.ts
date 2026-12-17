import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { actorOf } from "@/lib/team";
import { readUploadBody, uploadRowOf } from "@/lib/saved/upload";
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
