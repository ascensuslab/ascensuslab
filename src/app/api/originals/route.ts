// GET /api/originals?ids=<item id>,<item id>… (OG1, 2026-12-03) — the Trending items behind the originals the account used
// (All generations · By original reads its tiles here; the uses themselves are read in the browser, lib/originals.ts).
// → { items: TrendingItem[] } in the order asked; an id gone from the feed is left out. At most MAX_IDS ids.

import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { getSource } from "@/lib/trending/source";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { TrendingSourceError } from "@/lib/trending/errors";

const MAX_IDS = 200;

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const ids = [...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  if (!ids.length || ids.length > MAX_IDS || !ids.every((id) => ITEM_ID_RE.test(id))) {
    return NextResponse.json({ error: `Send ?ids= with 1 to ${MAX_IDS} Trending item ids, comma separated.` }, { status: 400 });
  }
  try {
    const got = await getSource(user.id).getMany(ids);
    return NextResponse.json({ items: ids.map((id) => got.get(id)).filter((x) => !!x) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof TrendingSourceError) return NextResponse.json({ error: err.message }, { status: err.status });
    return failed(err);
  }
}
