import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readPageBody } from "@/lib/saved/model";
import { dbSaved, savedPage } from "@/lib/saved/store";
import { bad, savedFail } from "@/lib/saved/route";
import { timedPart, timingOf, type Timings } from "@/lib/serverTiming";
import { SAVED_LIST_TIMING_PARTS, timedSavedDb, type SavedListPart } from "@/lib/saved/timing";

// Saved · the next page of a ranked view (SV3, 2026-12-14; docs/SAVED.md). A READ: POST only because 1,000 ids don't fit
// an address. The reader holds the order (GET ../items?sort=…&order=1) and names the entries and outputs of the page.
//   POST { folder, recursive, ids, generation_ids } → { entries, outputs } in the order asked; one no longer saved there
//        is left out. Session auth; only the account's own pointers are answered.
export async function POST(req: NextRequest) {
  const t0 = performance.now();
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const t: Timings<SavedListPart> = { gate: performance.now() - t0 };
  const b = readPageBody(await req.json().catch(() => null));
  if ("error" in b) return bad(b.error);
  try {
    const v = b.ok;
    const page = await timedPart(t, "list", () =>
      savedPage(timedSavedDb(dbSaved(createAdminClient(), { columns: user.actorColumns }), t), user.id, v.folder, { recursive: v.recursive, ids: v.ids, generationIds: v.generation_ids }),
    );
    t.n = page.entries.length + page.outputs.length;
    return NextResponse.json(page, { headers: { "Server-Timing": timingOf(SAVED_LIST_TIMING_PARTS, t) } });
  } catch (err) {
    return savedFail(err);
  }
}
