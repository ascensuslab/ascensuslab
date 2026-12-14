// GET /api/originals?ids=<item id>,<item id>… (OG1, 2026-12-03) — the Trending items behind the originals the account used
// (All generations · By original reads its tiles here; the uses themselves are read in the browser, lib/originals.ts).
// The ids may be the stored form (lib/originals.ts segId: "-100…:7712" read from a copy's key is "-100…_7712"): one not
// found as it is is looked up through its candidates (OL1, 2026-12-14: lib/originalsServer.ts realIdsOfStored — the ids it
// can be, read by the primary key in one request, the one whose segId it is; LIKE took ~32 s an id).
// OL2 (2026-12-14): lib/originalsServer.ts originalItems — the stored ids' candidates BESIDE the read of the ids as sent
// (2 rounds, not up to 4; the store's chunks side by side), the same answer. Every 200 carries a Server-Timing header
// (measure only): gate · direct · cands · more · json · bytes · n · rounds (ORIGINALS_TIMING_PARTS).
// → { items: TrendingItem[] }; an id gone from the feed is left out. At most MAX_IDS ids.
// POST /api/originals { runs: [run id] } (AM2, 2026-12-14) — how many finished outputs each run has, as the page it opens
// shows them (lib/madeOutputs.ts): the ✦ badges' numbers, asked for a whole grid at once (components/originals/
// outputCounts.ts). → { outputs: { run: n }, kids: { child run: its batch } }. Service role, scoped by the acting account.
// At most COUNT_MAX_RUNS runs. 400 a malformed body · 401 · 500 on a database error (the badges then show no number).

import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { getSource } from "@/lib/trending/source";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { TrendingSourceError } from "@/lib/trending/errors";
import { createAdminClient } from "@/lib/supabase/server";
import { ORIGINALS_TIMING_PARTS, originalItems, type OriginalsPart } from "@/lib/originalsServer";
import { timingOf, type Timings } from "@/lib/serverTiming";
import { readCountBody } from "@/lib/madeOutputs";
import { countOutputs } from "@/lib/madeOutputsServer";

const MAX_IDS = 200;

export async function GET(req: NextRequest) {
  const t0 = performance.now();
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const t: Timings<OriginalsPart> = { gate: performance.now() - t0 };
  const ids = [...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  if (!ids.length || ids.length > MAX_IDS || !ids.every((id) => ITEM_ID_RE.test(id))) {
    return NextResponse.json({ error: `Send ?ids= with 1 to ${MAX_IDS} Trending item ids, comma separated.` }, { status: 400 });
  }
  try {
    const items = await originalItems(getSource(user.id), createAdminClient(), ids, t);
    const j0 = performance.now();
    const body = JSON.stringify({ items });
    t.json = performance.now() - j0;
    t.bytes = Buffer.byteLength(body);
    t.n = items.length;
    return new NextResponse(body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Server-Timing": timingOf(ORIGINALS_TIMING_PARTS, t) } });
  } catch (err) {
    if (err instanceof TrendingSourceError) return NextResponse.json({ error: err.message }, { status: err.status });
    return failed(err);
  }
}

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const runs = readCountBody(await req.json().catch(() => null));
  if (!runs) return NextResponse.json({ error: "bad question" }, { status: 400 });
  try {
    return NextResponse.json(await countOutputs(createAdminClient(), user.id, runs), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return failed(err);
  }
}
