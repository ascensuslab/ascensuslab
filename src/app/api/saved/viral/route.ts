import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { LIST_MAX, SAVED_ERR, readIds } from "@/lib/saved/model";
import { dbSaved, viralNumbers } from "@/lib/saved/store";
import { bad, savedFail } from "@/lib/saved/route";

// Saved · the ↗ multipliers of reels already on screen (SV3, 2026-12-14): Most viewed and Most liked show their tiles
// without waiting for them. A READ (POST: the ids don't fit an address).
//   POST { ids } → { viral: { <id>: number } }  (a reel without a number is left out)
export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const ids = readIds(((await req.json().catch(() => null)) as { ids?: unknown } | null)?.ids, LIST_MAX);
  if (!ids) return bad(SAVED_ERR.badIds(LIST_MAX));
  try {
    return NextResponse.json({ viral: await viralNumbers(dbSaved(createAdminClient()), ids) });
  } catch (err) {
    return savedFail(err);
  }
}
