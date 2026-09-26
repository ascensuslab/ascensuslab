import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { TrimError, trimClip } from "@/lib/trimServer";

// MotionBoard (Phase Z7) — frame-accurate video trim on the server, the same
// ffmpeg command the local tool runs. The ffmpeg core (own-storage check,
// forced demuxer, caps, the R2 upload to uploads/{userId}/) lives in
// src/lib/trimServer.ts since the redesign (2026-09 §6), shared with
// /api/video/trim; this route keeps its request/response shape and errors:
//   POST { url, start, end } → { url, seconds: end − start }
// The card repoints to the new url — the original is never touched (undo-safe).

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = (await req.json()) as { url?: string; start?: number; end?: number };
    const url = typeof body.url === "string" ? body.url.trim() : "";
    const start = Number(body.start);
    const end = Number(body.end);
    const dur = end - start;
    const out = await trimClip({ userId: user.id, url, start, seconds: dur });
    return NextResponse.json({ url: out.url, seconds: dur });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = err instanceof TrimError ? err.status : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
