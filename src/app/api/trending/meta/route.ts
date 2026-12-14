import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import { metaTimingOf, type MetaTimings } from "@/lib/trending/metaHold";

// Trending — the filter lists behind the page's chips.
//   GET → { countries, networks, tags: {slug,name}[], models: {id,name}[], added_by: {id,name}[] }
// Session auth; the agency's failures as in ../route.ts (502 / 504).
// MH1 (2026-12-14): the agency's answer is held 10 min per instance (lib/trending/metaHold.ts). Server-Timing: auth,
// held (1 / 0), agency, json. The body is the one NextResponse.json sent (the same JSON, application/json).

export async function GET() {
  const t0 = performance.now();
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const t: MetaTimings = { auth: performance.now() - t0 };
  try {
    const meta = await getSource(user.id).meta(t);
    const j0 = performance.now();
    const body = JSON.stringify(meta);
    t.json = performance.now() - j0;
    return new NextResponse(body, { headers: { "Content-Type": "application/json", "Server-Timing": metaTimingOf(t) } });
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
