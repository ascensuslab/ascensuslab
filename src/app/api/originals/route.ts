// GET /api/originals?ids=<item id>,<item id>… (OG1, 2026-12-03) — the Trending items behind the originals the account used
// (All generations · By original reads its tiles here; the uses themselves are read in the browser, lib/originals.ts).
// The ids may be the stored form (lib/originals.ts segId: "-100…:7712" read from a copy's key is "-100…_7712"): one not
// found as it is is looked up with LIKE, where "_" stands for any one character — the real id.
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
import { segId } from "@/lib/originals";
import { readCountBody } from "@/lib/madeOutputs";
import { countOutputs } from "@/lib/madeOutputsServer";

const MAX_IDS = 200;

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const ids = [...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  if (!ids.length || ids.length > MAX_IDS || !ids.every((id) => ITEM_ID_RE.test(id))) {
    return NextResponse.json({ error: `Send ?ids= with 1 to ${MAX_IDS} Trending item ids, comma separated.` }, { status: 400 });
  }
  try {
    const source = getSource(user.id);
    const got = await source.getMany(ids);
    const missing = ids.filter((id) => !got.has(id) && id.includes("_") && !id.includes("%"));
    if (missing.length) {
      const admin = createAdminClient();
      const real = await Promise.all(
        missing.map(async (id) => {
          const { data } = await admin.from("trending_items").select("id").like("id", id).limit(5);
          return ((data ?? []) as { id: string }[]).map((r) => r.id).find((x) => segId(x) === id) ?? null;
        }),
      );
      const more = await source.getMany(real.filter((x): x is string => !!x));
      for (const [id, it] of more) got.set(id, it);
    }
    return NextResponse.json({ items: [...got.values()] }, { headers: { "Cache-Control": "no-store" } });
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
