import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { listTrashPage } from "@/lib/trash/store";

// The Trash page (docs/TRASH.md). Session auth; the service role, scoped to the account.
//   GET → { entries: TrashEntry[], ready }   everything deleted (kept until an owner deletes it for good) + the Feed's outputs in Trash;
//         ready false = the Trash migration is not applied yet (only the Feed's show)

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    return NextResponse.json(await listTrashPage(createAdminClient(), user.id));
  } catch (err) {
    return failed(err);
  }
}
