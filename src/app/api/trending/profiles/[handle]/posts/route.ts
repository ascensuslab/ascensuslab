import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { withCopies } from "@/lib/trending/copies";
import { withSaved } from "@/lib/saved/store";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import { HANDLE_RE, NETWORK_RE } from "@/lib/trending/shape";
import { TRENDING_MAX_LIMIT, type TrendingProfileReelsAnswer } from "@/lib/trending/types";

// Trending · Profiles (2026-10-02, Adam's profile posts) — one followed profile's feed posts (photos and
// carousels; a single photo = a carousel of 1), newest first by publication date. The reels route's twin
// (../reels/route.ts): the same whitelist and the same answer — only carousels ever come back (the source
// skips anything else), so posts and reels never mix.
//   GET ?network&cursor&limit → { profile: { handle, network, country }, items, next_cursor, total, source }
// No posts yet → 200 with items [] (the agency answers that way); not followed → 404 { error }. Session
// auth; the agency's failures as in ../../../route.ts.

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
  try {
    const source = getSource(user.id);
    const page = await source.profilePosts(handle, {
      ...(NETWORK_RE.test(network) ? { network } : {}),
      ...(CURSOR_RE.test(cursor) ? { cursor } : {}),
      ...(Number.isInteger(limit) && limit >= 1 && limit <= TRENDING_MAX_LIMIT ? { limit } : {}),
    });
    if (!page) return NextResponse.json({ error: `@${handle} isn't a followed profile.` }, { status: 404 });
    const answer: TrendingProfileReelsAnswer = { ...page, items: await withSaved(user.id, await withCopies(user.id, page.items)), source: source.kind };
    return NextResponse.json(answer);
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
