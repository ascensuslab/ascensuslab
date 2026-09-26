import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { TrimError, readVideoTrimBody, trimClip } from "@/lib/trimServer";

// Clip trim for Wan (redesign 2026-09 §0.1 / §6): a clip over CLIP_MAX_SECONDS is cut on the
// server — Studio on drop (its first 14 s; "Trim" re-cuts from a chosen start), Bulk at ingest —
// so the user never sees a refusal for length. Same ffmpeg core as the Board (src/lib/trimServer.ts).
//   POST { url, start?: number = 0, seconds?: number = CLIP_MAX_SECONDS (1–30) }
//     → { url, seconds } — a fresh mp4 in uploads/{userId}/ (the original is kept); `seconds` is
//       the new clip's measured length (shorter than asked when the clip ends first)
// 401 not signed in · 400 a url that is not one of the user's storage files, a bad range, a
// start past the clip's end, a file that is not mp4 / mov / webm · 500 ffmpeg or upload failure.
// Not dev-mode gated, like /api/video.

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const read = readVideoTrimBody(await req.json().catch(() => null));
    if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
    const out = await trimClip({
      userId: user.id,
      url: read.url,
      start: read.start,
      seconds: read.seconds,
      requireVideo: true,
    });
    return NextResponse.json({ url: out.url, seconds: out.seconds });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = err instanceof TrimError ? err.status : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
