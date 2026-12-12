import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { readUuid } from "@/lib/charactersServer";
import { STATS_MAX_IDS, accountCharacterIds, readCharacterStats } from "@/lib/characterRowsServer";

// The Characters cards' numbers ("196 videos", "Last used today") for many characters in one request.
//   GET ?ids=a,b,c → { stats: { [id]: { videos, last } } } (videos null = that count failed)
//   GET ?all=1     → { ids, stats } every character of the account (newest first, ≤ STATS_ALL_MAX: `ids` = the ones
//                    counted) — SP-W5 2 (2026-12-12): a character's page asks it on arrival, before its list of
//                    characters is in, instead of one trip after it
// Service role, scoped to the account's rows (src/lib/characterRowsServer.ts says why the server reads them). Reads only.

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const q = req.nextUrl.searchParams;
  try {
    const admin = createAdminClient();
    if (q.get("all") === "1") {
      const ids = await accountCharacterIds(admin, user.id);
      return NextResponse.json({ ids, stats: ids.length ? await readCharacterStats(admin, user.id, ids) : {} });
    }
    const ids = [...new Set((q.get("ids") ?? "").split(",").map((x) => readUuid(x.trim())))]
      .filter((x): x is string => !!x)
      .slice(0, STATS_MAX_IDS);
    return NextResponse.json({ stats: ids.length ? await readCharacterStats(admin, user.id, ids) : {} });
  } catch (e) {
    return failed(e);
  }
}
