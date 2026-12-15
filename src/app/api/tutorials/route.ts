import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { removeTutorial, saveTutorial, TutorialRefusal } from "@/lib/tutorials/videosStore";
import { agencyOwner } from "@/lib/voice/ownerGate";

// The Tutorials page's list (TU3 / TU3b, 2026-12-15; src/lib/tutorials/videos.ts + videosStore.ts). Session auth. The
// page reads the list on the server (app/(app)/tutorials/page.tsx); this route changes it. The agency's owners only (a
// live owner seat, read fresh: voice/ownerGate.ts agencyOwner; "View as a manager" answers no) — 403 otherwise.
//   POST { id?, title, sub, section, url } → { tutorials } — id = that one changed, none = a new one at the end of its
//          section; url = a Loom / YouTube page or a video on our storage, or null (none yet). 400 a bad field, 404 gone.
//   DELETE ?id=<id> → { tutorials } — that one off the page (its row kept hidden; the video file is never touched).
// Never cached; nothing paid.

const NO_STORE = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });
const OWNERS_ONLY = "Only the owners change the tutorials.";

export async function POST(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    if (!(await agencyOwner(user.actorId, { fresh: true }))) return bad(OWNERS_ONLY, 403);
    const body = (await req.json().catch(() => null)) as { id?: unknown; title?: unknown; sub?: unknown; section?: unknown; url?: unknown } | null;
    if (!body || typeof body !== "object") return bad("Send { title, section, url } (and id to change one).");
    const { id, title, sub, section, url } = body;
    const tutorials = await saveTutorial(createAdminClient(), { id, title, sub, section, url }, user.actorName ?? user.email);
    return NextResponse.json({ tutorials }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof TutorialRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    if (!(await agencyOwner(user.actorId, { fresh: true }))) return bad(OWNERS_ONLY, 403);
    const tutorials = await removeTutorial(createAdminClient(), (req.nextUrl.searchParams.get("id") ?? "").trim(), user.actorName ?? user.email);
    return NextResponse.json({ tutorials }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof TutorialRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}
