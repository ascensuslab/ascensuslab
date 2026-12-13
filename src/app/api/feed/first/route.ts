import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createClient } from "@/lib/supabase/server";
import { trashReadyServer } from "@/lib/saved/trash";
import { feedFirstTimingOf, readFeedFirst, type FeedFirstClient, type FeedFirstTimings } from "@/lib/feedFirst";

// All generations' first screen in one same-origin request (F1, 2026-12-13; lib/feedFirst.ts — the Feed's own three
// readers, with the server's SESSION client: row security decides, as in the browser; never the service role). The
// account comes from the session alone.
//   GET (no query) → { rows, trash, lite, runs, marks }   any query key → 400
//   Server-Timing: gate, rows, runs, marks, json (ms) + bytes (the body's size, in the dur field)
// Private, never cached. The page does not read it yet (F2: the Feed's early boot).

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(req: NextRequest) {
  const t0 = performance.now();
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const t: FeedFirstTimings = { gate: performance.now() - t0 };
  if ([...req.nextUrl.searchParams.keys()].length) {
    return NextResponse.json({ error: "Ask with no query: the newest 100, as the Feed's first read." }, { status: 400, headers: NO_STORE });
  }
  try {
    const db = await createClient();
    // the Trash probe on the same session client (a column check, limit 0; kept per instance as for the Feed's page)
    const answer = await readFeedFirst(db as unknown as FeedFirstClient, () => trashReadyServer(db), t);
    const j0 = performance.now();
    const body = JSON.stringify(answer);
    t.json = performance.now() - j0;
    t.bytes = Buffer.byteLength(body);
    return new NextResponse(body, { headers: { "Content-Type": "application/json", ...NO_STORE, "Server-Timing": feedFirstTimingOf(t) } });
  } catch (err) {
    const r = failed(err);
    r.headers.set("Cache-Control", NO_STORE["Cache-Control"]);
    return r;
  }
}
