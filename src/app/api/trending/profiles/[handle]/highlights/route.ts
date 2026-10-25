import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import { HANDLE_RE, NETWORK_RE } from "@/lib/trending/shape";
import type { TrendingProfileHighlightsAnswer } from "@/lib/trending/types";

// Trending · Profiles (2026-10-03, Adam's highlights) — one followed Instagram profile's highlights, each with its
// stories in story order (oldest first). Read fresh on every call (Adam: call it when a profile is opened — no
// webhook; a re-scrape keeps a highlight's id, swaps its media and moves scraped_at).
//   GET ?network → { profile: { handle, network, country }, highlights: [{ id, title, cover_url, original_url,
//          scraped_at, scraped_by, media: [{ kind, url, poster_url, duration_seconds, taken_at, content_type }] }],
//          total, source }
// The handle and network are checked as in ../reels/route.ts. No scraped highlights → 200 with highlights [] (a
// highlight with no media is left out; total loses it); not followed → 404 { error } (TikTok profiles have none —
// the page doesn't ask for them). Session auth; the agency's failures as in ../../../route.ts. The files stay on the
// agency's storage (no CORS): downloads go through POST /api/trending/copy { highlight }.

export async function GET(req: NextRequest, { params }: { params: Promise<{ handle: string }> }) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const handle = (await params).handle.trim().replace(/^@/, "");
  if (!HANDLE_RE.test(handle)) return NextResponse.json({ error: "bad handle" }, { status: 400 });
  const network = (req.nextUrl.searchParams.get("network") ?? "").toLowerCase();
  try {
    const source = getSource(user.id);
    const page = await source.profileHighlights(handle, NETWORK_RE.test(network) ? { network } : {});
    if (!page) return NextResponse.json({ error: `@${handle} isn't a followed profile.` }, { status: 404 });
    const answer: TrendingProfileHighlightsAnswer = { ...page, source: source.kind };
    return NextResponse.json(answer);
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
