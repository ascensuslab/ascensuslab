import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { TRASH_PAGE_COPY, readRestoreIds } from "@/lib/trash/model";
import { purgeTrash } from "@/lib/trash/store";

// Delete from the Trash for good (docs/TRASH.md "Only owners finalize"). Session auth; OWNERS only (a manager → 403); the
// service role, scoped to the account.
//   POST { ids: [trash id] } → { purged }   the Feed's outputs (`g:` ids) are skipped: they stay until restored.
// Rows only — the files stay in storage (originals are sacred).

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  if (user.role !== "owner") return NextResponse.json({ error: TRASH_PAGE_COPY.ownerOnly }, { status: 403 });
  const b = readRestoreIds(await req.json().catch(() => null), "delete");
  if ("error" in b) return NextResponse.json({ error: b.error }, { status: 400 });
  try {
    const purged = await purgeTrash(createAdminClient(), user.id, b.ok);
    console.log(`trash: ${purged} Trash row(s) of ${user.id} deleted for good`);
    return NextResponse.json({ purged });
  } catch (err) {
    return failed(err);
  }
}
