import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { readUuid } from "@/lib/charactersServer";
import { STATS_MAX_IDS, STATS_TIMING_PARTS, accountCharacterIds, readCharacterStats, type StatsTimingPart } from "@/lib/characterRowsServer";
import { timedPart, timingOf, type Timings } from "@/lib/serverTiming";

// The Characters cards' numbers ("196 videos", "Last used today") for many characters in one request.
//   GET ?ids=a,b,c → { stats: { [id]: { videos, last } } } (videos null = that count failed)
//   GET ?all=1     → { ids, stats } every character of the account (newest first, ≤ STATS_ALL_MAX: `ids` = the ones
//                    counted) — SP-W5 2 (2026-12-12): a character's page asks it on arrival, before its list of
//                    characters is in, instead of one trip after it
//   CH4 (2026-12-14): the Characters list asks ?all=1 too (on arrival, and its document load starts it with the
//   document — lib/early/charactersEarly.ts) · Server-Timing: auth, ids (?all=1), counts, slowest, json, bytes
// Service role, scoped to the account's rows (src/lib/characterRowsServer.ts says why the server reads them). Reads only.

/** the body NextResponse.json wrote, with the reads' Server-Timing (CH4: measure only) */
function answer(v: unknown, t: Timings<StatsTimingPart>): NextResponse {
  const j0 = performance.now();
  const body = JSON.stringify(v);
  t.json = performance.now() - j0;
  t.bytes = Buffer.byteLength(body);
  return new NextResponse(body, { headers: { "Content-Type": "application/json", "Server-Timing": timingOf(STATS_TIMING_PARTS, t) } });
}

export async function GET(req: NextRequest) {
  const t: Timings<StatsTimingPart> = {};
  const { user, refusal } = await timedPart(t, "auth", () => requireActiveUser());
  if (!user) return refusal;
  const q = req.nextUrl.searchParams;
  try {
    const admin = createAdminClient();
    if (q.get("all") === "1") {
      const ids = await timedPart(t, "ids", () => accountCharacterIds(admin, user.id));
      return answer({ ids, stats: ids.length ? await readCharacterStats(admin, user.id, ids, t) : {} }, t);
    }
    const ids = [...new Set((q.get("ids") ?? "").split(",").map((x) => readUuid(x.trim())))]
      .filter((x): x is string => !!x)
      .slice(0, STATS_MAX_IDS);
    return answer({ stats: ids.length ? await readCharacterStats(admin, user.id, ids, t) : {} }, t);
  } catch (e) {
    return failed(e);
  }
}
