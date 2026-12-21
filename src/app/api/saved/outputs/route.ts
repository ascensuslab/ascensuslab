import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readGenerationsSaveBody } from "@/lib/saved/model";
import { dbSaved, findOutputs } from "@/lib/saved/store";
import { bad, savedFail } from "@/lib/saved/route";
import { actorOf } from "@/lib/team";

// Saved · the Studio's Save (SS3, 2026-12-03; docs/SAVED.md). The outputs named by their files → the
// account's generation rows (what the Save picker then saves into the folder picked — POST /api/saved/items) and the
// folder the picker starts on — SL6 (2026-12-17): the folder of hers that holds the reels they were made from, else the
// one this person last saved an output into (store.homeInside); SL7 (2026-12-21): else her own folder (no Generations
// folder any more), "" when no character. The Feed's quick Save asks it too. Reads only.
// Session auth; service-role reads scoped to the account.
//   POST { urls: string[] (1–200) } → { rows: string[] (in the files' order), missing: number, home: string (a path) }

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readGenerationsSaveBody(await req.json().catch(() => null));
  if ("error" in b) return bad(b.error);
  try {
    return NextResponse.json(await findOutputs(dbSaved(createAdminClient(), { columns: user.actorColumns }), user.id, b.ok.urls, actorOf(user)));
  } catch (err) {
    return savedFail(err);
  }
}
