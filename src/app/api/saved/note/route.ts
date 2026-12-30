import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readNoteBody } from "@/lib/saved/model";
import { addSaveNotes, dbSaved, setSaveNote } from "@/lib/saved/store";
import { bad, savedFail } from "@/lib/saved/route";

// Saved · one save's note (SN1, 2026-12-30): what is to be made from it, and the outfit to wear as its last line
// (lib/saved/note.ts). Session auth; the service-role write is scoped to the account.
//   PATCH { id: the save's id, note: ≤ 2,000 characters ("" / null clears) } → { id, note }
//   PATCH { ids: [1–200 saves' ids], note } → the note added to each → { added, full } (full = no room left there)
// 400 a bad body · 404 the save is gone.

export async function PATCH(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readNoteBody(await req.json().catch(() => null));
  if ("error" in b) return bad(b.error);
  try {
    const db = dbSaved(createAdminClient());
    return NextResponse.json("ids" in b.ok ? await addSaveNotes(db, user.id, b.ok.ids, b.ok.note) : await setSaveNote(db, user.id, b.ok.id, b.ok.note));
  } catch (err) {
    return savedFail(err);
  }
}
