import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { actorOf } from "@/lib/team";
import { editRowOf, readEditBody } from "@/lib/editedMediaModel";

// LE1 (2026-12-05, docs/changes/2026-12-05-lightbox-editors-le1.md): an edit saved from the lightbox's photo / video
// editor → a NEW output of the account: one completed generations row (endpoint / mode "edit", model "photo-editor" |
// "video-editor", image_urls = the edited file already uploaded through /api/upload/presign). The original is never
// touched. The source output's character is carried (a row of the account's only). Filing it in a Saved folder is the
// client's next call (POST /api/saved/items { folder_id, generation_ids: [row] }). Session auth; service-role write
// scoped to the account. Nothing is spent.
//   POST { url, kind: "image" | "video", name, width?, height?, duration? (a video's seconds → params.edit.duration),
//          from?: { row?, url?, item? } } → { row }

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readEditBody(await req.json().catch(() => null), user.ownerIds.length ? user.ownerIds : [user.id]);
  if ("error" in b) return NextResponse.json({ error: b.error }, { status: 400 });
  try {
    const admin = createAdminClient();
    let characterId: string | null = null;
    if (b.ok.from.row) {
      const { data } = await admin.from("generations").select("character_id").eq("id", b.ok.from.row).eq("user_id", user.id).maybeSingle();
      characterId = (data as { character_id?: string | null } | null)?.character_id ?? null;
    }
    const id = crypto.randomUUID();
    const row = editRowOf(b.ok, { id, userId: user.id, startedBy: actorOf(user), characterId, now: new Date().toISOString() });
    const { error } = await admin.from("generations").insert(row);
    if (error) throw new Error(`generations insert: ${error.message}`);
    return NextResponse.json({ row: id });
  } catch (err) {
    return failed(err);
  }
}
