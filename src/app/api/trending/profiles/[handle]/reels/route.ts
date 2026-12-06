import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { withCopies } from "@/lib/trending/copies";
import { withSaved } from "@/lib/saved/store";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import { HANDLE_RE, NETWORK_RE } from "@/lib/trending/shape";
import { listSortParam } from "@/lib/trending/order";
import { TRENDING_MAX_LIMIT, type TrendingProfileReelsAnswer } from "@/lib/trending/types";

// Trending · one followed profile's reels, newest first.
//   GET ?network&cursor&limit&sort (TO1: newest | trending | views | likes; TH-AC2: trending_now — the whole library's order) → { profile: { handle, network, country }, items, next_cursor, total, source }
// The handle is validated ([A-Za-z0-9._-]{1,64}, a leading @ dropped) and encoded on the wire; only network (a handle can
// be on Instagram AND TikTok), cursor and limit (1–100) are passed on. Not followed → 404. Session auth; the agency's
// failures as in ../../../route.ts.

const CURSOR_RE = /^[\x21-\x7e]{1,512}$/;

export async function GET(req: NextRequest, { params }: { params: Promise<{ handle: string }> }) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const handle = (await params).handle.trim().replace(/^@/, "");
  if (!HANDLE_RE.test(handle)) return NextResponse.json({ error: "bad handle" }, { status: 400 });
  const sp = req.nextUrl.searchParams;
  const network = (sp.get("network") ?? "").toLowerCase();
  const cursor = sp.get("cursor") ?? "";
  const limit = Number(sp.get("limit"));
  // TO1: the order of the whole library (the stored source orders it, then pages it — lib/trending/order.ts)
  const sort = listSortParam(sp.get("sort"));
  try {
    const source = getSource(user.id);
    const page = await source.profileReels(handle, {
      ...(NETWORK_RE.test(network) ? { network } : {}),
      ...(CURSOR_RE.test(cursor) ? { cursor } : {}),
      ...(Number.isInteger(limit) && limit >= 1 && limit <= TRENDING_MAX_LIMIT ? { limit } : {}),
      ...(sort ? { sort } : {}),
    });
    if (!page) return NextResponse.json({ error: `@${handle} isn't a followed profile.` }, { status: 404 });
    // the user's copies of these reels (trending_copies — the tiles' Queued / Done); how many Saved folders hold each
    // (saved_items — the tile's bookmark mark; one in(...) a page)
    const [copied, saved] = await Promise.all([withCopies(user.id, page.items), withSaved(user.id, page.items)]);
    const items = copied.map((item, i) => (saved[i]?.saved ? { ...item, saved: saved[i].saved } : item));
    const answer: TrendingProfileReelsAnswer = { ...page, items, source: source.kind };
    return NextResponse.json(answer);
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
