import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { TrendingSourceError } from "@/lib/trending/source";
import { readView } from "@/lib/trending/view";

// Trending — the tab's view, computed on the server (OP6, lib/trending/view.ts).
//   GET  ?<the page's own query: type country status network tag… character added_by sort window>&limit[&since]
//        → { ids, truncated, items, summary, asOf, source, sorted? } — every tile the filters leave, in order; the first
//        `limit` (default 60, ≤ 100) as full items; the header's and the filter row's numbers and choices; with `since`
//        (the last asOf) also `changed`, the ids updated after it.
// A followed profile's library (OP6 PR 3): the page's library query (libSearch: profile network kind status character
// sort window) → the same answer, `summary.other` null; not followed → 404.
// The next tiles: GET /api/trending/view/items?ids=…[&<a library's query>] (a read, so a GET — the account's event log
// notes every POST).
// Session auth; the account's rows only. The agency's failures answer as TrendingSourceError says (502 / 504).

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const v = await readView(user.id, req.nextUrl.searchParams);
    if (!v) return NextResponse.json({ error: "That profile isn't followed." }, { status: 404 });
    return NextResponse.json(v);
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
