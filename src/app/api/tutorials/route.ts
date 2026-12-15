import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { saveTutorialVideo, TutorialRefusal } from "@/lib/tutorials/videosStore";
import { agencyOwner } from "@/lib/voice/ownerGate";

// The Tutorials page's videos (TU3, 2026-12-15; src/lib/tutorials/videos.ts + videosStore.ts). Session auth. The page
// reads them on the server (app/(app)/tutorials/page.tsx); this route only sets one.
//   POST { id, url } → { id, video } — the agency's owners only (a live owner seat, read fresh: voice/ownerGate.ts
//                      agencyOwner; "View as a manager" answers no). 403 otherwise, 404 no such slot, 400 a link that
//                      is not a Loom / YouTube page or a video on our storage.
// Never cached; nothing paid.

const NO_STORE = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function POST(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    if (!(await agencyOwner(user.actorId, { fresh: true }))) return bad("Only the owners add tutorial videos.", 403);
    const body = (await req.json().catch(() => null)) as { id?: unknown; url?: unknown } | null;
    if (!body || typeof body !== "object") return bad("Send { id, url }.");
    const saved = await saveTutorialVideo(createAdminClient(), body.id, body.url, user.actorName ?? user.email);
    return NextResponse.json(saved, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof TutorialRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}
