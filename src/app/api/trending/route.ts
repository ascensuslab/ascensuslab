import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { withCopies } from "@/lib/trending/copies";
import { withSaved } from "@/lib/saved/store";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import { readQuery } from "@/lib/trending/shape";
import type { TrendingListAnswer } from "@/lib/trending/types";

// Trending — the feed's list.
//   GET ?type&status&country&network&tag&model&added_by&since&cursor&limit
//     → { items, next_cursor, total, source: "agency" | "mock" }
// Only the whitelisted params reach the source (shape.readQuery: an invalid value is dropped, never forwarded). Session
// auth. The agency's failures answer as TrendingSourceError says: 502 (it failed or refused our key), 504 (timed out);
// the page keeps its last page and offers Retry.

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const source = getSource(user.id);
    const page = await source.list(readQuery(req.nextUrl.searchParams));
    // the user's copies of these reels (trending_copies — the tiles' Queued / Done); how many Saved folders hold each
    // (saved_items — the tile's bookmark mark; one in(...) a page)
    const [copied, saved] = await Promise.all([withCopies(user.id, page.items), withSaved(user.id, page.items)]);
    const items = copied.map((item, i) => (saved[i]?.saved ? { ...item, saved: saved[i].saved } : item));
    const answer: TrendingListAnswer = { ...page, items, source: source.kind };
    return NextResponse.json(answer);
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
