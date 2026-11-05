import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { posterRouteAnswer } from "@/lib/posterServer";

// The poster safety net (2026-10-06, docs/INSTANT.md §3 — Daniel: "everything needs to be instant").
//   GET /api/media/poster?src=<a video URL on our storage>
// Every video's still, <video key>.poster.jpg, is made by whoever writes the video (the settle, the trim,
// the trending copy, the browser's upload); this route makes one that slipped through (an MCP upload, a
// video from before 2026-10-06 the backfill missed) when a grid's VideoStill could not load it. The core is
// posterServer.posterRouteAnswer:
//   401 no user · 400 not a video on our storage · 403 the key's second segment (uploads/{user}/…,
//   characters/{user}/…, generations/{user}/…, wardrobe/{user}/…) is not the caller · 502 { error: "the
//   still could not be made" } (ffmpeg could not; logged) · else 302 → <poster URL>?v=<unix seconds>.
// Why the query: the still was missing a moment ago, so Cloudflare holds a 404 for the BARE poster URL for
// about 3 minutes; the same URL with a fresh query is a different cache entry and reaches the new object at
// once. (A later bare-URL load, after the cached 404 expires, is the immutable object — cached a year.)
// ffmpeg reads the video by URL, ≈ 1.5 s for a Wan clip; traced in next.config.ts.

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const answer = await posterRouteAnswer(user.ownerIds, req.nextUrl.searchParams.get("src")); // OF1: the owner-id set
    if (answer.status === 302) return NextResponse.redirect(answer.location, 302);
    return NextResponse.json({ error: answer.error }, { status: answer.status });
  } catch (err) {
    return failed(err);
  }
}
