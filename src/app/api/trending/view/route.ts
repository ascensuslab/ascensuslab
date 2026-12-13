import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { TrendingSourceError } from "@/lib/trending/source";
import { readView, timed, viewTimingOf, type ViewTimings } from "@/lib/trending/view";

// Trending — the tab's view, computed on the server (OP6, lib/trending/view.ts).
//   GET  ?<the page's own query: type country status network tag… character added_by sort window>&limit[&since]
//        → { ids, truncated, items, summary, asOf, source, sorted?, stills } — every tile the filters leave, in order;
//        the first `limit` (default 60, ≤ 100) as full items; the header's and the filter row's numbers and choices; with
//        `since` (the last asOf) also `changed`, the ids updated after it; `stills` = the first 12 tiles' first files
//        (SP-W5 14: the early boot warms the first screenful of them).
// A followed profile's library (OP6 PR 3): the page's library query (libSearch: profile network kind status character
// sort window) → the same answer, `summary.other` null; not followed → 404.
// The next tiles: GET /api/trending/view/items?ids=…[&<a library's query>] (a read, so a GET — the account's event log
// notes every POST).
// Session auth; the account's rows only. The agency's failures answer as TrendingSourceError says (502 / 504).
// Server-Timing (SP-W5 4, 2026-12-12): gate, read, index, chars, marks, other, view, rows, copies, saved, json (ms) +
// bytes (the body's size, in the dur field) — where the page's slowest read spends its time, seen from a walk.

export async function GET(req: NextRequest) {
  const t0 = performance.now();
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const t: ViewTimings = { gate: performance.now() - t0 };
  try {
    const v = await timed(t, "read", () => readView(user.id, req.nextUrl.searchParams, t));
    if (!v) return NextResponse.json({ error: "That profile isn't followed." }, { status: 404 });
    // the same body NextResponse.json(v) sends, its JSON timed and sized
    const j0 = performance.now();
    const body = JSON.stringify(v);
    t.json = performance.now() - j0;
    t.bytes = Buffer.byteLength(body);
    return new NextResponse(body, { headers: { "Content-Type": "application/json", "Server-Timing": viewTimingOf(t) } });
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
