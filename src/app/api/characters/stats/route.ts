import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { readUuid } from "@/lib/charactersServer";
import { STATS_MAX_IDS, readCharacterStats } from "@/lib/characterRowsServer";

// The Characters cards' numbers ("196 videos", "Last used today") for many characters in one request.
//   GET ?ids=a,b,c → { stats: { [id]: { videos, last } } } (videos null = that count failed)
// Service role, scoped to the account's rows (src/lib/characterRowsServer.ts says why the server reads them). Reads only.

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const ids = [...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").map((x) => readUuid(x.trim())))]
    .filter((x): x is string => !!x)
    .slice(0, STATS_MAX_IDS);
  try {
    return NextResponse.json({ stats: ids.length ? await readCharacterStats(createAdminClient(), user.id, ids) : {} });
  } catch (e) {
    return failed(e);
  }
}
