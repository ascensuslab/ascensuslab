// GET /api/originals?ids=<item id>,<item id>… (OG1, 2026-12-03) — the Trending items behind the originals the account used
// (All generations · By original reads its tiles here; the uses themselves are read in the browser, lib/originals.ts).
// The ids may be the stored form (lib/originals.ts segId: "-100…:7712" read from a copy's key is "-100…_7712"): one not
// found as it is is looked up with LIKE, where "_" stands for any one character — the real id.
// → { items: TrendingItem[] }; an id gone from the feed is left out. At most MAX_IDS ids.

import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { getSource } from "@/lib/trending/source";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { TrendingSourceError } from "@/lib/trending/errors";
import { createAdminClient } from "@/lib/supabase/server";
import { segId } from "@/lib/originals";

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
