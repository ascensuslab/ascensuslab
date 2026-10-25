// GET /api/search?q=&tzo=&group= — Search · ⌘K (Hairline A2, 2026-10-13; round 7 CHANGES §2; D14: search and jump only).
//   q      the typed text (≥ 2 characters searches; shorter → the empty state's suggestions)
//   tzo    the browser's getTimezoneOffset() — the day words ("yesterday") are the viewer's days
//   group  "Show more": that group alone, up to 40 rows
//   → { q, groups: [{ key, label, rows, more }] } in the fixed order (src/lib/search/model.ts). Session auth; the reads
//     are the service role scoped to the caller (src/lib/search/server.ts). Nothing is written, nothing is spent.
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { isGroupKey, parseQuery } from "@/lib/search/model";
import { searchAll, suggestions } from "@/lib/search/server";
import { searchDeps } from "@/lib/search/deps";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const sp = req.nextUrl.searchParams;
    const p = parseQuery(sp.get("q") ?? "");
    const tzo = Number(sp.get("tzo") ?? 0);
    const g = sp.get("group");
    const admin = createAdminClient();
    const deps = await searchDeps();
    const answer = p.empty
      ? await suggestions(admin, user.id, deps)
      : await searchAll(admin, user.id, p, { tzo: Number.isFinite(tzo) ? tzo : 0, group: isGroupKey(g) ? g : null }, deps);
    return NextResponse.json(answer, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}
