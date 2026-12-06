import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { withCopies } from "@/lib/trending/copies";
import { withSaved } from "@/lib/saved/store";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import { feedQueryOf, type TrendingFeedAnswer } from "@/lib/trending/feed";

// Trending · All content (TH-AC1): every Reels (or post) of the followed profiles of a market, one order, page by page
// (lib/trending/feed.ts; docs/TRENDING.md "All content").
//   GET ?country (2 letters | all; the PROFILE's country) &network (instagram | tiktok | all) &kind (reels | posts)
//       &sort (reels: trending | newest | views | likes | oldest · posts: newest | likes | oldest) &cursor &limit (1–100, 48)
//   → { items, next_cursor, total, sorted, profiles, source } — each item is the per-profile routes' item (+ copies, saved,
//     the library multiplier in stats.viral_multiplier) + profile_handle + profile_network; `profiles` = this page's,
//     by "<network>:<handle>" → { handle, network, name, avatar_url, country }.
// A value not offered → 400. The agency source (no store) → 503. Session auth; the store's failures as the libraries'.

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = feedQueryOf(req.nextUrl.searchParams);
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: 400 });
  try {
    const source = getSource(user.id);
    const page = await source.feed(read.query);
    if (page === "unsupported") {
      return NextResponse.json({ error: "All content needs the stored feed on this server (TRENDING_SOURCE=store)." }, { status: 503 });
    }
    const answer: TrendingFeedAnswer = { ...page, items: await withSaved(user.id, await withCopies(user.id, page.items)), source: source.kind };
    return NextResponse.json(answer);
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
